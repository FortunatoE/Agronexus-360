// Planejamento de manejo: editado na própria aplicação (as planilhas dos
// coordenadores serviram só de carga inicial). Não altera o planejamento
// importado do SAP.
//
// Atendido por /api/imports?kind=manejo (sem função nova na Vercel):
//   GET                         → manejos atuais
//   GET  &history=<id>          → últimas versões de um manejo
//   POST { action: "save", design, baseRevision }   → cria (sem id) ou altera
//   POST { action: "delete", id, baseRevision }     → exclui (fica no histórico)
//   POST { action: "restore", id, baseRevision }    → desfaz a exclusão (botão Desfazer)
import { createHash, randomBytes } from "node:crypto";
import { currentUser, ensureSchema, sendError, sql } from "./_core.js";
import { canEditPlanning, canSeePreview } from "../lib/feature-access.mjs";
import { ManejoValidationError, normalizeDesign } from "./_generated/manejo-model.mjs";
import { diffDesign } from "./_generated/planning-log.mjs";

const previewMessage = "O planejamento de manejo está em teste e ainda não foi liberado para o seu usuário.";
const maxBody = 2_000_000;
let schemaReady;

export const isManejoRequest = (_request, url) => url.searchParams.get("kind") === "manejo";

export async function ensureManejoSchema() {
  await ensureSchema();
  if (!schemaReady) schemaReady = (async () => {
    const db = sql();
    await db`CREATE TABLE IF NOT EXISTS agronexus_manejo_designs (
      id TEXT PRIMARY KEY,
      payload JSONB NOT NULL,
      revision INT NOT NULL DEFAULT 1,
      source TEXT NOT NULL DEFAULT '',
      deleted BOOLEAN NOT NULL DEFAULT FALSE,
      updated_by TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
    await db`CREATE TABLE IF NOT EXISTS agronexus_manejo_versions (
      design_id TEXT NOT NULL,
      revision INT NOT NULL,
      payload JSONB NOT NULL,
      deleted BOOLEAN NOT NULL DEFAULT FALSE,
      updated_by TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (design_id, revision)
    )`;
    await db`ALTER TABLE agronexus_manejo_versions ADD COLUMN IF NOT EXISTS updated_login TEXT NOT NULL DEFAULT ''`;
  })().catch((error) => {
    schemaReady = undefined;
    throw error;
  });
  return schemaReady;
}

const fail = (status, message) => Object.assign(new Error(message), { status });

function fromRow(row) {
  return { ...row.payload, id: row.id, revision: Number(row.revision), source: row.source, updatedBy: row.updated_by, updatedAt: row.updated_at };
}

export async function listDesigns() {
  await ensureManejoSchema();
  const rows = await sql()`SELECT id, payload, revision, source, updated_by, updated_at::text AS updated_at
    FROM agronexus_manejo_designs WHERE deleted = FALSE ORDER BY id`;
  return rows.map(fromRow);
}

async function history(id) {
  await ensureManejoSchema();
  const rows = await sql()`SELECT revision, payload, deleted, updated_by, updated_at::text AS updated_at
    FROM agronexus_manejo_versions WHERE design_id = ${id} ORDER BY revision DESC LIMIT 30`;
  return rows.map((row) => ({ revision: Number(row.revision), deleted: row.deleted, updatedBy: row.updated_by, updatedAt: row.updated_at, design: { ...row.payload, id } }));
}

const payloadOf = (design) => Object.fromEntries(Object.entries(design).filter(([key]) => key !== "id"));

export async function saveDesign(input, baseRevision, actor, login = "") {
  await ensureManejoSchema();
  const design = normalizeDesign(input);
  const db = sql();
  if (!design.id) {
    const id = `mnj-${randomBytes(6).toString("hex")}`;
    const payload = JSON.stringify(payloadOf(design));
    await db.transaction([
      db`INSERT INTO agronexus_manejo_designs (id, payload, revision, source, updated_by) VALUES (${id}, ${payload}::jsonb, 1, 'Criado na aplicação', ${actor})`,
      db`INSERT INTO agronexus_manejo_versions (design_id, revision, payload, updated_by, updated_login) VALUES (${id}, 1, ${payload}::jsonb, ${actor}, ${login})`,
    ]);
    return { id, revision: 1 };
  }
  const base = Number(baseRevision);
  if (!Number.isInteger(base) || base < 1) throw fail(400, "Versão de referência ausente.");
  const payload = JSON.stringify(payloadOf(design));
  const updated = await db`UPDATE agronexus_manejo_designs
    SET payload = ${payload}::jsonb, revision = revision + 1, updated_by = ${actor}, updated_at = NOW()
    WHERE id = ${design.id} AND revision = ${base} AND deleted = FALSE
    RETURNING revision`;
  if (!updated[0]) throw fail(409, "Este manejo foi alterado por outra pessoa enquanto você editava. Recarregue para ver a versão atual.");
  const revision = Number(updated[0].revision);
  await db`INSERT INTO agronexus_manejo_versions (design_id, revision, payload, updated_by, updated_login) VALUES (${design.id}, ${revision}, ${payload}::jsonb, ${actor}, ${login})`;
  return { id: design.id, revision };
}

export async function deleteDesign(id, baseRevision, actor, login = "") {
  await ensureManejoSchema();
  const db = sql();
  const updated = await db`UPDATE agronexus_manejo_designs
    SET deleted = TRUE, revision = revision + 1, updated_by = ${actor}, updated_at = NOW()
    WHERE id = ${String(id)} AND revision = ${Number(baseRevision)} AND deleted = FALSE
    RETURNING revision, payload`;
  if (!updated[0]) throw fail(409, "Este manejo foi alterado ou excluído por outra pessoa. Recarregue a tela.");
  await db`INSERT INTO agronexus_manejo_versions (design_id, revision, payload, deleted, updated_by, updated_login)
    VALUES (${String(id)}, ${Number(updated[0].revision)}, ${JSON.stringify(updated[0].payload)}::jsonb, TRUE, ${actor}, ${login})`;
  return { id: String(id), revision: Number(updated[0].revision) };
}

// Desfazer exclusão: só a partir da versão excluída (se alguém mexeu depois, não restaura por cima).
export async function restoreDesign(id, baseRevision, actor, login = "") {
  await ensureManejoSchema();
  const db = sql();
  const updated = await db`UPDATE agronexus_manejo_designs
    SET deleted = FALSE, revision = revision + 1, updated_by = ${actor}, updated_at = NOW()
    WHERE id = ${String(id)} AND revision = ${Number(baseRevision)} AND deleted = TRUE
    RETURNING revision, payload`;
  if (!updated[0]) throw fail(409, "Não foi possível desfazer: o manejo mudou depois da exclusão. Recarregue a tela e veja o histórico de alterações.");
  await db`INSERT INTO agronexus_manejo_versions (design_id, revision, payload, deleted, updated_by, updated_login)
    VALUES (${String(id)}, ${Number(updated[0].revision)}, ${JSON.stringify(updated[0].payload)}::jsonb, FALSE, ${actor}, ${login})`;
  return { id: String(id), revision: Number(updated[0].revision) };
}

// Carga inicial a partir das planilhas: id estável por arquivo/aba/manejo; não sobrescreve o que já existe.
export async function seedDesigns(entries, actor) {
  await ensureManejoSchema();
  const db = sql();
  let inserted = 0;
  for (const { design, source } of entries) {
    const clean = normalizeDesign({ ...design, id: "" });
    const id = `mnj-${createHash("sha1").update(design.id).digest("hex").slice(0, 12)}`;
    const payload = JSON.stringify(payloadOf(clean));
    const rows = await db`INSERT INTO agronexus_manejo_designs (id, payload, revision, source, updated_by)
      VALUES (${id}, ${payload}::jsonb, 1, ${source}, ${actor}) ON CONFLICT (id) DO NOTHING RETURNING id`;
    if (!rows[0]) continue;
    await db`INSERT INTO agronexus_manejo_versions (design_id, revision, payload, updated_by) VALUES (${id}, 1, ${payload}::jsonb, ${actor})
      ON CONFLICT (design_id, revision) DO NOTHING`;
    inserted += 1;
  }
  return inserted;
}

// Login de quem alterou: gravado a cada versão; para versões antigas, recuperado pelo nome no cadastro.
export async function loginsByName() {
  const rows = await sql()`SELECT username, display_name FROM agronexus_users`;
  return new Map(rows.map((row) => [String(row.display_name || "").trim().toLowerCase(), row.username]));
}

// Log: cada versão comparada com a anterior do mesmo manejo (o que mudou, quem, quando).
export async function changeLog(limit = 200) {
  await ensureManejoSchema();
  const db = sql();
  const logins = await loginsByName();
  const recent = await db`SELECT design_id, revision, payload, deleted, updated_by, updated_login, updated_at::text AS updated_at
    FROM agronexus_manejo_versions ORDER BY updated_at DESC, revision DESC LIMIT ${limit}`;
  const ids = [...new Set(recent.map((row) => row.design_id))];
  const all = ids.length ? await db`SELECT design_id, revision, payload, deleted FROM agronexus_manejo_versions WHERE design_id = ANY(${ids})` : [];
  const byKey = new Map(all.map((row) => [`${row.design_id}|${Number(row.revision)}`, row]));
  return recent.map((row) => {
    const revision = Number(row.revision);
    const before = byKey.get(`${row.design_id}|${revision - 1}`) || null;
    const previous = before?.payload || null;
    const restored = Boolean(before?.deleted) && !row.deleted;
    const design = row.payload;
    return {
      source: "manejo",
      id: `${row.design_id}|${revision}`,
      at: row.updated_at,
      by: row.updated_by,
      login: row.updated_login || logins.get(String(row.updated_by || "").trim().toLowerCase()) || "",
      target: `${design.culture} · ${design.family} · ${design.name}`,
      revision,
      kind: row.deleted ? "excluído" : restored ? "restaurado" : previous ? "alterado" : "criado",
      changes: restored ? ["Exclusão desfeita"] : diffDesign(previous, design, row.deleted),
    };
  });
}

async function jsonBody(request) {
  if (request.body && typeof request.body === "object" && !Buffer.isBuffer(request.body)) return request.body;
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBody) throw fail(413, "Manejo grande demais para salvar.");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    throw fail(400, "Conteúdo inválido.");
  }
}

export async function manejoHandler(request, response, url) {
  try {
    const user = await currentUser(request);
    if (!user) return sendError(response, 401, "Sessão expirada. Entre novamente.");
    if (!canSeePreview("manejo", user)) return sendError(response, 403, previewMessage);
    if (request.method === "GET") {
      if (url.searchParams.get("log")) return response.status(200).json({ entries: await changeLog() });
      const id = url.searchParams.get("history");
      if (id) return response.status(200).json({ versions: await history(id) });
      return response.status(200).json({ designs: await listDesigns() });
    }
    if (request.method !== "POST") {
      response.setHeader("Allow", "GET, POST");
      return sendError(response, 405, "Método não permitido.");
    }
    if (!canEditPlanning(user)) return sendError(response, 403, "Apenas administradores e coordenadores de produção podem alterar o planejamento de manejo.");
    const actor = user.display_name || user.name || user.username;
    const body = await jsonBody(request);
    if (body.action === "save") return response.status(200).json(await saveDesign(body.design, body.baseRevision, actor, user.username));
    if (body.action === "delete") return response.status(200).json({ ok: true, ...(await deleteDesign(body.id, body.baseRevision, actor, user.username)) });
    if (body.action === "restore") return response.status(200).json(await restoreDesign(body.id, body.baseRevision, actor, user.username));
    return sendError(response, 400, "Ação inválida.");
  } catch (error) {
    if (error instanceof ManejoValidationError || error?.name === "ManejoValidationError") return sendError(response, 400, error.message);
    if (error?.status) return sendError(response, error.status, error.message);
    console.error("Manejo", error);
    return sendError(response, 500, "Falha ao salvar o planejamento de manejo.");
  }
}
