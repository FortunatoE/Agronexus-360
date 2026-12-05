// Planilhas de planejamento editadas na aplicação, com versões:
// preparo de solo, corretivos de solo, adubação e produtos aéreos.
// As planilhas de origem serviram só de carga inicial.
//
// Atendido por /api/imports?kind=planejamento (sem função nova na Vercel):
//   GET &doc=<módulo>                 → planilha atual
//   GET &doc=<módulo>&history=1       → versões (sem o conteúdo)
//   GET &doc=<módulo>&version=<n>     → conteúdo de uma versão (para restaurar)
//   GET &log=1                        → log de alterações de todos os módulos
//   GET &purchases=1                  → pedidos SAP de fertilizantes/corretivos e centro → núcleo (controle)
//   POST { action: "save", doc, payload, baseRevision }
import { currentUser, decodeSectionPayload, encodeSectionPayload, ensureSchema, readWorkspaceValues, sendError, sql } from "./_core.js";
import { canEditPlanning, canSeePreview } from "../lib/feature-access.mjs";
import { PlanningDocValidationError, diffPlanningDoc, isPlanningModule, moduleInfo, normalizePlanningDoc, purchaseLines } from "./_generated/planning-sheets.mjs";
import { loginsByName } from "./_manejo.js";

const previewMessage = "Esta tela de planejamento está em teste e ainda não foi liberada para o seu usuário.";
const maxBody = 3_000_000;
let schemaReady;

export const isPlanningDocRequest = (url) => url.searchParams.get("kind") === "planejamento";
const fail = (status, message) => Object.assign(new Error(message), { status });
const moduleOf = (value) => {
  if (!isPlanningModule(value)) throw fail(400, "Planilha de planejamento desconhecida.");
  return value;
};
const sizeOf = (doc) => (doc.module === "aereos" ? doc.products.length : doc.module === "controle" ? doc.stock.length + doc.movements.length : Object.keys(doc.values).length);
const norm = (value) => String(value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");

// Pedidos de compra SAP (fertilizantes e corretivos da safra) e centro → núcleo,
// lidos da base operacional para o controle de adubos e corretivos.
async function purchaseData(season) {
  const workspace = await readWorkspaceValues(["datasets", "bundle", "dimensionPremises", "imports"]);
  const centers = { FNA1: "NC-NSA", FAV1: "NC-AGV", FBE1: "NC-BES", ...(workspace?.bundle?.centerToNucleus || {}) };
  for (const item of workspace?.dimensionPremises || []) {
    if (["CENTRO", "FAZENDA"].includes(norm(item.domain)) && item.key && item.value) centers[norm(item.key)] = item.value;
  }
  const valid = Object.fromEntries(Object.entries(centers).filter(([code, nucleus]) => /^[A-Z0-9]{4}$/.test(code) && String(nucleus).startsWith("NC-")).map(([code, nucleus]) => [code, String(nucleus).replace("NC-VER", "NC-AGV")]));
  const rows = purchaseLines(workspace?.datasets?.pedidosCompra || [], season || "2026/2027");
  const imported = workspace?.imports?.pedidosCompra;
  return { rows, centers: valid, importedAt: imported?.importedAt || null, fileName: imported?.fileName || "" };
}

export async function ensurePlanningDocSchema() {
  await ensureSchema();
  if (!schemaReady) schemaReady = (async () => {
    const db = sql();
    await db`CREATE TABLE IF NOT EXISTS agronexus_planning_docs (
      id TEXT PRIMARY KEY,
      payload JSONB NOT NULL,
      revision INT NOT NULL DEFAULT 1,
      updated_by TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
    await db`CREATE TABLE IF NOT EXISTS agronexus_planning_doc_versions (
      doc_id TEXT NOT NULL,
      revision INT NOT NULL,
      payload JSONB NOT NULL,
      size INT NOT NULL DEFAULT 0,
      updated_by TEXT NOT NULL DEFAULT '',
      updated_login TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (doc_id, revision)
    )`;
  })().catch((error) => {
    schemaReady = undefined;
    throw error;
  });
  return schemaReady;
}

export async function readPlanningDoc(module) {
  await ensurePlanningDocSchema();
  const rows = await sql()`SELECT payload, revision, updated_by, updated_at::text AS updated_at FROM agronexus_planning_docs WHERE id = ${moduleOf(module)} LIMIT 1`;
  if (!rows[0]) return null;
  return { ...decodeSectionPayload(rows[0].payload), revision: Number(rows[0].revision), updatedBy: rows[0].updated_by, updatedAt: rows[0].updated_at };
}

// Grava a planilha; sem revisão de referência só cria (carga inicial), nunca sobrescreve.
export async function savePlanningDoc(module, input, baseRevision, actor, login = "") {
  await ensurePlanningDocSchema();
  const id = moduleOf(module);
  const doc = normalizePlanningDoc(id, input);
  const payload = JSON.stringify(encodeSectionPayload(doc));
  const db = sql();
  let revision;
  if (baseRevision === null || baseRevision === undefined) {
    const inserted = await db`INSERT INTO agronexus_planning_docs (id, payload, revision, updated_by) VALUES (${id}, ${payload}::jsonb, 1, ${actor})
      ON CONFLICT (id) DO NOTHING RETURNING revision`;
    if (!inserted[0]) throw fail(409, "A planilha já existe. Recarregue a tela.");
    revision = 1;
  } else {
    const updated = await db`UPDATE agronexus_planning_docs SET payload = ${payload}::jsonb, revision = revision + 1, updated_by = ${actor}, updated_at = NOW()
      WHERE id = ${id} AND revision = ${Number(baseRevision)} RETURNING revision`;
    if (!updated[0]) throw fail(409, "A planilha foi alterada por outra pessoa enquanto você editava. Recarregue para ver a versão atual.");
    revision = Number(updated[0].revision);
  }
  await db`INSERT INTO agronexus_planning_doc_versions (doc_id, revision, payload, size, updated_by, updated_login)
    VALUES (${id}, ${revision}, ${payload}::jsonb, ${sizeOf(doc)}, ${actor}, ${login})`;
  return { revision, size: sizeOf(doc) };
}

async function versions(module) {
  await ensurePlanningDocSchema();
  const rows = await sql()`SELECT revision, size, updated_by, updated_at::text AS updated_at
    FROM agronexus_planning_doc_versions WHERE doc_id = ${moduleOf(module)} ORDER BY revision DESC LIMIT 40`;
  return rows.map((row) => ({ revision: Number(row.revision), size: Number(row.size), updatedBy: row.updated_by, updatedAt: row.updated_at }));
}

async function version(module, revision) {
  await ensurePlanningDocSchema();
  const rows = await sql()`SELECT payload FROM agronexus_planning_doc_versions WHERE doc_id = ${moduleOf(module)} AND revision = ${Number(revision)} LIMIT 1`;
  if (!rows[0]) throw fail(404, "Versão não encontrada.");
  return decodeSectionPayload(rows[0].payload);
}

// Log: cada versão comparada com a anterior, de todas as planilhas.
export async function changeLog(limit = 40) {
  await ensurePlanningDocSchema();
  const logins = await loginsByName();
  const rows = await sql()`SELECT doc_id, revision, payload, updated_by, updated_login, updated_at::text AS updated_at
    FROM agronexus_planning_doc_versions ORDER BY updated_at DESC LIMIT ${limit * 2}`;
  const byDoc = new Map();
  for (const row of rows) byDoc.set(row.doc_id, [...(byDoc.get(row.doc_id) || []), row]);
  const entries = [];
  for (const [docId, list] of byDoc) {
    const parsed = list.map((row) => ({ revision: Number(row.revision), doc: decodeSectionPayload(row.payload), by: row.updated_by, login: row.updated_login || logins.get(String(row.updated_by || "").trim().toLowerCase()) || "", at: row.updated_at }));
    parsed.forEach((item, index) => {
      const previous = parsed[index + 1]?.revision === item.revision - 1 ? parsed[index + 1].doc : null;
      entries.push({
        source: "planejamento",
        id: `${docId}|${item.revision}`,
        at: item.at,
        by: item.by,
        login: item.login,
        target: moduleInfo[docId]?.title || docId,
        revision: item.revision,
        kind: item.revision === 1 ? "criado" : "alterado",
        changes: item.revision === 1 || previous ? diffPlanningDoc(previous, item.doc) : ["Versão anterior fora do período consultado"],
      });
    });
  }
  return entries.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()).slice(0, limit);
}

async function jsonBody(request) {
  if (request.body && typeof request.body === "object" && !Buffer.isBuffer(request.body)) return request.body;
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBody) throw fail(413, "Planilha grande demais para salvar.");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    throw fail(400, "Conteúdo inválido.");
  }
}

export async function planningDocHandler(request, response, url) {
  try {
    const user = await currentUser(request);
    if (!user) return sendError(response, 401, "Sessão expirada. Entre novamente.");
    if (!canSeePreview("planejamento", user)) return sendError(response, 403, previewMessage);
    if (request.method === "GET") {
      if (url.searchParams.get("log")) return response.status(200).json({ entries: await changeLog() });
      if (url.searchParams.get("purchases")) return response.status(200).json(await purchaseData(url.searchParams.get("season")));
      const module = url.searchParams.get("doc");
      if (url.searchParams.get("history")) return response.status(200).json({ versions: await versions(module) });
      if (url.searchParams.get("version")) return response.status(200).json({ doc: await version(module, url.searchParams.get("version")) });
      return response.status(200).json({ doc: await readPlanningDoc(module) });
    }
    if (request.method !== "POST") {
      response.setHeader("Allow", "GET, POST");
      return sendError(response, 405, "Método não permitido.");
    }
    if (!canEditPlanning(user)) return sendError(response, 403, "Apenas administradores e coordenadores de produção podem alterar o planejamento.");
    const body = await jsonBody(request);
    if (body.action !== "save") return sendError(response, 400, "Ação inválida.");
    if (body.baseRevision === undefined || body.baseRevision === null) return sendError(response, 400, "Versão de referência ausente.");
    return response.status(200).json(await savePlanningDoc(body.doc, body.payload, body.baseRevision, user.display_name || user.name || user.username, user.username));
  } catch (error) {
    if (error instanceof PlanningDocValidationError || error?.name === "PlanningDocValidationError") return sendError(response, 400, error.message);
    if (error?.status) return sendError(response, error.status, error.message);
    console.error("Planning doc", error);
    return sendError(response, 500, "Falha ao salvar a planilha de planejamento.");
  }
}
