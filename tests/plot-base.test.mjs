// Base de talhões e variedades: validação e resumos.
import assert from "node:assert/strict";
import { test } from "node:test";
import { findVariety, normalizeBase, plotExportRows, summarize } from "../api/_generated/plot-base.mjs";

const plot = (changes = {}) => ({ nucleus: "NC-A", farm: "FAZENDA A", plot: "T-01", area: 100, system: "SOJA + ALGODÃO", soy: "VARIEDADE 1", soyTech: "I2X", ...changes });

test("talhões vindos da planilha ou da tela são normalizados", () => {
  const base = normalizeBase({
    plots: [plot({ sts: "SIM", ownSeed: "NÃO", varietyBJ: 0, plantingDate: new Date("2026-10-05T00:00:00Z"), harvestDate: "15/01/2027", seedsPerMeter: "14,5", population: "" }), plot({ plot: "" })],
    varieties: [{ name: "VARIEDADE 1", culture: "soja", tech: "I2X", seedsPerMeter: 14.5, sts: "NÃO", cycle: "98" }],
  });
  assert.equal(base.season, "2026/2027");
  assert.equal(base.plots.length, 1, "linha sem talhão é descartada");
  const [p] = base.plots;
  assert.deepEqual([p.sts, p.ownSeed, p.varietyBJ, p.plantingDate, p.harvestDate, p.seedsPerMeter, p.population], [true, false, "", "2026-10-05", "2027-01-15", 14.5, null]);
  assert.deepEqual(base.varieties[0], { name: "VARIEDADE 1", nameBJ: "", culture: "SOJA", tech: "I2X", seedsPerMeter: 14.5, sts: false, cycle: 98 });
});

test("talhão repetido, sem núcleo ou sem área é recusado", () => {
  assert.throws(() => normalizeBase({ plots: [plot(), plot({ plot: "t-01" })] }), /repetido: T-01/);
  assert.throws(() => normalizeBase({ plots: [plot({ area: 0 })] }), /núcleo e área/);
  assert.throws(() => normalizeBase({ plots: [plot()], varieties: [{ name: "X", culture: "SOJA" }, { name: "x", culture: "SOJA" }] }), /Variedade repetida/);
});

test("resumo por variedade, catálogo e exportação com nomes da planilha", () => {
  const base = normalizeBase({ plots: [plot(), plot({ plot: "T-02", area: 50, nucleus: "NC-B" }), plot({ plot: "T-03", area: 30, soy: "VARIEDADE 2" })], varieties: [{ name: "VARIEDADE 2", nameBJ: "VAR 2 BJ", culture: "SOJA" }] });
  assert.deepEqual(summarize(base.plots, (p) => p.soy).map((r) => [r.label, r.area, r.plots, r.nuclei]), [["VARIEDADE 1", 150, 2, ["NC-A", "NC-B"]], ["VARIEDADE 2", 30, 1, ["NC-A"]]]);
  assert.equal(findVariety(base.varieties, "var 2 bj")?.name, "VARIEDADE 2", "acha pelo nome BJ, sem diferença de caixa");
  const [row] = plotExportRows(base);
  assert.equal(row["SOJA 2026/2027"], "VARIEDADE 1");
  assert.equal(row.TL, "T-01");
  assert.equal(row["SEM. BE"], "NÃO");
});

test("abrangência dos manejos vem da base de talhões", async () => {
  const { resolveCoverage, normalizeCoverage } = await import("../api/_generated/manejo-coverage.mjs");
  const base = normalizeBase({
    plots: [
      plot({ plot: "T-01", area: 100, soyManejo: "Padrão", safrinha: "VAR ALG 1", safrinhaTech: "STP" }),
      plot({ plot: "T-02", area: 50, soyManejo: "Aphelenchoides + Regenerativo", soy: "VARIEDADE 2", safrinha: "VAR ALG 2", safrinhaTech: "B3RF" }),
      plot({ plot: "T-03", area: 30, system: "SOJA + MILHO", soyManejo: "Regenerativo", safrinha: "MILHO 1", safrinhaTech: "PWU" }),
    ],
    varieties: [{ name: "VARIEDADE 2", nameBJ: "VAR 2 BJ", culture: "SOJA" }],
  });
  const codes = (coverage, plots = []) => resolveCoverage({ plots, coverage }, base).plots.map((p) => `${p.plot}:${p.area}`);
  assert.deepEqual(codes({ mode: "manejoSoja", values: ["Regenerativo"] }), ["T-02:50", "T-03:30"], "talhão com dois manejos entra nos dois");
  assert.deepEqual(codes({ mode: "tecnologia", crop: "safrinha", values: ["stp", "B3RF"] }), ["T-01:100", "T-02:50"]);
  assert.deepEqual(codes({ mode: "variedade", crop: "soja", values: ["VAR 2 BJ"] }), ["T-02:50"], "acha pelo nome BJ do catálogo");
  assert.deepEqual(codes({ mode: "cultura", crop: "safrinha", values: ["MILHO"] }), ["T-03:30"]);
  const list = resolveCoverage({ plots: [{ plot: "t-01", area: 999 }, { plot: "X-9", area: 5, nucleus: "NC-Z" }], coverage: { mode: "lista" } }, base);
  assert.deepEqual(list.plots.map((p) => `${p.plot}:${p.area}`), ["T-01:100", "X-9:5"], "área da base; fora da base mantém o gravado");
  assert.deepEqual(list.missing, ["X-9"]);
  assert.deepEqual(resolveCoverage({ plots: [{ plot: "A", area: 1 }], coverage: { mode: "cultura" } }, null).plots.length, 1, "sem base usa os talhões gravados");
  assert.deepEqual(normalizeCoverage({ mode: "invalida", crop: "x", values: [" a ", "a", ""] }), { mode: "lista", crop: "soja", values: ["a"] });
});

test("divisões de talhão: B é a 2ª e C a 3ª divisão do talhão original", async () => {
  const { divisionRoot, groupDivisions, commonValue, plotColumns } = await import("../api/_generated/plot-base.mjs");
  assert.deepEqual(["AV-18B", "BE-13C", "SB-16", "PI-35b"].map(divisionRoot), ["AV-18", "BE-13", "SB-16", "PI-35"]);
  const base = normalizeBase({ plots: [plot({ plot: "BE-13C", area: 132, soy: "B" }), plot({ plot: "BE-13", area: 153, soy: "A" }), plot({ plot: "BE-13B", area: 39, soy: "A" }), plot({ plot: "SB-16" })] });
  const groups = groupDivisions(base.plots);
  assert.deepEqual(groups.map((g) => [g.root, g.plots.map((p) => p.plot)]), [["BE-13", ["BE-13", "BE-13B", "BE-13C"]], ["SB-16", ["SB-16"]]]);
  assert.equal(commonValue(groups[0].plots, "safrinhaTech"), "", "safrinha igual em todas as divisões");
  assert.equal(commonValue(groups[0].plots, "soy"), undefined, "soja diferente entre as divisões");
  assert.ok(!plotColumns.some((c) => c.key === "nucleusBJ"), "coluna Núcleo BJ retirada");
});

test("lista de talhões segue as divisões da base", async () => {
  const { resolveCoverage } = await import("../api/_generated/manejo-coverage.mjs");
  const base = normalizeBase({ plots: [plot({ plot: "AV-18", area: 86 }), plot({ plot: "AV-18B", area: 168 }), plot({ plot: "AV-19", area: 10 })] });
  const codes = (plots, claimed) => resolveCoverage({ plots, coverage: { mode: "lista" } }, base, claimed).plots.map((p) => `${p.plot}:${p.area}`);
  assert.deepEqual(codes([{ plot: "AV-18" }]), ["AV-18:86", "AV-18B:168"], "talhão dividido depois: a divisão entra");
  assert.deepEqual(codes([{ plot: "AV-18" }], new Set(["AV-18B"])), ["AV-18:86"], "divisão listada em outro manejo fica lá");
  assert.deepEqual(codes([{ plot: "AV-18B" }]), ["AV-18B:168"], "divisão listada sozinha não puxa o original");
});

test("cobertura: talhões e variedades sem manejo em cada família", async () => {
  const { coverageGaps } = await import("../api/_generated/manejo-coverage.mjs");
  const base = normalizeBase({ plots: [plot({ plot: "T-01", area: 100, soy: "VAR 1" }), plot({ plot: "T-02", area: 50, soy: "VAR 2", soyTech: "IPRO" }), plot({ plot: "T-03", area: 30, soy: "VAR 2", soyTech: "IPRO" })] });
  const designs = [
    { culture: "Soja", family: "Fungicida", plots: [{ plot: "T-01" }] },
    { culture: "Soja", family: "Manejo", plots: [{ plot: "T-01" }, { plot: "T-02" }, { plot: "T-03" }] },
  ];
  const gaps = Object.fromEntries(coverageGaps(designs, base, "Soja").map((gap) => [gap.family, gap]));
  assert.deepEqual(gaps.Fungicida.byVariety, [{ variety: "VAR 2", tech: "IPRO", plots: ["T-02", "T-03"], area: 80 }]);
  assert.deepEqual([gaps.Fungicida.covered.plots, gaps.Fungicida.total.plots], [1, 3]);
  assert.equal(gaps.Manejo.missing.length, 0);
});
