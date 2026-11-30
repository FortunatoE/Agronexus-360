// Posicionamento de herbicida: escolha da opção por contexto, ajustes manuais e volumes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseStage, normalizePositioning, planPositioning, positioningExport, positioningVolumes, previousCrop } from "../api/_generated/herbicide-positioning.mjs";
import { normalizeBase } from "../api/_generated/plot-base.mjs";

const base = normalizeBase({
  plots: [
    { nucleus: "NC-A", farm: "F", plot: "T-01", area: 100, system: "SOJA + ALGODÃO", prevSystem: "SOJA + ALGODÃO", prevTech: "STP", soy: "VAR 1", soyTech: "I2X" },
    { nucleus: "NC-A", farm: "F", plot: "T-02", area: 50, system: "SOJA + MILHO", prevSystem: "SOJA + MILHO", prevTech: "PWU", soy: "VAR 2", soyTech: "IPRO" },
    { nucleus: "NC-B", farm: "G", plot: "T-03", area: 30, system: "SOJA + ALGODÃO", prevSystem: "", soy: "VAR 1", soyTech: "I2X" },
    { nucleus: "NC-B", farm: "G", plot: "T-04", area: 10, system: "CAPIM", soy: "" },
  ],
});
const positioning = normalizePositioning({
  stages: [
    { key: "toco", label: "Toco", options: [{ id: "alg", name: "Mirant", when: { prevCrop: ["ALGODÃO"] }, products: [{ product: "mirant", dose: "2" }, { product: "assist", dose: 0.5 }] }] },
    { key: "pos", label: "Pós", options: [
      { id: "i2x", name: "Dicamba", when: { soyTech: ["I2X"] }, products: [{ product: "XTENDIMAX", dose: 1 }] },
      { id: "pad", name: "Padrão", when: {}, products: [{ product: "POQUER", dose: 1 }] },
    ] },
  ],
  overrides: { "t-03": { pos: "pad" }, "T-02": { toco: "inexistente" } },
});

test("cultura anterior pelo sistema anterior", () => {
  assert.deepEqual(["SOJA + ALGODÃO", "SOJA + MILHO", "CAPIM", ""].map((prevSystem) => previousCrop({ prevSystem })), ["ALGODÃO", "MILHO", "CAPIM", "SEM SAFRINHA"]);
});

test("cada etapa usa a primeira opção que o talhão atende; ajuste manual prevalece", () => {
  const plan = planPositioning(positioning, base);
  assert.deepEqual(plan.map((row) => row.plot.plot), ["T-01", "T-02", "T-03"], "talhão sem soja fica fora");
  const pick = (code, stage) => plan.find((row) => row.plot.plot === code).choices[stage];
  assert.equal(pick("T-01", "toco").optionId, "alg");
  assert.equal(pick("T-02", "toco").optionId, null, "sem algodão anterior: toco não se aplica");
  assert.deepEqual(pick("T-03", "pos"), { optionId: "pad", automaticId: "i2x", manual: true });
  assert.equal(pick("T-02", "pos").optionId, "pad", "opção sem condição é a padrão");
  assert.deepEqual(positioning.overrides, { "T-03": { pos: "pad" } }, "ajuste para opção inexistente é descartado");
  assert.equal(chooseStage(positioning.stages[0], base.plots[0], { "T-01": { toco: "nenhum" } }).optionId, null, "não aplicar");
});

test("volumes por produto e exportação talhão a talhão", () => {
  const volumes = Object.fromEntries(positioningVolumes(positioning, base).map((item) => [item.product, item.volume]));
  assert.deepEqual(volumes, { MIRANT: 200, ASSIST: 50, XTENDIMAX: 100, POQUER: 80 });
  const exported = positioningExport(positioning, base);
  assert.equal(exported.plots.find((row) => row.TL === "T-03").Pós, "Padrão (ajustado)");
  assert.ok(exported.rules.some((row) => row.Condição === "Tecnologia da soja: I2X"));
});

test("planilha talhão a talhão: DAE, etapa e produto nas colunas; doses nas células", async () => {
  const { positioningSheet, stageProducts } = await import("../api/_generated/herbicide-positioning.mjs");
  assert.deepEqual(stageProducts(positioning.stages[1]), ["XTENDIMAX", "POQUER"]);
  const sheet = positioningSheet(positioning, base);
  assert.deepEqual(sheet[1].slice(8), ["ETAPA", "Toco", "Toco", "Pós", "Pós"]);
  assert.deepEqual(sheet[2].slice(9), ["MIRANT", "ASSIST", "XTENDIMAX", "POQUER"]);
  const t01 = sheet.find((row) => row[2] === "T-01");
  const t03 = sheet.find((row) => row[2] === "T-03");
  assert.deepEqual(t01.slice(9), [2, 0.5, 1, ""]);
  assert.deepEqual(t03.slice(9), ["", "", "", 1], "sem toco; pós ajustado para o padrão");
});

test("talhão dividido depois entra no posicionamento pela regra, com o próprio contexto", async () => {
  const divided = normalizeBase({ plots: [...base.plots, { ...base.plots[2], id: "x", plot: "T-03B", area: 5 }] });
  const row = planPositioning(positioning, divided).find((item) => item.plot.plot === "T-03B");
  assert.deepEqual(row.choices.pos, { optionId: "i2x", automaticId: "i2x", manual: false }, "não herda o ajuste do T-03");
});
