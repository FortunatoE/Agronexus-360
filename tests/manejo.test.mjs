// Planejamento de manejo: leitura dos três formatos de planilha dos coordenadores,
// com planilhas fictícias montadas no próprio teste.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as XLSX from "xlsx";
import { designArea, isManejoFileName, manejoFileMeta, parseManejoWorkbook, productVolume } from "../api/_generated/manejo-parse.mjs";

function workbook(sheets) {
  const book = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), name);
  return XLSX.write(book, { type: "array", bookType: "xlsx" });
}

test("nomes de arquivo das planilhas de manejo", () => {
  for (const name of ["MANEJO SOJA.xlsx", "HERBICIDA ALGODÃO.xlsx", "FUNGICIDA SOJA.xlsm", "TS e SULCO - SOJA.xlsx", "COUNTER e VERANGO - Planejamento.xlsx"]) assert.ok(isManejoFileName(name), name);
  for (const name of ["MB52.xlsx", "~$MANEJO SOJA.xlsx", "PLANEJAMENTO.xlsx", "MANEJO.rar"]) assert.equal(isManejoFileName(name), false, name);
  assert.deepEqual(manejoFileMeta("MANEJO REGENERATIVO - SOJA .xlsx").culture, "Soja", "regenerativo é um dos manejos da soja");
  assert.deepEqual(manejoFileMeta("HERBICIDA ALGODÃO.xlsx"), { key: "HERBICIDA ALGODAO", culture: "Algodão", family: "Herbicida" });
});

test("receita: dose por aplicação com DAE e abrangência pela aba PLANEJAMENTO", () => {
  const recipe = [
    ["", "SAFRA 2026 / 2027"],
    [],
    [],
    ["", "", "", "", "", "PRE PLANTIO", "PRE EMERG", 15, 22],
    ["", "GRUPO", "PRODUTO", "TOTAL", "N° APLIC.", "APLIC. 01", "APLIC. 02", "APLIC. 03", "APLIC. 04"],
    ["", "INSETICIDA", "PRETORIAN", 2, 2, "", "", 1, 1],
    ["", "ADJUVANTE", "ASSIST", 0, 0],
    ["", "FERT FOLIAR", "MAP", 2, 1, 2],
  ];
  const data = workbook({
    MANEJO: recipe,
    "MANEJO APHELENCHOIDES": recipe.map((row, index) => (index === 5 ? ["", "INSETICIDA", "PRETORIAN", 3, 1, "", "", 3] : row)),
    PLANEJAMENTO: [
      [], [], [],
      ["", "NUCLEO", "FAZENDA", "TL", "AREA", "CULTURA ", "AREA APHELENCHOIDES"],
      ["", "NC-PIR", "FAZENDA A", "PI-01", 100, "SOJA", 0],
      ["", "NC-PIR", "FAZENDA A", "PI-02", 200, "SOJA", 80],
    ],
  });
  const file = parseManejoWorkbook(XLSX, data, "MANEJO SOJA.xlsx");
  const [standard, aph] = file.designs;
  assert.equal(standard.name, "Padrão");
  assert.deepEqual(standard.applications.map((a) => [a.label, a.timing]), [["Pre plantio", ""], ["Aplic. 03", "15 DAE"], ["Aplic. 04", "22 DAE"]]);
  assert.deepEqual(standard.products.map((p) => [p.group, p.product, p.total, p.applications]), [["Inseticida", "PRETORIAN", 2, 2], ["Fert foliar", "MAP", 2, 1]]);
  assert.deepEqual(standard.plots.map((p) => [p.plot, p.area]), [["PI-01", 100]], "padrão fica com os talhões sem área especial");
  assert.equal(aph.name, "Aphelenchoides");
  assert.deepEqual(aph.plots.map((p) => [p.plot, p.area]), [["PI-02", 80]], "área especial usa a área informada");
  assert.equal(productVolume(aph.products[0], aph.applications, designArea(aph)), 240);
});

test("talhão: etapas, nomes da PREMISSA e variantes por doses iguais", () => {
  const data = workbook({
    "MANEJO HERB.": [
      ["", "SAFRA 2026 / 2027"],
      ["", "HERBICIDA SOJA"],
      ["", "", "", 3000, "", "", "", -2, "", 15],
      ["", "", "", 400, "", "", "", "DESSECAÇÃO PLANTIO", "", "PÓS EMERGENTE 1"],
      ["NUCLEO", "FAZENDA", "TL", "AREA", "CULTURA ", "SOJA 26 / 27", "TEC2", "2,4D", "ASSIST", "2,4D2"],
      ["NC-AGV", "FAZENDA B", "AV-01", 130, "SOJA", "VARIEDADE X", "I2X", 2, 0.5, 1],
      ["NC-AGV", "FAZENDA B", "AV-02", 120, "SOJA", "VARIEDADE X", "I2X", 2, 0.5, 1],
      ["NC-PIR", "FAZENDA A", "PI-35B", 232, "SOJA", "VARIEDADE Y", "IPRO", 0, 0.5, 0],
      ["NC-PIR", "FAZENDA A", "PI-36B", 226, "SOJA", "VARIEDADE Y", "IPRO", 0, 0, 0],
    ],
    PREMISSA: [["Atributo", "Produto"], ["2,4D", "MIRANT"], ["2,4D2", "MIRANT"], ["ASSIST", "ASSIST EC"]],
  });
  const file = parseManejoWorkbook(XLSX, data, "HERBICIDA SOJA.xlsx");
  assert.deepEqual(file.designs.map((d) => [d.name, d.plots.length, designArea(d)]), [["I2X", 2, 250], ["IPRO", 1, 232]]);
  const [i2x] = file.designs;
  assert.deepEqual(i2x.applications.map((a) => [a.label, a.timing]), [["Dessecação plantio", "-2 DAE"], ["Pós emergente 1", "15 DAE"]]);
  assert.deepEqual(i2x.products.map((p) => [p.product, p.total]), [["MIRANT", 3], ["ASSIST EC", 0.5]], "2,4D e 2,4D2 viram MIRANT em etapas diferentes");
  assert.match(file.warnings.join(" "), /1 talhão\(ões\) sem nenhuma dose/);
});

test("variedade: produtos marcados com X, dose e etapa nas linhas de cima", () => {
  const data = workbook({
    PLANEJAMENTO: [
      ["", "SAFRA 2026 / 2027"],
      ["", "FUNGICIDA SOJA"],
      ["", "", "", "1º FUNGICIDA (25 DAE)", "", "2º FUNGICIDA (40 DAE)"],
      ["", "", "", 0.6, 0.3, 1.5],
      ["", "VARIEDADE", "TEC", "BELYAN", "BLAVITY", "UNIZEB GOLD"],
      ["", "VARIEDADE 1", "I2X", "X", "", "X"],
      ["", "VARIEDADE 2", "I2X", "X", "", "X"],
      ["", "VARIEDADE X", "IPRO", "", "X", "X"],
    ],
  });
  const file = parseManejoWorkbook(XLSX, data, "FUNGICIDA SOJA.xlsx");
  assert.deepEqual(file.designs.map((d) => d.varieties), [["VARIEDADE 1", "VARIEDADE 2"], ["VARIEDADE X"]]);
  assert.deepEqual(file.designs[0].applications.map((a) => [a.label, a.dae]), [["1º fungicida", 25], ["2º fungicida", 40]]);
  assert.deepEqual(file.designs[0].products.map((p) => [p.product, p.total]), [["BELYAN", 0.6], ["UNIZEB GOLD", 1.5]]);
});

test("TS e sulco: dose por 100 kg de semente fica fora do volume por hectare", () => {
  const data = workbook({
    TS_BIOLOGICOS: [
      [], [], [],
      ["", "GRUPO", "PRODUTO", "ATIVO", "DOSE P/ 100 KG", "DOSE SULCO HA"],
      ["", "TRAT. SEM", "CRUISER 600 FS", "Inseticida", 0.35, "-"],
      ["", "SULCO", "AMYLOTROP", "Biológico", 0.2, 0.2],
    ],
  });
  const [design] = parseManejoWorkbook(XLSX, data, "MANEJO ALGODAO.xlsx").designs;
  assert.deepEqual(design.applications.map((a) => a.unit), ["dose/100 kg", "dose/ha"]);
  assert.equal(productVolume(design.products[1], design.applications, 100), 20);
  assert.equal(productVolume(design.products[0], design.applications, 100), null);
});

test("planejamento de manejo em teste: liberado só para o usuário listado", async () => {
  const { canSeePreview } = await import("../lib/feature-access.mjs");
  assert.equal(canSeePreview("manejo", { name: "Emmanuel Fortunato", username: "x" }), true);
  assert.equal(canSeePreview("manejo", { display_name: "  emmanuel   FORTUNATO " }), true, "linha do banco, sem diferença de caixa e espaços");
  assert.equal(canSeePreview("manejo", { name: "Outro Admin", username: "admin" }), false);
  assert.equal(canSeePreview("manejo", null), false);
});

test("perfis: coordenador edita o planejamento, técnico só acompanha, administrativo não vê", async () => {
  const { canSeePreview, canEditPlanning, normalizeRole, isProductionRole, roleLabel } = await import("../lib/feature-access.mjs");
  for (const feature of ["manejo", "variedades", "planejamento"]) {
    assert.equal(canSeePreview(feature, { name: "A", role: "admin" }), true);
    assert.equal(canSeePreview(feature, { name: "C", role: "coordenador" }), true);
    assert.equal(canSeePreview(feature, { name: "T", role: "tecnico" }), true);
    assert.equal(canSeePreview(feature, { name: "O", role: "viewer" }), false);
  }
  assert.equal(canEditPlanning({ role: "admin" }), true);
  assert.equal(canEditPlanning({ role: "coordenador" }), true);
  assert.equal(canEditPlanning({ role: "tecnico" }), false);
  assert.equal(canEditPlanning({ role: "viewer" }), false);
  assert.equal(canEditPlanning(null), false);
  assert.equal(normalizeRole("superuser"), "viewer", "papel desconhecido vira administrativo");
  assert.equal(isProductionRole("tecnico"), true);
  assert.equal(isProductionRole("viewer"), false);
  assert.equal(roleLabel("viewer"), "Administrativo (operador)");
});

test("guias por usuário: lista vazia libera todas; admin sempre vê tudo", async () => {
  const { canSeeTab, canSeePreview, parseTabs } = await import("../lib/feature-access.mjs");
  const tecnico = { role: "tecnico", tabs: ["Acompanhamento", "Calendarização", "Visão geral"] };
  assert.equal(canSeeTab(tecnico, "Calendarização"), true);
  assert.equal(canSeeTab(tecnico, "Planejamento de manejo"), false);
  assert.equal(canSeePreview("manejo", tecnico), false, "API do manejo recusa quem não tem a guia");
  assert.equal(canSeePreview("manejo", { role: "tecnico", tabs: [] }), true);
  assert.equal(canSeePreview("planejamento", { role: "coordenador", tabs: ["Produtos aéreos"] }), true);
  assert.equal(canSeeTab({ role: "admin", tabs: ["Visão geral"] }, "Usuários"), true);
  assert.equal(canSeeTab(null, "Visão geral"), false);
  assert.deepEqual(parseTabs('["Visão geral"," Visão geral ","",1]'), ["Visão geral", "1"]);
  assert.deepEqual(parseTabs("não é json"), []);
});

test("manejo salvo pela tela é validado e tem os totais recalculados", async () => {
  const { normalizeDesign, designGrid } = await import("../api/_generated/manejo-model.mjs");
  const design = normalizeDesign({
    culture: " Soja ", name: "Teste", family: "Inseticida",
    applications: [{ key: "a1", label: "Pós", dae: "15" }, { key: "a1", label: "Repetida", unit: "inválida" }],
    products: [{ group: "Inseticida", product: " produto x ", doses: { a1: "0,5", a1_: 1, outra: 9 } }],
    plots: [{ nucleus: "NC-A", plot: "T-1", area: "100" }, { plot: "" }],
  });
  assert.deepEqual(design.applications.map((a) => [a.key, a.dae, a.unit]), [["a1", 15, "dose/ha"], ["a1_", null, "dose/ha"]]);
  assert.deepEqual(design.products[0], { group: "Inseticida", product: "PRODUTO X", doses: { a1: 0.5, a1_: 1 }, total: 1.5, applications: 2 });
  assert.deepEqual(design.plots.map((p) => [p.plot, p.area]), [["T-1", 100]]);
  assert.throws(() => normalizeDesign({ culture: "Soja", name: "" }), /nome/);
  assert.throws(() => normalizeDesign({ culture: "Soja", name: "X", products: [{ group: "A", product: "p" }, { group: "a", product: "P" }] }), /duas vezes/);
  const grid = designGrid({ ...design, id: "x" });
  assert.deepEqual(grid[4], ["Inseticida", "PRODUTO X", 1.5, 2, 150, 0.5, 1], "totais logo depois do produto");
});
