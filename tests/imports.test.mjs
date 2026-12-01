// Importação automática: identificação da fonte pelo nome e leitura de uma
// planilha fictícia gerada no próprio teste. Usa o arquivo que roda no servidor.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as XLSX from "xlsx";
import { importSources, parseImportWorkbook, sourceFromFileName } from "../api/_generated/import-parse.mjs";

test("o nome do arquivo exportado pelo SAP indica a fonte", () => {
  const cases = {
    "MB52.XLSX": "estoqueMb52",
    "MB5T.xlsx": "transito",
    "CN52.XLSX": "consumo",
    "ZPS007.xlsx": "execucao",
    "ZMM_BATCH.xlsx": "estoque",
    "PEDIDOS PENDENTES.xlsx": "pedidos",
    "PEDIDOS COMPRA.xlsx": "pedidosCompra",
    "Relação de solicitação webAgil.xlsx": "solicitacoesWeb",
    "Estoque webAgil.xlsx": "estoqueWeb",
    "C:/pasta/dados/PLANEJAMENTO.xlsx": "planejamento",
  };
  for (const [name, key] of Object.entries(cases)) assert.equal(sourceFromFileName(name)?.key, key, name);
  for (const name of ["log.xlsx", "MB52 copia.xlsx", "script_atualizardemanda.xlsm"]) assert.equal(sourceFromFileName(name), null, name);
});

test("nomes gerados pelos sistemas e com data no fim também indicam a fonte", () => {
  const cases = {
    "PlanejamentoConsolidado_1796038195648.xlsx.xlsx": "planejamento",
    "PlanejamentoConsolidado.xlsx": "planejamento",
    "U_31511-T_ConsultaEstoque-D_20261125083906.xlsx": "estoqueWeb",
    "MB52 01-12-2026.xlsx": "estoqueMb52",
    "ZPS007_20261201.xlsx": "execucao",
    "PEDIDOS COMPRA 2026-12-01 0715.xlsx": "pedidosCompra",
  };
  for (const [name, key] of Object.entries(cases)) assert.equal(sourceFromFileName(name)?.key, key, name);
  // Cópias e planilhas de planejamento de outros temas continuam ignoradas.
  for (const name of ["MB52 (1).xlsx", "MB52 1.xlsx", "PLANEJAMENTO MANEJO.xlsx", "GERAL - Base planejamento variedades.xlsx", "MB52 copia 20261201.xlsx"]) {
    assert.equal(sourceFromFileName(name), null, name);
  }
});

test("fontes e linhas de cabeçalho iguais às da tela de Importações", () => {
  const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8").replace(/\s+/g, " ");
  for (const source of importSources) {
    const pattern = new RegExp(`key: "${source.key}", title: "[^"]+", hint: "[^"]+", header: (\\d+)`);
    assert.equal(Number(page.match(pattern)?.[1]), source.header, source.key);
  }
});

test("planilha de trânsito é lida a partir da linha de cabeçalho configurada", () => {
  const sheet = XLSX.utils.aoa_to_sheet([
    ["Relatório MB5T"],
    ["Centro receptor", "Pedido", "Texto breve material", "Qtd.trânsito", "UMB"],
    ["AAA1", "4500000001", "PRODUTO A", 10, "L"],
    ["AAA1", "4500000002", "PRODUTO B", 5, "KG"],
  ]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Dados");
  const data = XLSX.write(book, { type: "array", bookType: "xlsx" });
  const parsed = parseImportWorkbook(XLSX, data, "transito", 1);
  assert.equal(parsed.rowCount, 2);
  assert.deepEqual(parsed.sheets, ["Dados"]);
  assert.ok(parsed.rows.every((row) => row._c === 1), "linhas compactadas como na importação manual");
});
