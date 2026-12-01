// Planilhas de planejamento (preparo, corretivos, adubação, aéreos): validação,
// ligação com a base de talhões, totais, nutrientes, agrupamento por ativo e log.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  diffPlanningDoc,
  findAerial,
  groupByActive,
  itemTotal,
  normalizeCatalog,
  normalizePlanningDoc,
  normalizePlotPlan,
  nutrientsPerHa,
  planExportRows,
  planRows,
  summarizePlan,
} from "../api/_generated/planning-sheets.mjs";

const plots = [
  { plot: "T-01", nucleus: "NC-A", farm: "FAZENDA A", area: 100, system: "SOJA + ALGODÃO" },
  { plot: "T-02", nucleus: "NC-A", farm: "FAZENDA A", area: 50, system: "SOJA + MILHO" },
  { plot: "T-02B", nucleus: "NC-A", farm: "FAZENDA A", area: 20, system: "SOJA + MILHO" },
  { plot: "U-01", nucleus: "NC-B", farm: "FAZENDA B", area: 200, system: "SOJA" },
];

test("grade normaliza itens, valores e descarta zeros, itens desconhecidos e repetições", () => {
  const plan = normalizePlotPlan("preparo", {
    items: [{ label: "Grade" }, { label: "Grade" }, { id: "cal", label: " Calcário " }, { label: "" }],
    values: { "t-01": { grade: "80", cal: 100, outro: 5 }, "T-02": { grade: 0, cal: "" }, "": { grade: 1 } },
  });
  assert.deepEqual(plan.items.map((item) => item.id), ["grade", "grade-2", "cal"]);
  assert.equal(plan.items[2].label, "Calcário");
  assert.deepEqual(plan.values, { "T-01": { grade: 80, cal: 100 } }, "código do talhão em maiúsculas; zeros e vazios saem");
  assert.equal(plan.season, "2026/2027");
  assert.throws(() => normalizePlotPlan("preparo", { items: [{ id: "a", label: "A" }, { id: "a", label: "B" }] }), /Item repetido/);
});

test("adubação: ciclo válido, material padrão e garantias em fração ou %", () => {
  const plan = normalizePlotPlan("adubacao", {
    items: [{ id: "kcl", label: "KCL", group: "safrinha" }, { id: "map", label: "MAP", material: "MAP 11-52", group: "outro" }],
    nutrients: { KCL: { K: 0.6 }, "MAP 11-52": { N: 11, P: 52 } },
  });
  assert.deepEqual(plan.items.map((item) => [item.material, item.group]), [["KCL", "Safrinha"], ["MAP 11-52", "Safra"]]);
  assert.deepEqual(plan.nutrients["MAP 11-52"], { N: 0.11, P: 0.52 });
  const n = nutrientsPerHa(plan, { kcl: 100, map: 200 });
  assert.deepEqual([n.N, n.P, n.K], [22, 104, 60]);
  assert.equal(nutrientsPerHa(plan, { kcl: 100, map: 200 }, "Safrinha").K, 60, "filtra pelo ciclo");
  assert.equal(nutrientsPerHa(plan, { kcl: 100, map: 200 }, "Safrinha").N, 0);
});

test("linhas seguem a base de talhões: divisão nova vazia e talhão fora da base sinalizado", () => {
  const plan = normalizePlanningDoc("corretivos", { items: [{ id: "calcario", label: "Calcário" }], values: { "T-01": { calcario: 2000 }, "T-02": { calcario: 1000 }, "X-99": { calcario: 500 } } });
  const rows = planRows(plan, plots);
  assert.deepEqual(rows.map((row) => [row.plot, row.inBase, row.values.calcario ?? null]), [["T-01", true, 2000], ["T-02", true, 1000], ["T-02B", true, null], ["U-01", true, null], ["X-99", false, 500]]);
  const total = itemTotal(plan, rows.filter((row) => row.inBase), "calcario");
  assert.deepEqual(total, { plots: 2, area: 150, amount: 250000 }, "volume = dose × área");
  const [farmA, farmB] = summarizePlan(plan, rows, "farm");
  assert.deepEqual([farmA.label, farmA.area, farmA.totals.calcario.amount, farmB.totals.calcario.amount], ["FAZENDA A", 170, 250000, 0]);
  const exported = planExportRows(plan, rows);
  assert.equal(exported[0]["Calcário (kg/ha)"], 2000);
  assert.equal(exported[0]["Calcário · volume (kg)"], 200000);
  assert.equal(exported.at(-1).OBS, "Talhão fora da base de talhões");
});

test("preparo soma hectares lançados, não a área do talhão", () => {
  const plan = normalizePlanningDoc("preparo", { items: [{ id: "grade", label: "Grade" }], values: { "T-01": { grade: 30 }, "U-01": { grade: 200 } } });
  assert.deepEqual(itemTotal(plan, planRows(plan, plots), "grade"), { plots: 2, area: 230, amount: 230 });
});

test("catálogo aéreo: calda em texto, culturas SIM/NÃO e produto repetido recusado", () => {
  const catalog = normalizeCatalog({ products: [
    { name: "PRODUTO B", active: "Ativo Y + Ativo X", className: "fungicida", cultures: { SOJA: "SIM", MILHO: "NÃO" }, calda: "40 a 20 " },
    { name: "PRODUTO A", active: "ativo x + ativo y", className: "FUNGICIDA", cultures: { ALGODÃO: "SIM" }, calda: 30 },
    { name: "PRODUTO C", active: "", cultures: {} },
    { name: "" },
  ] });
  assert.deepEqual(catalog.products.map((p) => p.name), ["PRODUTO A", "PRODUTO B", "PRODUTO C"]);
  const b = catalog.products[1];
  assert.deepEqual([b.className, b.cultures.SOJA, b.cultures.MILHO, b.cultures.ARROZ, b.caldaMin, b.caldaMax], ["FUNGICIDA", true, false, null, 20, 40]);
  const groups = groupByActive(catalog.products);
  assert.equal(groups.length, 2, "mesmo ativo em ordem e grafia diferentes agrupa");
  assert.deepEqual(groups[0].products.map((p) => p.name), ["PRODUTO A", "PRODUTO B"]);
  assert.deepEqual([groups[0].allowed.SOJA, groups[0].allowed.ALGODÃO, groups[0].allowed.MILHO, groups[0].caldaMin, groups[0].caldaMax], [true, true, false, 20, 40]);
  assert.equal(groups[1].active, "", "sem ativo fica por último");
  assert.equal(findAerial(catalog.products, "produto b")?.name, "PRODUTO B");
  assert.throws(() => normalizeCatalog({ products: [{ name: "X" }, { name: "x" }] }), /Produto repetido/);
});

test("log descreve itens, valores e produtos alterados", () => {
  const before = normalizePlanningDoc("corretivos", { items: [{ id: "calcario", label: "Calcário" }, { id: "gesso", label: "Gesso" }], values: { "T-01": { calcario: 2000 } } });
  const after = normalizePlanningDoc("corretivos", { items: [{ id: "calcario", label: "Calcário dolomítico", material: "Calcário dolomítico" }], values: { "T-01": { calcario: 1500 }, "T-02": { calcario: 1000 } } });
  assert.deepEqual(diffPlanningDoc(before, after), [
    "Item alterado: Calcário → Calcário dolomítico · material Calcário dolomítico",
    "Item excluído: Gesso",
    "T-01: Calcário dolomítico 2000 → 1500 kg/ha",
    "T-02: Calcário dolomítico — → 1000 kg/ha",
  ]);
  assert.match(diffPlanningDoc(null, after)[0], /Planilha criada com 1 item/);
  const a = normalizeCatalog({ products: [{ name: "P1", cultures: { SOJA: "SIM" }, calda: "20 a 40" }, { name: "P2" }] });
  const b = normalizeCatalog({ products: [{ name: "P1", cultures: { SOJA: "NÃO" }, calda: "30 a 40" }, { name: "P3" }] });
  assert.deepEqual(diffPlanningDoc(a, b), ["P1: soja não liberado; calda 20 a 40 → 30 a 40 L/ha", "Produto incluído: P3", "Produto excluído: P2"]);
});
