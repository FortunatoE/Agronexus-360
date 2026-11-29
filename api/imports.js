// Importação automática (Power Automate): recebe um arquivo do SAP por
// requisição e aplica na base central como a importação manual da tela.
//
// POST /api/imports?name=<arquivo>&modified=<data ISO opcional>
// Authorization: Bearer <IMPORT_TOKEN>
// Corpo: o conteúdo binário do arquivo .xlsx.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import * as XLSX from "xlsx";
import { readSection, writeSection } from "./_core.js";
import { importWarnings, parseImportWorkbook, sourceFromFileName } from "./_generated/import-parse.mjs";

const maxBytes = 4_400_000;
const actor = "Importação automática";

function authorized(request) {
  const token = process.env.IMPORT_TOKEN || "";
  const header = String(request.headers?.authorization || "");
  const expected = `Bearer ${token}`;
  return token.length >= 24 && header.length === expected.length && timingSafeEqual(Buffer.from(header), Buffer.from(expected));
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
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return response.status(405).json({ error: "Método não permitido." });
  }
  if (!process.env.IMPORT_TOKEN) return response.status(503).json({ error: "IMPORT_TOKEN não configurado." });
  if (!authorized(request)) return response.status(401).json({ error: "Não autorizado." });
  try {
    const url = new URL(request.url || "/", "http://localhost");
    const fileName = String(url.searchParams.get("name") || "").trim().slice(0, 200);
    const source = sourceFromFileName(fileName);
    if (!fileName || !/\.(xlsx|xls)$/i.test(fileName)) return response.status(400).json({ error: "Informe o nome do arquivo .xlsx em ?name=." });
    // Arquivo que não é uma fonte operacional (ex.: log ou a própria planilha) é ignorado sem erro.
    if (!source) return response.status(200).json({ ignored: true, reason: `Arquivo sem fonte correspondente: ${fileName}.` });

    const body = await rawBody(request);
    if (!body.length) return response.status(400).json({ error: "Arquivo vazio." });
    const contentHash = createHash("sha256").update(body).digest("hex");
    const modifiedParam = Date.parse(String(url.searchParams.get("modified") || ""));
    const fileModifiedAt = Number.isFinite(modifiedParam) ? new Date(modifiedParam).toISOString() : new Date().toISOString();

    const imports = (await readSection("imports"))?.value || {};
    if (imports[source.key]?.contentHash === contentHash) {
      return response.status(200).json({ skipped: true, source: source.key, reason: "Arquivo idêntico ao último importado." });
    }

    let parsed;
    try {
      parsed = parseImportWorkbook(XLSX, body, source.key, source.header);
    } catch (error) {
      return response.status(422).json({ error: `Não foi possível ler ${fileName}: ${error instanceof Error ? error.message : "formato inesperado"}.` });
    }
    if (!parsed.rowCount) return response.status(422).json({ error: `${fileName} não tem linhas de dados. Nada foi alterado.` });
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
    return response.status(200).json({ imported: true, source: source.key, title: source.title, rows: parsed.rowCount, warnings, previousRows });
  } catch (error) {
    if (error?.status) return response.status(error.status).json({ error: error.message });
    console.error("Automatic import", error);
    return response.status(500).json({ error: "Falha ao importar o arquivo." });
  }
}
