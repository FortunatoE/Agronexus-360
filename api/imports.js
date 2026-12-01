// Importação automática (Power Automate): recebe um arquivo do SAP por
// requisição e aplica na base central como a importação manual da tela.
//
// POST /api/imports?name=<arquivo>&modified=<data ISO opcional>
// Authorization: Bearer <IMPORT_TOKEN>
// Corpo: o conteúdo binário do arquivo .xlsx.
// Planejamento de manejo, base de talhões e planilhas de planejamento seguem para
// ./_manejo.js, ./_plot-base.js e ./_planning-docs.js.
import { createHash, randomBytes } from "node:crypto";
import * as XLSX from "xlsx";
import { readSection, writeSection } from "./_core.js";
import { recordEvent, sourcePaused, tokenAuthorized } from "./_automations.js";
import { importWarnings, parseImportWorkbook, sourceFromFileName } from "./_generated/import-parse.mjs";
import { isManejoRequest, manejoHandler } from "./_manejo.js";
import { isPlotBaseRequest, plotBaseHandler } from "./_plot-base.js";
import { isPlanningDocRequest, planningDocHandler } from "./_planning-docs.js";

const maxBytes = 4_400_000;
const actor = "Importação automática";

// Registra no histórico de automações sem nunca derrubar a importação.
async function logEvent(event) {
  try {
    await recordEvent({ kind: "importacao", origin: "power-automate", ...event });
  } catch (error) {
    console.error("Automation event", error);
  }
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

// Lê, altera e grava uma seção, repetindo se outra gravação ocorrer no meio.
async function updateSection(name, change) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const current = await readSection(name);
    const next = change(current?.value);
    if (next === undefined) return null;
    const revision = await writeSection(name, next, current ? current.revision : null);
    if (revision) return revision;
  }
  throw Object.assign(new Error("A base está recebendo muitas alterações ao mesmo tempo. Tente novamente."), { status: 503 });
}

const newId = (prefix) => `${prefix}-${Date.now()}-${randomBytes(3).toString("hex")}`;

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  // Planejamento de manejo e base de talhões têm tratamento próprio.
  const route = new URL(request.url || "/", "http://localhost");
  if (isManejoRequest(request, route)) return manejoHandler(request, response, route);
  if (isPlotBaseRequest(route)) return plotBaseHandler(request, response, route);
  if (isPlanningDocRequest(route)) return planningDocHandler(request, response, route);
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return response.status(405).json({ error: "Método não permitido." });
  }
  if (!process.env.IMPORT_TOKEN) return response.status(503).json({ error: "IMPORT_TOKEN não configurado." });
  if (!tokenAuthorized(request)) return response.status(401).json({ error: "Não autorizado." });
  let fileName = "";
  let source = null;
  try {
    const url = new URL(request.url || "/", "http://localhost");
    fileName = String(url.searchParams.get("name") || "").trim().slice(0, 200);
    source = sourceFromFileName(fileName);
    if (!fileName || !/\.(xlsx|xls)$/i.test(fileName)) return response.status(400).json({ error: "Informe o nome do arquivo .xlsx em ?name=." });
    // Arquivo que não é uma fonte operacional (ex.: log ou a própria planilha) é ignorado sem erro.
    if (!source) {
      const reason = `Arquivo sem fonte correspondente: ${fileName}.`;
      await logEvent({ fileName, status: "ignorado", detail: reason });
      return response.status(200).json({ ignored: true, reason });
    }

    const body = await rawBody(request);
    if (!body.length) {
      await logEvent({ source: source.key, fileName, status: "recusado", detail: "Arquivo vazio." });
      return response.status(400).json({ error: "Arquivo vazio." });
    }
    if (await sourcePaused(source.key)) {
      const reason = `${source.title} está pausada no AgroNexus; a base não foi alterada.`;
      await logEvent({ source: source.key, fileName, status: "pausado", detail: reason });
      return response.status(200).json({ paused: true, source: source.key, reason });
    }
    const contentHash = createHash("sha256").update(body).digest("hex");
    const modifiedParam = Date.parse(String(url.searchParams.get("modified") || ""));
    const fileModifiedAt = Number.isFinite(modifiedParam) ? new Date(modifiedParam).toISOString() : new Date().toISOString();

    const imports = (await readSection("imports"))?.value || {};
    if (imports[source.key]?.contentHash === contentHash) {
      await logEvent({ source: source.key, fileName, status: "igual", detail: "Arquivo idêntico ao último importado." });
      return response.status(200).json({ skipped: true, source: source.key, reason: "Arquivo idêntico ao último importado." });
    }

    let parsed;
    try {
      parsed = parseImportWorkbook(XLSX, body, source.key, source.header);
    } catch (error) {
      const reason = `Não foi possível ler ${fileName}: ${error instanceof Error ? error.message : "formato inesperado"}.`;
      await logEvent({ source: source.key, fileName, status: "recusado", detail: reason });
      return response.status(422).json({ error: reason });
    }
    if (!parsed.rowCount) {
      const reason = `${fileName} não tem linhas de dados. Nada foi alterado.`;
      await logEvent({ source: source.key, fileName, status: "recusado", detail: reason });
      return response.status(422).json({ error: reason });
    }
    const warnings = importWarnings(parsed.rows, source.key).total;
    const importedAt = new Date().toISOString();
    const summary = { fileName, fileModifiedAt, importedAt, rows: parsed.rowCount, sheets: parsed.sheets, contentHash, origin: "Power Automate" };

    await updateSection("datasets", (datasets) => ({ ...(datasets || {}), [source.key]: parsed.rows }));
    let previousRows = 0;
    await updateSection("imports", (current) => {
      previousRows = current?.[source.key]?.rows || 0;
      return { ...(current || {}), [source.key]: summary };
    });
    await updateSection("importHistory", (history) => {
      const list = Array.isArray(history) ? history : [];
      const version = list.filter((entry) => entry?.source === source.key).length + 1;
      return [{ ...summary, id: newId("import"), source: source.key, version, previousRows, warnings }, ...list].slice(0, 80);
    });
    await updateSection("auditEvents", (events) => {
      const list = Array.isArray(events) ? events : [];
      const detail = `${source.title}: ${parsed.rowCount} linhas importadas${warnings ? `; ${warnings} validações pendentes` : ""} (Power Automate).`;
      return [{ id: newId("audit"), actor, detail, kind: "import", createdAt: importedAt }, ...list]
        .sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)))
        .slice(0, 120);
    });
    console.log("Importação automática", source.key, parsed.rowCount, "linhas");
    await logEvent({ source: source.key, fileName, status: "importado", rows: parsed.rowCount, detail: `${previousRows} linhas antes${warnings ? `; ${warnings} validações pendentes` : ""}.` });
    return response.status(200).json({ imported: true, source: source.key, title: source.title, rows: parsed.rowCount, warnings, previousRows });
  } catch (error) {
    await logEvent({ source: source?.key || "", fileName, status: "erro", detail: error?.status ? error.message : "Falha ao importar o arquivo." });
    if (error?.status) return response.status(error.status).json({ error: error.message });
    console.error("Automatic import", error);
    return response.status(500).json({ error: "Falha ao importar o arquivo." });
  }
}
