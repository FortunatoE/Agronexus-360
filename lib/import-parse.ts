// Leitura das planilhas importadas. Usada pelo worker do navegador e pela
// importação automática no servidor (Power Automate), para que as duas leiam
// os arquivos exatamente do mesmo jeito.
import type * as XLSXModule from "xlsx";
import { pendingOrderDetailFields } from "@/lib/pending-order-fields.mjs";
import { compactOperationalRow, headerKey, readText, type CompactSource, type OperationalRow } from "@/lib/reconciliation";

export type ImportSourceKey =
  | "planejamento" | "execucao" | "consumo" | "estoque" | "estoqueMb52"
  | "transito" | "pedidos" | "estoqueWeb" | "solicitacoesWeb" | "pedidosCompra";

type XLSX = typeof XLSXModule;

// Mesmos valores de sourceConfig em app/page.tsx (um teste confere).
export const importSources: { key: ImportSourceKey; title: string; header: number; fileNames: string[] }[] = [
  { key: "planejamento", title: "Planejamento", header: 0, fileNames: ["PLANEJAMENTO"] },
  { key: "execucao", title: "Execução SAP", header: 1, fileNames: ["ZPS007"] },
  { key: "consumo", title: "Consumo SAP", header: 3, fileNames: ["CN52"] },
  { key: "estoque", title: "Estoque por lote", header: 0, fileNames: ["ZMM_BATCH", "ZMMBATCH"] },
  { key: "estoqueMb52", title: "Estoque complementar", header: 1, fileNames: ["MB52"] },
  { key: "transito", title: "Materiais em trânsito", header: 1, fileNames: ["MB5T"] },
  { key: "pedidos", title: "Pedidos pendentes", header: 0, fileNames: ["PEDIDOS PENDENTES"] },
  { key: "estoqueWeb", title: "Estoque webAgil", header: 0, fileNames: ["ESTOQUE WEBAGIL"] },
  { key: "solicitacoesWeb", title: "Solicitações webAgil", header: 0, fileNames: ["RELACAO DE SOLICITACAO WEBAGIL"] },
  { key: "pedidosCompra", title: "Pedidos de compra", header: 1, fileNames: ["PEDIDOS COMPRA"] },
];

export const compactSource: Partial<Record<ImportSourceKey, CompactSource>> = {
  planejamento: "planning",
  execucao: "execution",
  consumo: "consumption",
  estoque: "stock",
  estoqueMb52: "stock",
  transito: "transit",
  pedidos: "pending",
};

// "MB52.XLSX", "PEDIDOS PENDENTES.xlsx" → fonte. Nome desconhecido → null.
// Nomes gerados pelos sistemas, além do nome padrão de cada fonte.
const generatedFileNames: Partial<Record<ImportSourceKey, RegExp[]>> = {
  // Extração consolidada do planejamento: PlanejamentoConsolidado_1796038195648.xlsx
  planejamento: [/^PLANEJAMENTO ?CONSOLIDADO( [0-9 ]+)?$/],
  // Consulta de estoque do webAgil: U_31511-T_ConsultaEstoque-D_20261125083906.xlsx
  estoqueWeb: [/^U [0-9]+ T CONSULTA ?ESTOQUE D [0-9]+$/],
};

// Aceita o nome padrão (MB52), o nome com data/hora no fim (MB52 01-12-2026,
// com pelo menos 6 dígitos, para não confundir com cópias como "MB52 (1)") e
// os nomes gerados acima. Extensão repetida (.xlsx.xlsx) é ignorada.
export function sourceFromFileName(fileName: string) {
  const base = String(fileName).replace(/^.*[\\/]/, "").replace(/(\.(xlsx|xlsm|xls))+$/i, "");
  const key = base.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
  const matchesName = (name: string) => {
    const standard = name.replace(/[^A-Z0-9]+/g, " ");
    if (key === standard) return true;
    if (!key.startsWith(`${standard} `)) return false;
    const suffix = key.slice(standard.length + 1);
    return /^[0-9 ]+$/.test(suffix) && suffix.replace(/ /g, "").length >= 6;
  };
  return importSources.find((source) =>
    source.fileNames.some(matchesName) || (generatedFileNames[source.key] || []).some((pattern) => pattern.test(key)),
  ) ?? null;
}

function stockHeaderRow(XLSX: XLSX, sheet: XLSXModule.WorkSheet) {
  const preview = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" }).slice(0, 8);
  const index = preview.findIndex((row) => {
    const headers = row.map(headerKey);
    const hasAvailableBalance = headers.includes(headerKey("Utilização livre")) || headers.includes(headerKey("Util.livre"));
    return (headers.includes("CENTRO") || headers.includes("CEN"))
      && headers.includes(headerKey("Texto breve material"))
      && hasAvailableBalance;
  });
  return index >= 0 ? index : 0;
}

function pendingRowsFrom(XLSX: XLSX, workbook: XLSXModule.WorkBook) {
  const quantityHeaders = new Set([
    ...pendingOrderDetailFields.ordered.aliases, ...pendingOrderDetailFields.remaining.aliases,
  ].map(headerKey));
  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    const preview = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" }).slice(0, 15);
    const header = preview.findIndex((row) => {
      const headers = row.map(headerKey);
      return headers.includes(headerKey("Descrição Material"))
        && headers.some((value) => quantityHeaders.has(value));
    });
    if (header < 0) continue;
    return XLSX.utils.sheet_to_json<OperationalRow>(sheet, { range: header, defval: "" })
      .filter((row) => Boolean(readText(row, "Descrição Material", "Descricao Material", "Produto solicitado")))
      .filter((row) => !["SIM", "S", "X", "TRUE"].includes(headerKey(readText(row, "Eliminado?", "Eliminado", "Cancelado"))));
  }
  throw new Error("Não localizei Descrição Material e Saldo Forn no arquivo de pedidos pendentes.");
}

function sheetRows(XLSX: XLSX, workbook: XLSXModule.WorkBook, key: ImportSourceKey, header: number) {
  if (key === "pedidos") return pendingRowsFrom(XLSX, workbook);
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const range = key === "estoque" || key === "estoqueMb52" ? stockHeaderRow(XLSX, sheet) : header;
  return XLSX.utils.sheet_to_json<OperationalRow>(sheet, { range, defval: "" });
}

// Lê a planilha e devolve as linhas no formato salvo na base.
export function parseImportWorkbook(XLSX: XLSX, data: ArrayBuffer | Uint8Array, key: ImportSourceKey, header: number) {
  const workbook = XLSX.read(data, { type: "array" });
  const sourceRows = sheetRows(XLSX, workbook, key, header);
  // As fontes webAgil alimentam a emissão de viagens e precisam conservar
  // campos como solicitação, lote, estoque, destino e operador logístico.
  // As demais fontes continuam compactadas para não sobrecarregar a base.
  const source = compactSource[key];
  const rows = source ? sourceRows.map((row) => compactOperationalRow(row, source)) : sourceRows;
  return { rows, rowCount: sourceRows.length, sheets: workbook.SheetNames };
}

export function importWarnings(rows: OperationalRow[], source: ImportSourceKey) {
  const materialRequired = source !== "planejamento" && source !== "execucao";
  let missingMaterial = 0;
  let missingQuantity = 0;
  rows.forEach((row) => {
    const material = readText(row, "Produto", "Texto breve material", "Descrição Material", "Descricao Material", "Descrição Produto", "Descricao Produto", "Texto material");
    const quantity = readText(row, "Quantidade", "Qt. Solicitada", "Qt Solicitada", "Saldo", "Util.livre", "Saldo Forn", "Qtd.pedido", "Qtde. talhão", "Qtd.retirada");
    if (materialRequired && !material) missingMaterial += 1;
    if (material && !quantity) missingQuantity += 1;
  });
  return { missingMaterial, missingQuantity, total: missingMaterial + missingQuantity };
}
