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
