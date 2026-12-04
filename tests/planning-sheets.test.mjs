// Planilhas de planejamento (preparo, corretivos, adubação, aéreos): validação,
// ligação com a base de talhões, totais, nutrientes, agrupamento por ativo e log.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildBalance,
  systemCultures,
  normalizeControl,
  purchaseLines,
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

test("pedidos SAP: só fertilizantes e corretivos da safra, sem eliminados, números pt-BR e tonelada em kg", () => {
  const row = (changes) => ({ "Safra": "2026/2027", "Eliminado?": "", "Doc.compra": "1", "Item": "10", "Centro": "c01", "Descrição Material": "PRODUTO X", "UMP": "KG", "Qtd.pedido": "700.000", "Qtde. Forn": "1.500,5", "Saldo Forn": "698.499,5", "   Grp.merc.": "   FERTILIZANTES", ...changes });
  const lines = purchaseLines([
    row(),
    row({ "   Grp.merc.": "DEFENSIVOS" }),
    row({ "Safra": "2025/2026" }),
    row({ "Eliminado?": "L" }),
    row({ "UMP": "TO", "Qtd.pedido": "12", "Qtde. Forn": "0", "Saldo Forn": "12", "   Grp.merc.": "CORRETIVOS" }),
  ], "2026/2027");
  assert.equal(lines.length, 2);
  assert.deepEqual([lines[0].center, lines[0].quantity, lines[0].delivered, lines[0].balance], ["C01", 700000, 1500.5, 698499.5]);
  assert.equal(lines[1].quantity, 12000, "tonelada vira kg");
});

test("balanço por núcleo × material: planejado, passagem, movimentações, pedidos e de-para", () => {
  const corretivos = normalizePlanningDoc("corretivos", { items: [{ id: "cal", label: "Calcário", material: "CALCÁRIO X" }], values: { "T-01": { cal: 2000 }, "U-01": { cal: 1000 } } });
  const adubacao = normalizePlanningDoc("adubacao", { items: [{ id: "k1", label: "K", material: "PRODUTO K", group: "Safra" }, { id: "k2", label: "K", material: "PRODUTO K", group: "Safrinha" }], values: { "T-01": { k1: 100, k2: 50 } } });
  const control = normalizeControl({
    materials: { "Produto K Granel": "PRODUTO K" },
    centers: { C02: "NC-B" },
    stock: [{ nucleus: "nc-a", material: "CALCARIO X", cycle: "SOJA", quantity: 50000 }, { nucleus: "NC-A", material: "", quantity: 5 }],
    movements: [{ date: "04.09.2026", material: "Calcário X", from: "NC-A", to: "NC-B", quantity: 20000 }],
  });
  assert.equal(control.stock.length, 1, "linha sem material sai");
  assert.equal(control.movements[0].date, "2026-09-04");
  const purchases = [
    { doc: "1", item: "10", date: "", center: "C01", supplier: "", material: "CALCARIO X", quantity: 100000, delivered: 40000, balance: 60000, unit: "KG", status: "" },
    { doc: "2", item: "10", date: "", center: "C02", supplier: "", material: "CALCARIO X", quantity: 30000, delivered: 0, balance: 30000, unit: "KG", status: "" },
    { doc: "3", item: "10", date: "", center: "C01", supplier: "", material: "PRODUTO K GRANEL", quantity: 10000, delivered: 0, balance: 10000, unit: "KG", status: "" },
    { doc: "4", item: "10", date: "", center: "C09", supplier: "", material: "CALCARIO X", quantity: 5000, delivered: 0, balance: 5000, unit: "KG", status: "" },
    { doc: "5", item: "10", date: "", center: "C01", supplier: "", material: "OUTRO ADUBO", quantity: 7000, delivered: 0, balance: 7000, unit: "KG", status: "" },
  ];
  const result = buildBalance({ corretivos, adubacao, plots, control, purchases, centers: { C01: "NC-A" } });
  const find = (nucleus, material) => result.rows.find((row) => row.nucleus === nucleus && row.material === material);
  const calA = find("NC-A", "CALCÁRIO X");
  assert.deepEqual([calA.planned, calA.stock, calA.moveOut, calA.ordered, calA.delivered, calA.toDeliver, calA.available, calA.gap, calA.demand, calA.coverage], [200000, 50000, 20000, 100000, 40000, 60000, 130000, 70000, 70000, 65]);
  const calB = find("NC-B", "CALCÁRIO X");
  assert.deepEqual([calB.planned, calB.moveIn, calB.ordered, calB.gap, calB.demand], [200000, 20000, 30000, 150000, 150000]);
  const k = find("NC-A", "PRODUTO K");
  assert.deepEqual([k.kind, k.planned, k.plannedSafra, k.plannedSafrinha, k.ordered, k.gap], ["Adubação", 15000, 10000, 5000, 10000, 5000], "de-para junta o nome do SAP ao material planejado");
  assert.equal(find("NC-A", "OUTRO ADUBO").kind, "Sem planejamento");
  assert.deepEqual(result.unlinkedCenters, [{ center: "C09", quantity: 5000 }]);
  assert.deepEqual(result.unplannedMaterials.map((item) => item.material), ["OUTRO ADUBO"]);
  assert.deepEqual(result.plannedMaterials, ["CALCÁRIO X", "PRODUTO K"]);
  // Data de corte: pedido antigo já virou passagem; pedido excluído sai do balanço.
  const dated = purchases.map((line, index) => ({ ...line, date: index === 0 ? "2025-11-06" : "2026-05-25" }));
  const cut = buildBalance({ corretivos, adubacao, plots, control: normalizeControl({ ...control, purchasesFrom: "01/01/2026", excluded: ["2/10"] }), purchases: dated, centers: { C01: "NC-A" } });
  assert.deepEqual(cut.skipped, { beforeCutoff: 1, excluded: 1 });
  assert.equal(cut.rows.find((row) => row.nucleus === "NC-A" && row.material === "CALCÁRIO X").ordered, 0);
  assert.equal(cut.rows.find((row) => row.nucleus === "NC-B" && row.material === "CALCÁRIO X").ordered, 0);
  // Filtro de ciclo: planejado, passagem e movimentações do ciclo; pedidos entram inteiros.
  const safrinha = buildBalance({ corretivos, adubacao, plots, control, purchases, centers: { C01: "NC-A" }, cycle: "Safrinha" });
  const kSafrinha = safrinha.rows.find((row) => row.nucleus === "NC-A" && row.material === "PRODUTO K");
  assert.deepEqual([kSafrinha.planned, kSafrinha.ordered], [5000, 10000]);
  const calSafrinha = safrinha.rows.find((row) => row.nucleus === "NC-A" && row.material === "CALCÁRIO X");
  assert.deepEqual([calSafrinha.planned, calSafrinha.stock, calSafrinha.ordered], [0, 0, 100000], "corretivo conta como safra; passagem é da safra");
  // Filtro de cultura: só talhões com a cultura no ciclo do item (T-01 é algodão na safrinha).
  const algodao = buildBalance({ corretivos, adubacao, plots, control, purchases, centers: { C01: "NC-A" }, culture: "ALGODÃO" });
  assert.equal(algodao.rows.find((row) => row.nucleus === "NC-A" && row.material === "PRODUTO K").planned, 5000);
  assert.equal(algodao.rows.find((row) => row.nucleus === "NC-B" && row.material === "CALCÁRIO X").planned, 0);
  assert.deepEqual(systemCultures(plots), ["ALGODÃO", "MILHO", "SOJA"]);
  const after = normalizeControl({ ...control, stock: [{ ...control.stock[0], quantity: 60000 }], materials: {} });
  assert.deepEqual(diffPlanningDoc(control, after), ["Passagem alterada: NC-A · CALCARIO X (Safra) 50000 kg → NC-A · CALCARIO X (Safra) 60000 kg", "De-para removido: PRODUTO K GRANEL"]);
});

test("simulação de adubação: composto, manejos com déficit coberto e documento", async () => {
  const { normalizePlotPlan, compareComposts, comparePrograms, diffPlanningDoc } = await import("../api/_generated/planning-sheets.mjs");
  const simulation = {
    dollar: 5,
    products: [
      { name: "UREIA", currency: "USD", price: 600, guarantee: { N: 45 } },
      { name: "SSP", currency: "BRL", price: 2000, guarantee: { P: 20 } },
      { name: "KCL", currency: "USD", price: 500, freight: 100, guarantee: { K: 60 } },
    ],
    composts: [{ name: "C1", operational: 50, biological: 0, dose: 5000, items: [
      { material: "ESTERCO", price: 0, share: 60, guarantee: { N: 1, P: 1.5, K: 0.003 } },
      { material: "CAMA", price: 300, share: 40, guarantee: { N: 1.4, P: 2, K: 2.2 } },
    ] }],
    programs: [
      { id: "ref", name: "Mineral", lines: { safra: [{ product: "KCL", dose: 100 }], safrinha: [{ product: "UREIA", dose: 200 }, { product: "SSP", dose: 300 }] } },
      { id: "org", name: "Composto", lines: { safra: [{ product: "COMPOSTO: C1", dose: 5000 }], safrinha: [{ product: "UREIA", dose: 100 }] } },
    ],
    reference: "ref",
    sources: { N: "UREIA", P: "SSP", K: "KCL" },
  };
  const plan = normalizePlotPlan("adubacao", { items: [], values: {}, simulation });
  const sim = plan.simulation;
  assert.equal(sim.products[0].guarantee.N, 0.45);
  const [c] = compareComposts(sim);
  // t = 0,4×300 + 50 = 170; 5 t/ha → 850; N = 5000×(0,6×1% + 0,4×1,4%) = 58
  assert.equal(c.costTon, 170);
  assert.equal(c.costHa, 850);
  assert.equal(c.perHa.N, 58);
  // valor mineral: N 58/0,45 t × 3000 + P 85/0,2 × 2000 + K 53/0,6 × 2600 (K 0,003 é fração; 1 ou mais seria %)
  assert.ok(Math.abs(c.mineralHa - (58 / 0.45 / 1000 * 3000 + 85 / 0.2 / 1000 * 2000 + 53 / 0.6 / 1000 * 2600)) < 0.02);
  const rows = comparePrograms(sim, "safrinha");
  const org = rows.find((row) => row.program.id === "org");
  // safrinha: composto entrega N 45 contra 90 da referência e nenhum P (60) → falta coberta por ureia e SSP
  assert.deepEqual(org.deficit, { N: 45, P: 60 });
  assert.equal(org.deficitCost, 300 + 600);
  assert.equal(org.adjustedCost, 300 + 900);
  // empate no custo ajustado (1.200): cobrir a falta custa o mesmo que o manejo mineral
  assert.equal(rows.find((row) => row.isReference).adjustedCost, 1200);
  assert.equal(normalizePlotPlan("corretivos", { simulation }).simulation, undefined);
  const changed = { ...plan, simulation: { ...sim, dollar: 6 } };
  assert.ok(diffPlanningDoc(plan, changed).some((line) => line.includes("dólar")));
});
