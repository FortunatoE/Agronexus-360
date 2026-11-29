// Desenho de manejo: planilhas dos coordenadores (MANEJO SOJA, HERBICIDA SOJA…)
// guardadas como foram lidas. Não altera o planejamento importado do SAP.
//
// Atendido por /api/imports (sem função nova na Vercel):
//   GET    /api/imports?kind=manejo              → arquivos e manejos (qualquer usuário logado)
//   POST   /api/imports?name=MANEJO SOJA.xlsx     → importa (administrador ou IMPORT_TOKEN)
//   DELETE /api/imports?kind=manejo&key=<chave>  → remove um arquivo (administrador)
import { createHash } from "node:crypto";
import * as XLSX from "xlsx";
import { currentUser, ensureSchema, sendError, sql } from "./_core.js";
import { recordEvent, sourcePaused, tokenAuthorized } from "./_automations.js";
import { canSeePreview } from "../lib/feature-access.mjs";
import { isManejoFileName, manejoFileKey, parseManejoWorkbook } from "./_generated/manejo-parse.mjs";

const maxBytes = 4_400_000;
const previewMessage = "O desenho de manejo está em teste e ainda não foi liberado para o seu usuário.";
let schemaReady;

export const isManejoRequest = (request, url) =>
  url.searchParams.get("kind") === "manejo" || (request.method === "POST" && isManejoFileName(String(url.searchParams.get("name") || "")));

async function ensureManejoSchema() {
  await ensureSchema();
  if (!schemaReady) schemaReady = (async () => {
    await sql()`CREATE TABLE IF NOT EXISTS agronexus_manejo_files (
      file_key TEXT PRIMARY KEY,
      file_name TEXT NOT NULL,
      payload JSONB NOT NULL,
      content_hash TEXT NOT NULL,
      origin TEXT NOT NULL DEFAULT '',
      imported_by TEXT NOT NULL DEFAULT '',
      imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
  })().catch((error) => {
    schemaReady = undefined;
    throw error;
  });
  return schemaReady;
}

async function rawBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBytes) throw Object.assign(new Error("Arquivo acima de 4,4 MB."), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function logEvent(event) {
  try {
    await recordEvent({ kind: "importacao", source: "manejo", ...event });
  } catch (error) {
    console.error("Automation event", error);
  }
}

export async function listManejoFiles() {
  await ensureManejoSchema();
  const rows = await sql()`SELECT file_key, file_name, payload, origin, imported_by, imported_at::text AS imported_at
    FROM agronexus_manejo_files ORDER BY file_name`;
  return rows.map((row) => ({ ...row.payload, key: row.file_key, fileName: row.file_name, origin: row.origin, importedBy: row.imported_by, importedAt: row.imported_at }));
}

// Quem envia: administrador logado (tela) ou Power Automate (token).
async function uploader(request) {
  if (String(request.headers?.authorization || "").startsWith("Bearer ")) {
    if (!process.env.IMPORT_TOKEN) throw Object.assign(new Error("IMPORT_TOKEN não configurado."), { status: 503 });
    if (!tokenAuthorized(request)) throw Object.assign(new Error("Não autorizado."), { status: 401 });
    return { actor: "Importação automática", origin: "power-automate", automated: true };
  }
  const user = await currentUser(request);
  if (!user) throw Object.assign(new Error("Sessão expirada. Entre novamente."), { status: 401 });
  if (!canSeePreview("manejo", user)) throw Object.assign(new Error(previewMessage), { status: 403 });
  if (user.role !== "admin") throw Object.assign(new Error("Apenas administradores podem importar o desenho de manejo."), { status: 403 });
  return { actor: user.name || user.username, origin: "tela", automated: false };
}

export async function manejoHandler(request, response, url) {
  try {
    if (request.method === "GET") {
      const viewer = await currentUser(request);
      if (!viewer) return sendError(response, 401, "Sessão expirada. Entre novamente.");
      if (!canSeePreview("manejo", viewer)) return sendError(response, 403, previewMessage);
      return response.status(200).json({ files: await listManejoFiles() });
    }
    if (request.method === "DELETE") {
      const user = await currentUser(request);
      if (!user) return sendError(response, 401, "Sessão expirada. Entre novamente.");
      if (!canSeePreview("manejo", user)) return sendError(response, 403, previewMessage);
      if (user.role !== "admin") return sendError(response, 403, "Apenas administradores podem remover arquivos.");
      await ensureManejoSchema();
      const rows = await sql()`DELETE FROM agronexus_manejo_files WHERE file_key = ${String(url.searchParams.get("key") || "")} RETURNING file_name`;
      if (!rows[0]) return sendError(response, 404, "Arquivo não encontrado.");
      return response.status(200).json({ ok: true });
    }
    if (request.method !== "POST") {
      response.setHeader("Allow", "GET, POST, DELETE");
      return sendError(response, 405, "Método não permitido.");
    }

    const who = await uploader(request);
    const fileName = String(url.searchParams.get("name") || "").trim().slice(0, 200);
    if (!isManejoFileName(fileName)) return sendError(response, 400, "O nome do arquivo precisa começar com MANEJO, HERBICIDA, FUNGICIDA, TS e SULCO ou COUNTER.");
    const body = await rawBody(request);
    if (!body.length) return sendError(response, 400, "Arquivo vazio.");
    if (who.automated && (await sourcePaused("manejo"))) {
      await logEvent({ origin: who.origin, fileName, status: "pausado", detail: "Automação pausada no AgroNexus; o desenho não foi alterado." });
      return response.status(200).json({ paused: true, reason: "Automação pausada no AgroNexus." });
    }
    const contentHash = createHash("sha256").update(body).digest("hex");
    const key = manejoFileKey(fileName);
    await ensureManejoSchema();
    const db = sql();
    const current = await db`SELECT content_hash FROM agronexus_manejo_files WHERE file_key = ${key} LIMIT 1`;
    if (current[0]?.content_hash === contentHash) {
      if (who.automated) await logEvent({ origin: who.origin, fileName, status: "igual", detail: "Desenho idêntico ao último importado." });
      return response.status(200).json({ skipped: true, key, reason: "Arquivo idêntico ao último importado." });
    }

    let parsed;
    try {
      parsed = parseManejoWorkbook(XLSX, body, fileName);
    } catch (error) {
      const reason = `Não foi possível ler ${fileName}: ${error instanceof Error ? error.message : "formato inesperado"}.`;
      if (who.automated) await logEvent({ origin: who.origin, fileName, status: "recusado", detail: reason });
      return sendError(response, 422, reason);
    }
    if (!parsed.designs.length) {
      const reason = `${fileName}: nenhum manejo reconhecido. ${parsed.warnings.join(" ")}`.trim();
      if (who.automated) await logEvent({ origin: who.origin, fileName, status: "recusado", detail: reason });
      return sendError(response, 422, reason);
    }
    const payload = { culture: parsed.culture, family: parsed.family, designs: parsed.designs, warnings: parsed.warnings };
    await db`INSERT INTO agronexus_manejo_files (file_key, file_name, payload, content_hash, origin, imported_by, imported_at)
      VALUES (${key}, ${parsed.fileName}, ${JSON.stringify(payload)}::jsonb, ${contentHash}, ${who.origin}, ${who.actor}, NOW())
      ON CONFLICT (file_key) DO UPDATE SET file_name = EXCLUDED.file_name, payload = EXCLUDED.payload, content_hash = EXCLUDED.content_hash,
        origin = EXCLUDED.origin, imported_by = EXCLUDED.imported_by, imported_at = NOW()`;
    const products = parsed.designs.reduce((sum, design) => sum + design.products.length, 0);
    await logEvent({ origin: who.origin, fileName, status: "importado", rows: parsed.designs.length, detail: `Desenho de manejo: ${parsed.designs.length} manejo(s), ${products} produto(s)${who.automated ? "" : ` · por ${who.actor}`}.` });
    return response.status(200).json({ imported: true, key, culture: parsed.culture, family: parsed.family, designs: parsed.designs.length, products, warnings: parsed.warnings });
  } catch (error) {
    if (error?.status) return sendError(response, error.status, error.message);
    console.error("Manejo import", error);
    return sendError(response, 500, "Falha ao importar o desenho de manejo.");
  }
}
