// Sementes da base de talhões: bags, fechado × falta, cotações, sobras e leitura da planilha.
import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeBase } from "../api/_generated/plot-base.mjs";
import { analyzeQuotes, compareSuppliers, compareVarieties, closingMetrics, closingSummary, leftoverEstimate, normalizeOwnSeed, normalizePackaging, parseSeedWorkbook, plannedVarietyKeys, quoteCoverage, seedDistribution, varietyKey } from "../api/_generated/seed-plan.mjs";

const varieties = [
  { name: "SOJA A", nameBJ: "SOJA A BJ", culture: "SOJA", seedsPerMeter: 15 },
  { name: "ALGO B", nameBJ: "", culture: "ALGODÃO", seedsPerMeter: 7 },
];
const plot = (changes) => ({ nucleus: "NC-1", area: 100, system: "SOJA", soy: "", safrinha: "", seedsPerMeter: null, population: null, ownSeed: false, ...changes });

test("bags por variedade e núcleo: soja 0,45 m e 5 milhões; algodão 0,90 m, 200 mil e sem semente própria", () => {
  const rows = seedDistribution([
    plot({ soy: "SOJA A", area: 450 }),
    plot({ soy: "soja a bj", area: 150, seedsPerMeter: 12 }),
    plot({ soy: "SOJA A", nucleus: "NC-2", area: 300 }),
    plot({ system: "SOJA + ALGODÃO", safrinha: "ALGO B", area: 1344 }),
    plot({ system: "SOJA + ALGODÃO", safrinha: "ALGO B", area: 135, ownSeed: true }),
  ], varieties);
  const soy = rows.find((row) => row.culture === "SOJA" && row.nucleus === "NC-1");
  // 450 ha × 333.333 + 150 ha × 266.667 = 190 milhões de sementes → 38 bags.
  assert.equal(soy.variety, "SOJA A", "nome BJ vira o padrão do catálogo");
  assert.equal(soy.bags, 38);
  const cotton = rows.find((row) => row.culture === "ALGODÃO");
  assert.equal(cotton.area, 1479);
  assert.equal(cotton.ownSeedArea, 135);
  assert.equal(cotton.bagsToBuy, 522.67, "1.344 ha × 77.778 ÷ 200 mil");
});

test("fechado × falta por variedade, convertendo embalagem e marcando fechamento sem planejamento", () => {
  const distribution = seedDistribution([plot({ soy: "SOJA A", area: 450 }), plot({ soy: "SOJA A", nucleus: "NC-2", area: 150 })], varieties);
  const summary = closingSummary(distribution, [
    { nucleus: "NC-1", variety: "SOJA A", bags: 30, seedsPerBag: 5_000_000, bagPrice: 8000 },
    { nucleus: "NC-2", variety: "SOJA A BJ", bags: 25, seedsPerBag: 2_000_000, bagPrice: 3000 },
    { nucleus: "NC-1", variety: "OUTRA", bags: 10, seedsPerBag: 5_000_000, bagPrice: 7000 },
  ], varieties);
  const a = summary.find((row) => row.variety === "SOJA A");
  assert.deepEqual([a.plannedBags, a.closedBags, a.missingBags, a.status, a.closedValue], [40, 40, 0, "Fechada", 315000]);
  assert.deepEqual(a.nuclei.map((n) => [n.nucleus, n.plannedBags, n.closedBags]), [["NC-1", 30, 30], ["NC-2", 10, 10]]);
  assert.equal(summary.find((row) => row.variety === "OUTRA").status, "Sem planejamento");
  const partial = closingSummary(distribution, [{ nucleus: "NC-1", variety: "SOJA A", bags: 12, seedsPerBag: 5_000_000 }], varieties)[0];
  assert.deepEqual([partial.missingBags, partial.status], [28, "Parcial"]);
});

test("cotações: mais barato pelo custo do bag com frete; compensa mais pelo custo trazido a hoje", () => {
  const quote = (changes) => ({ id: changes.supplier, variety: "SOJA A", status: "", seedsPerMeter: null, seedsPerBag: 5_000_000, freight: "CIF", freightPerBag: null, dueDate: "", pickup: "", note: "", ...changes });
  const rows = analyzeQuotes([
    quote({ supplier: "F1", bagPrice: 7300, freight: "FOB", freightPerBag: 135, dueDate: "2027-01-01" }),
    quote({ supplier: "F2", bagPrice: 7500, dueDate: "2027-12-01" }),
    quote({ supplier: "F3", bagPrice: 7000, freight: "FOB", dueDate: "2027-01-01" }),
    quote({ supplier: "F4", bagPrice: 7100 }),
  ], varieties, 0.02, new Date("2026-12-01T00:00:00Z"));
  const by = Object.fromEntries(rows.map((row) => [row.supplier, row]));
  assert.equal(by.F1.totalBag, 7435);
  assert.equal(by.F1.costPerHa, 495.67, "7.435 ÷ (5 milhões ÷ 333.333)");
  assert.equal(by.F3.missing, "Falta cotar o frete");
  assert.equal(by.F4.cheapest, true, "sem vencimento ainda concorre ao mais barato");
  assert.equal(by.F4.best, false, "mas não ao que compensa mais");
  assert.equal(by.F2.best, true, "pagar 12 meses depois compensa a 2% a.m.");
});

test("comparativos: variedades pelo custo hoje/ha da cotação que compensa mais; fornecedores pela diferença", () => {
  const quote = (changes) => ({ id: `${changes.supplier}-${changes.variety}`, culture: "SOJA", status: "", seedsPerMeter: null, seedsPerBag: 5_000_000, currency: "BRL", freight: "CIF", freightPerBag: null, dueDate: "2027-01-01", pickup: "", note: "", ...changes });
  const rows = analyzeQuotes([
    quote({ supplier: "F1", variety: "SOJA A", bagPrice: 480 }),
    quote({ supplier: "F2", variety: "SOJA A", bagPrice: 450 }),
    quote({ supplier: "F1", variety: "SOJA B", bagPrice: 600, seedsPerMeter: 12 }),
  ], varieties, 0, new Date("2026-12-01T00:00:00Z"));
  assert.deepEqual(rows.map((row) => row.presentPerHa), [32, 30, 32], "bag ÷ hectares por bag (15 ha no A; 18,75 ha no B com 12 sem/m)");
  const byVariety = compareVarieties(rows, varieties);
  assert.deepEqual(byVariety.map((item) => [item.variety, item.rank, item.best.supplier, item.diffPerHa, item.diffPct]), [["SOJA A", 1, "F2", 0, 0], ["SOJA B", 2, "F1", 2, 6.7]]);
  assert.deepEqual([byVariety[0].minPerHa, byVariety[0].maxPerHa, byVariety[0].suppliers], [30, 32, 2]);
  const bySupplier = compareSuppliers(rows, byVariety, varieties);
  assert.deepEqual(bySupplier.suppliers.map((item) => [item.name, item.varieties, item.wins]), [["F2", 1, 1], ["F1", 2, 1]]);
  const keyA = byVariety[0].key;
  assert.deepEqual([bySupplier.cells[keyA].F2.isBest, bySupplier.cells[keyA].F1.abovePct], [true, 6.7]);
});

test("cotação em dólar: valor e frete convertidos pelo dólar informado antes de comparar", () => {
  const quote = (changes) => ({ id: changes.supplier, variety: "SOJA A", status: "", seedsPerMeter: null, seedsPerBag: 5_000_000, currency: "BRL", freight: "CIF", freightPerBag: null, dueDate: "2027-01-01", pickup: "", note: "", ...changes });
  const quotes = [quote({ supplier: "R", bagPrice: 7400 }), quote({ supplier: "D", currency: "USD", bagPrice: 1300, freight: "FOB", freightPerBag: 20 })];
  const withoutDollar = analyzeQuotes(quotes, varieties, 0.01, new Date("2026-12-01T00:00:00Z"));
  assert.deepEqual([withoutDollar[1].totalBag, withoutDollar[1].missing, withoutDollar[0].cheapest], [null, "Informe o dólar", true]);
  const rows = analyzeQuotes(quotes, varieties, 0.01, new Date("2026-12-01T00:00:00Z"), 5.5);
  assert.equal(rows[1].totalBag, 7260, "(1.300 + 20) × 5,50");
  assert.deepEqual([rows[0].cheapest, rows[1].cheapest], [false, true]);
});

test("sobra: hectares e bags a partir do peso e do PMS", () => {
  const estimate = leftoverEstimate({ variety: "SOJA A", kg: 650, thousandSeedWeight: 170, seedsPerMeter: 14.5 }, varieties);
  assert.equal(estimate.hectares, 11.87);
  assert.equal(estimate.bags, 0.76);
});

test("planilha: lê cotação, fechamento e sobra pelos cabeçalhos", () => {
  const parsed = parseSeedWorkbook([
    { name: "SEM SOJA - COTAÇÃO", rows: [[null, "SAFRA"], [], [null, "VARIEDADE", "FORNECEDOR", "STATUS", "SEM / M", "TIPO", "QTD BAG", "VALOR BAG", "LOGISTICA ", "FRETE", "FRETE / BAG", "1º VENC", "LOCAL RETIRADA"], [null, "SOJA A ", "F1", "FECHADO", 15, "5MM", 5000000, 8000, "", "FOB", 135, new Date("2026-05-25T00:00:00Z"), "NOVA MUTUM - MT"], [null, "SOJA A", "F2", "", 15, "5MM", null, null]] },
    { name: "SEM SOJA - COTAÇÃO (2)", rows: [] },
    { name: "SEM SOJA - FECHAMENTO", rows: [[], ["FORNECEDOR ", "PEDIDOS ", "UNIDADES ", "VARIEDADE FORNECEDOR", "VARIEDADE SAP ", "QTD. BAG", "ENTREGUE", "TIPO EMBALAGEM", "SEM BAG", "VALOR BAG", "VENCIMENTO", "DATA ENTREGA ", "FRETE"], ["F1", 4501, "NC-1", "SOJA A FORN", "SOJA A", 70, 70, "5MM", 5000000, 7874, "30/06/2026", "01 a 07/09", "CIF"]] },
    { name: "SEM SOJA -SOBRA SEMENTE", rows: [["CONTROLE"], [], ["NUCLEO", "VARIEDADE", "KG", "SEM/M", "SEM/HÁ", "HECTARES", "OBSERVAÇÃO"], ["NC-1", "SOJA A", 650, 14.5, 322222.22, 11.8655, ""], ["NC-2", "SOJA A", null, 12, 266666.67, 0, "FALTA CONFIRMAR"]] },
  ]);
  assert.equal(parsed.found.length, 3);
  assert.equal(parsed.seedQuotes.length, 1, "linha sem preço fica de fora");
  assert.deepEqual([parsed.seedQuotes[0].variety, parsed.seedQuotes[0].freight, parsed.seedQuotes[0].dueDate, parsed.seedQuotes[0].pickup], ["SOJA A", "FOB", "2026-05-25", "NOVA MUTUM - MT"]);
  assert.deepEqual([parsed.seedClosings[0].variety, parsed.seedClosings[0].order, parsed.seedClosings[0].dueDate, parsed.seedClosings[0].bags], ["SOJA A", "4501", "2026-06-30", 70]);
  assert.deepEqual(parsed.seedLeftovers.map((row) => [row.nucleus, row.kg, row.thousandSeedWeight, row.status]), [["NC-1", 650, 170, "Informada"], ["NC-2", null, 170, "A confirmar"]]);
});

test("espaçamento configurado muda bags e custo/ha; valor fora do intervalo volta ao padrão", () => {
  const rows = seedDistribution([plot({ soy: "SOJA A", area: 450 })], varieties, { SOJA: 0.5, ALGODÃO: 0.9 });
  // 15 sem/m ÷ 0,50 m = 300 mil/ha × 450 ha = 135 milhões → 27 bags.
  assert.equal(rows[0].bags, 27);
  assert.deepEqual(normalizeBase({ plots: [], seedSpacing: { SOJA: "0,5", ALGODÃO: 9 } }).seedSpacing, { SOJA: 0.5, ALGODÃO: 0.9, MILHO: 0.5 });
  assert.deepEqual(normalizeBase({ plots: [] }).seedSpacing, { SOJA: 0.45, ALGODÃO: 0.9, MILHO: 0.5 });
});

test("milho: população por hectare e sacos de 60 mil", () => {
  const rows = seedDistribution([
    plot({ system: "SOJA + MILHO", safrinha: "MILHO C", area: 120, population: 60000 }),
    plot({ system: "SOJA + MILHO", safrinha: "MILHO C", area: 30 }),
  ], [...varieties, { name: "MILHO C", nameBJ: "", culture: "MILHO", seedsPerMeter: 70000 }]);
  const corn = rows.find((row) => row.culture === "MILHO");
  // 120 ha × 60 mil + 30 ha × 70 mil (catálogo) = 9,3 milhões de sementes → 155 sacos.
  assert.equal(corn.bags, 155);
});

test("planilha do algodão: saco com tratamento, aba repetida entra uma vez e sobra pelo cabeçalho da safra", () => {
  const head = [null, "VARIEDADE", "FORNECEDOR", "STATUS", "SEM / M", "TIPO", "QTD EMB", "VALOR SC", "TS", "TRATAMENTO", "FRETE", "FRETE / SC", "VENC"];
  const row = [null, "ALGO B", "F9", "COTAÇÃO", 7, "200K", 200000, 610, "Tratada", "BASF + Dynasty", "FOB", 12, new Date("2026-11-30T00:00:00Z")];
  const parsed = parseSeedWorkbook([
    { name: "SEM ALG - COTAÇÃO", rows: [head, row] },
    { name: "SEM MILHO - COTAÇÃO", rows: [head, row] },
    { name: "SEM SOJA -SOBRA SEMENTE", rows: [["NÚCLEO", "SOJA 26 / 27", "KG", "SEM/M"], ["NC-1", "SOJA A", 650, 14.5], ["NC-1", "SOJA A", null, null]] },
  ]);
  assert.equal(parsed.seedQuotes.length, 1, "cotação repetida na aba do milho fica de fora");
  const quote = parsed.seedQuotes[0];
  assert.deepEqual([quote.culture, quote.bagPrice, quote.freightPerBag, quote.note, quote.dueDate], ["ALGODÃO", 610, 12, "Tratada · BASF + Dynasty", "2026-11-30"]);
  assert.deepEqual(parsed.seedLeftovers.map((r) => [r.variety, r.kg]), [["SOJA A", 650]], "linha sem kg nem observação é descartada");
});

test("a base guarda as listas de sementes e descarta linhas vazias", () => {
  const base = normalizeBase({
    plots: [{ nucleus: "NC-1", farm: "F", plot: "T-1", area: 10, soy: "SOJA A" }],
    seedQuotes: [{ variety: "SOJA A", supplier: "F1", bagPrice: "8.000,50", freight: "fob", currency: "US$" }, { variety: "", supplier: "" }],
    seedClosings: [{ variety: "SOJA A", nucleus: "NC-1", bags: 10, seedsPerBag: "5MM" }, { variety: "SOJA A", bags: 0 }],
    seedLeftovers: [{ nucleus: "NC-1", variety: "SOJA A", kg: 100 }],
  });
  assert.deepEqual([base.seedQuotes.length, base.seedQuotes[0].bagPrice, base.seedQuotes[0].freight, base.seedQuotes[0].currency], [1, 8000.5, "FOB", "USD"]);
  assert.equal(normalizeBase({ plots: [], seedQuotes: [{ variety: "A", supplier: "B" }] }).seedQuotes[0].currency, "BRL", "sem moeda = reais");
  assert.deepEqual([base.seedClosings.length, base.seedClosings[0].seedsPerBag], [1, 5_000_000]);
  assert.equal(base.seedLeftovers[0].thousandSeedWeight, 170);
  assert.deepEqual(normalizeBase({ plots: [] }).seedQuotes, [], "base antiga sem sementes continua válida");
});

test("variedade planejada: tem área na base, aceitando o nome BJ", () => {
  const keys = plannedVarietyKeys(seedDistribution([plot({ soy: "SOJA A", area: 10 })], varieties), varieties);
  assert.equal(keys.has(varietyKey(varieties, "SOJA", "soja a bj")), true);
  assert.equal(keys.has(varietyKey(varieties, "SOJA", "OUTRA")), false);
});

test("colunas opcionais da cotação: sem/ha, ha/sc, área planejada, fechada, faltante e valor", () => {
  const distribution = seedDistribution([plot({ soy: "SOJA A", area: 450 }), plot({ soy: "SOJA A", nucleus: "NC-2", area: 150 })], varieties);
  const summary = closingSummary(distribution, [{ nucleus: "NC-1", variety: "SOJA A", bags: 10, seedsPerBag: 5_000_000 }], varieties);
  const [quote] = analyzeQuotes([{ id: "q", culture: "SOJA", variety: "SOJA A", supplier: "F", status: "", seedsPerMeter: null, seedsPerBag: 2_000_000, currency: "BRL", bagPrice: 3000, freight: "CIF", freightPerBag: null, dueDate: "", pickup: "", note: "" }], varieties, 0.01, new Date("2026-12-01T00:00:00Z"));
  const info = quoteCoverage(quote, distribution, summary, varieties);
  // 600 ha × 333.333 = 200 milhões = 40 bags de 5 milhões; 10 fechados → 150 ha fechados, 450 ha e 30 bags faltando.
  assert.deepEqual([info.seedsPerHa, info.haPerBag, info.plannedArea, info.closedArea, info.missingArea], [333333.33, 6, 600, 150, 450]);
  assert.equal(info.missingBags, 75, "30 bags de 5 milhões = 75 embalagens de 2 milhões");
  assert.equal(info.totalValue, 225000);
});

test("premissa de embalagem: aceita 5MM/200K, muda os bags e converte o fechado", () => {
  assert.deepEqual(normalizePackaging({ SOJA: "2,5MM", ALGODÃO: "250K", MILHO: 5 }), { SOJA: 2_500_000, ALGODÃO: 250_000, MILHO: 60_000 });
  assert.deepEqual(normalizeBase({ plots: [] }).seedPackaging, { SOJA: 5_000_000, ALGODÃO: 200_000, MILHO: 60_000 });
  const packaging = { SOJA: 2_500_000, ALGODÃO: 200_000, MILHO: 60_000 };
  const distribution = seedDistribution([plot({ soy: "SOJA A", area: 450 }), plot({ soy: "SOJA A", nucleus: "NC-2", area: 150 })], varieties, undefined, packaging);
  const [row] = closingSummary(distribution, [{ nucleus: "NC-1", variety: "SOJA A", bags: 10, seedsPerBag: 5_000_000 }], varieties, packaging);
  // 200 milhões ÷ 2,5 milhões = 80 bags planejados; 10 bags de 5 milhões = 20 bags de 2,5 milhões fechados.
  assert.deepEqual([row.plannedBags, row.closedBags, row.missingBags], [80, 20, 60]);
});

test("fechamento: sem/ha, área de plantio, ha/embalagem, custo/ha e andamento da entrega", () => {
  const closing = { culture: "SOJA", variety: "SOJA A", bags: 70, delivered: 35, seedsPerBag: 5_000_000, bagPrice: 7874, seedsPerMeter: null };
  const metric = closingMetrics(closing, varieties);
  // catálogo 15 sem/m ÷ 0,45 m = 333.333/ha; 5 milhões ÷ 333.333 = 15 ha por bag.
  assert.deepEqual([metric.rate, metric.seedsPerHa, metric.haPerBag, metric.area, metric.costPerHa, metric.totalValue, metric.deliveredShare], [15, 333333.33, 15, 1050, 524.93, 551180, 0.5]);
  const parsed = parseSeedWorkbook([{ name: "SEM SOJA - FECHAMENTO", rows: [["FORNECEDOR", "PEDIDOS", "FAZENDA", "UNIDADES", "VARIEDADE", "QTD. EMBALAGEM", "VALOR EMBALAGEM", "VENDEDOR", "CONTATO", "SEM / M"], ["F1", 1, "FAZ A", "NC-1", "SOJA A", 10, 7000, "JOÃO", "(65) 99999-0000", 14]] }]);
  assert.deepEqual([parsed.seedClosings[0].farm, parsed.seedClosings[0].bags, parsed.seedClosings[0].bagPrice, parsed.seedClosings[0].sellerPhone, parsed.seedClosings[0].seedsPerMeter], ["FAZ A", 10, 7000, "(65) 99999-0000", 14]);
});

test("premissa Sem. BE: só as culturas marcadas descontam a semente própria", () => {
  assert.deepEqual(normalizeOwnSeed(undefined), { SOJA: false, ALGODÃO: true, MILHO: false });
  const plots = [plot({ soy: "SOJA A", area: 100, ownSeed: true })];
  assert.equal(seedDistribution(plots, varieties)[0].ownSeedArea, 0, "soja não desconta por padrão");
  const flagged = seedDistribution(plots, varieties, undefined, undefined, { SOJA: true, ALGODÃO: true, MILHO: false })[0];
  assert.deepEqual([flagged.ownSeedArea, flagged.bagsToBuy], [100, 0]);
});

test("juros da cotação: parte do custo do bag que é juro pelo prazo até o vencimento", () => {
  const base = { culture: "SOJA", variety: "SOJA A", status: "", seedsPerMeter: 12, seedsPerBag: 5_000_000, currency: "BRL", freight: "CIF", freightPerBag: null, pickup: "", note: "" };
  const reference = new Date("2026-12-01T00:00:00Z");
  const [prazo, semVenc, vencido] = analyzeQuotes([
    { ...base, id: "a", supplier: "A", bagPrice: 1000, dueDate: "2027-12-01" },
    { ...base, id: "b", supplier: "B", bagPrice: 1000, dueDate: "" },
    { ...base, id: "c", supplier: "C", bagPrice: 1000, dueDate: "2026-06-01" },
  ], [], 0.01, reference);
  assert.ok(Math.abs(prazo.months - 12) < 0.05);
  assert.ok(Math.abs(prazo.interestPct - 12.68) < 0.05);
  assert.equal(prazo.interestBag, Math.round((prazo.totalBag - prazo.presentBag) * 100) / 100);
  assert.equal(semVenc.interestBag, null);
  assert.equal(semVenc.interestPct, null);
  assert.equal(vencido.interestBag, 0);
  assert.equal(vencido.months, 0);
});
