// Log de alterações do planejamento: descrição do que mudou entre duas versões.
import assert from "node:assert/strict";
import { test } from "node:test";
import { diffDesign, diffPlotBase } from "../api/_generated/planning-log.mjs";
import { normalizeDesign } from "../api/_generated/manejo-model.mjs";
import { normalizeBase } from "../api/_generated/plot-base.mjs";

const design = normalizeDesign({
  culture: "Soja", family: "Manejo", name: "Padrão",
  applications: [{ key: "a1", label: "Aplic. 03", dae: 15 }, { key: "a2", label: "Aplic. 04", dae: 18 }],
  products: [{ group: "Inseticida", product: "PRETORIAN", doses: { a1: 1 } }, { group: "Adjuvante", product: "ASSIST", doses: { a2: 0.5 } }],
  coverage: { mode: "manejoSoja", values: ["Padrão"] },
});

test("manejo: dose, produto, aplicação e abrangência", () => {
  const next = normalizeDesign({
    ...design,
    applications: [...design.applications.map((a) => (a.key === "a2" ? { ...a, dae: 20 } : a)), { key: "a3", label: "Aplic. 05", dae: 22 }],
    products: [{ group: "Inseticida", product: "PRETORIAN", doses: { a1: 1.2 } }, { group: "Inseticida", product: "MAGNUM", doses: { a3: 0.8 } }],
    coverage: { mode: "manejoSoja", values: ["Padrão", "Regenerativo"] },
  });
  assert.deepEqual(diffDesign(design, next), [
    "Abrangência: Manejo da soja: Padrão → Manejo da soja: Padrão, Regenerativo",
    "Aplic. 04 · DAE: 18 → 20",
    "Aplicação incluída: Aplic. 05 (22 DAE)",
    "PRETORIAN · Aplic. 03 (15 DAE): 1 → 1,2",
    "Produto incluído: MAGNUM (Inseticida)",
    "Produto retirado: ASSIST (Adjuvante)",
  ]);
  assert.deepEqual(diffDesign(null, design), ["Manejo criado: Soja · Manejo · Padrão"]);
  assert.deepEqual(diffDesign(design, design, true), ["Manejo excluído"]);
});

test("posicionamento: opção do talhão e receita", () => {
  const positioning = { stages: [{ key: "toco", label: "Toco", options: [{ id: "o1", name: "Mirant", when: { prevCrop: ["ALGODÃO"] }, products: [{ product: "MIRANT", dose: 2 }] }] }], overrides: {} };
  const before = normalizeDesign({ culture: "Soja", family: "Herbicida", name: "Herbicida soja", format: "posicionamento", positioning });
  const after = normalizeDesign({ ...before, positioning: { stages: [{ ...positioning.stages[0], options: [{ ...positioning.stages[0].options[0], products: [{ product: "MIRANT", dose: 2.5 }] }] }], overrides: { "PI-01": { toco: "nenhum" } } } });
  assert.deepEqual(diffDesign(before, after), ["Toco · Mirant · MIRANT: 2 → 2,5", "Talhão PI-01 · Toco: automática → não aplicar"]);
});

test("base de talhões: campo alterado, talhão incluído e retirado", () => {
  const plot = { nucleus: "NC-A", farm: "F", plot: "T-01", area: 100, system: "SOJA + ALGODÃO", soy: "VAR 1", soyTech: "I2X" };
  const before = normalizeBase({ plots: [{ ...plot, id: "1" }, { ...plot, id: "2", plot: "T-02" }] });
  const after = normalizeBase({ plots: [{ ...plot, id: "1", soy: "VAR 2" }, { ...plot, id: "3", plot: "T-03", area: 50 }] });
  assert.deepEqual(diffPlotBase(before, after), ["T-01 · SOJA: VAR 1 → VAR 2", "Talhão incluído: T-03 (NC-A, F, 50 ha)", "Talhão retirado: T-02 (NC-A, 100 ha)"]);
});
