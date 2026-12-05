// Base de talhões e variedades: editada na aplicação, com versões.
// A planilha "GERAL - Base planejamento variedades" serviu só de carga inicial.
//
// Atendido por /api/imports?kind=talhoes (sem função nova na Vercel):
//   GET                   → base atual da safra
//   GET &history=1        → versões (sem o conteúdo)
//   GET &version=<n>      → conteúdo de uma versão (para restaurar)
//   POST { action: "save", base, baseRevision }
import { currentUser, decodeSectionPayload, encodeSectionPayload, ensureSchema, sendError, sql } from "./_core.js";
import { canEditPlanning, canSeePreview } from "../lib/feature-access.mjs";
import { PlotBaseValidationError, normalizeBase } from "./_generated/plot-base.mjs";
import { diffPlotBase } from "./_generated/planning-log.mjs";
import { loginsByName } from "./_manejo.js";

export const plotBaseId = "safra-2026-2027";
const previewMessage = "A base de talhões e variedades está em teste e ainda não foi liberada para o seu usuário.";
const maxBody = 3_000_000;
let schemaReady;

export const isPlotBaseRequest = (url) => url.searchParams.get("kind") === "talhoes";
const fail = (status, message) => Object.assign(new Error(message), { status });

export async function ensurePlotBaseSchema() {
  await ensureSchema();
  if (!schemaReady) schemaReady = (async () => {
    const db = sql();
    await db`CREATE TABLE IF NOT EXISTS agronexus_plot_bases (
      id TEXT PRIMARY KEY,
      payload JSONB NOT NULL,
      revision INT NOT NULL DEFAULT 1,
      updated_by TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
    await db`CREATE TABLE IF NOT EXISTS agronexus_plot_base_versions (
      base_id TEXT NOT NULL,
      revision INT NOT NULL,
      payload JSONB NOT NULL,
      plot_count INT NOT NULL DEFAULT 0,
      area NUMERIC NOT NULL DEFAULT 0,
      updated_by TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (base_id, revision)
    )`;
    await db`ALTER TABLE agronexus_plot_base_versions ADD COLUMN IF NOT EXISTS updated_login TEXT NOT NULL DEFAULT ''`;
  })().catch((error) => {
    schemaReady = undefined;
    throw error;
  });
  return schemaReady;
}

const areaOf = (base) => Math.round(base.plots.reduce((sum, plot) => sum + plot.area, 0) * 100) / 100;

export async function readPlotBase() {
  await ensurePlotBaseSchema();
  const rows = await sql()`SELECT payload, revision, updated_by, updated_at::text AS updated_at FROM agronexus_plot_bases WHERE id = ${plotBaseId} LIMIT 1`;
  if (!rows[0]) return null;
  return { ...decodeSectionPayload(rows[0].payload), revision: Number(rows[0].revision), updatedBy: rows[0].updated_by, updatedAt: rows[0].updated_at };
}

// Grava a base; sem revisão de referência só cria (carga inicial), nunca sobrescreve.
export async function savePlotBase(input, baseRevision, actor, login = "") {
  await ensurePlotBaseSchema();
  const base = normalizeBase(input);
  const payload = JSON.stringify(encodeSectionPayload(base));
  const db = sql();
  let revision;
  if (baseRevision === null || baseRevision === undefined) {
    const inserted = await db`INSERT INTO agronexus_plot_bases (id, payload, revision, updated_by) VALUES (${plotBaseId}, ${payload}::jsonb, 1, ${actor})
      ON CONFLICT (id) DO NOTHING RETURNING revision`;
    if (!inserted[0]) throw fail(409, "A base já existe. Recarregue a tela.");
    revision = 1;
  } else {
    const updated = await db`UPDATE agronexus_plot_bases SET payload = ${payload}::jsonb, revision = revision + 1, updated_by = ${actor}, updated_at = NOW()
      WHERE id = ${plotBaseId} AND revision = ${Number(baseRevision)} RETURNING revision`;
    if (!updated[0]) throw fail(409, "A base foi alterada por outra pessoa enquanto você editava. Recarregue para ver a versão atual.");
    revision = Number(updated[0].revision);
  }
  await db`INSERT INTO agronexus_plot_base_versions (base_id, revision, payload, plot_count, area, updated_by, updated_login)
    VALUES (${plotBaseId}, ${revision}, ${payload}::jsonb, ${base.plots.length}, ${areaOf(base)}, ${actor}, ${login})`;
  return { revision, plots: base.plots.length, area: areaOf(base) };
}

async function versions() {
  await ensurePlotBaseSchema();
  const rows = await sql()`SELECT revision, plot_count, area::float AS area, updated_by, updated_at::text AS updated_at
    FROM agronexus_plot_base_versions WHERE base_id = ${plotBaseId} ORDER BY revision DESC LIMIT 40`;
  return rows.map((row) => ({ revision: Number(row.revision), plots: Number(row.plot_count), area: Number(row.area), updatedBy: row.updated_by, updatedAt: row.updated_at }));
}

async function version(revision) {
  await ensurePlotBaseSchema();
  const rows = await sql()`SELECT payload FROM agronexus_plot_base_versions WHERE base_id = ${plotBaseId} AND revision = ${Number(revision)} LIMIT 1`;
  if (!rows[0]) throw fail(404, "Versão não encontrada.");
  return decodeSectionPayload(rows[0].payload);
}

// Log: cada versão da base comparada com a anterior.
export async function changeLog(limit = 40) {
  await ensurePlotBaseSchema();
  const logins = await loginsByName();
  const rows = await sql()`SELECT revision, payload, updated_by, updated_login, updated_at::text AS updated_at
    FROM agronexus_plot_base_versions WHERE base_id = ${plotBaseId} ORDER BY revision DESC LIMIT ${limit + 1}`;
  const versions = rows.map((row) => ({ revision: Number(row.revision), base: decodeSectionPayload(row.payload), by: row.updated_by, login: row.updated_login || logins.get(String(row.updated_by || "").trim().toLowerCase()) || "", at: row.updated_at }));
  return versions.slice(0, limit).map((version, index) => {
    const previous = versions[index + 1]?.revision === version.revision - 1 ? versions[index + 1].base : null;
    return {
      source: "talhoes",
      id: `base|${version.revision}`,
      at: version.at,
      by: version.by,
      login: version.login,
      target: `Talhões e variedades · safra ${version.base.season}`,
      revision: version.revision,
      kind: version.revision === 1 ? "criado" : "alterado",
      changes: version.revision === 1 || previous ? diffPlotBase(previous, version.base) : ["Versão anterior fora do período consultado"],
    };
  });
}

async function jsonBody(request) {
  if (request.body && typeof request.body === "object" && !Buffer.isBuffer(request.body)) return request.body;
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBody) throw fail(413, "Base grande demais para salvar.");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    throw fail(400, "Conteúdo inválido.");
  }
}

export async function plotBaseHandler(request, response, url) {
  try {
    const user = await currentUser(request);
    if (!user) return sendError(response, 401, "Sessão expirada. Entre novamente.");
    if (!canSeePreview("variedades", user)) return sendError(response, 403, previewMessage);
    if (request.method === "GET") {
      if (url.searchParams.get("log")) return response.status(200).json({ entries: await changeLog() });
      if (url.searchParams.get("history")) return response.status(200).json({ versions: await versions() });
      if (url.searchParams.get("version")) return response.status(200).json({ base: await version(url.searchParams.get("version")) });
      return response.status(200).json({ base: await readPlotBase() });
    }
    if (request.method !== "POST") {
      response.setHeader("Allow", "GET, POST");
      return sendError(response, 405, "Método não permitido.");
    }
    if (!canEditPlanning(user)) return sendError(response, 403, "Apenas administradores e coordenadores de produção podem alterar a base de talhões.");
    const body = await jsonBody(request);
    if (body.action !== "save") return sendError(response, 400, "Ação inválida.");
    if (body.baseRevision === undefined || body.baseRevision === null) return sendError(response, 400, "Versão de referência ausente.");
    return response.status(200).json(await savePlotBase(body.base, body.baseRevision, user.display_name || user.name || user.username, user.username));
  } catch (error) {
    if (error instanceof PlotBaseValidationError || error?.name === "PlotBaseValidationError") return sendError(response, 400, error.message);
    if (error?.status) return sendError(response, error.status, error.message);
    console.error("Plot base", error);
    return sendError(response, 500, "Falha ao salvar a base de talhões.");
  }
}
