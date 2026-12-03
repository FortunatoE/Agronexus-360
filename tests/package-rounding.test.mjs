import assert from "node:assert/strict";
import { test } from "node:test";
import { packageAllocation, packageRounding } from "../lib/package-rounding.ts";

test("volume fora da embalagem sugere os volumes fechados abaixo e acima", () => {
  const result = packageRounding(14000, 800);
  assert.equal(result.whole, false);
  assert.equal(result.packages, 17.5);
  assert.deepEqual([result.lower, result.lowerPackages, result.upper, result.upperPackages], [13600, 17, 14400, 18]);
  const small = packageRounding(2000, 800);
  assert.deepEqual([small.lower, small.lowerPackages, small.upper, small.upperPackages], [1600, 2, 2400, 3]);
});

test("volume múltiplo da embalagem fecha e não sugere arredondamento", () => {
  const result = packageRounding(16000, 800);
  assert.equal(result.whole, true);
  assert.equal(result.packages, 20);
  // Frações decimais comuns (embalagem de 0,2 L) não geram falso arredondamento.
  assert.equal(packageRounding(1.2, 0.2).whole, true);
  assert.equal(packageRounding(15 * 7, 15).packages, 7);
});

test("volume menor que uma embalagem arredonda para baixo como zero", () => {
  const result = packageRounding(500, 800);
  assert.deepEqual([result.lower, result.lowerPackages, result.upper, result.upperPackages], [0, 0, 800, 1]);
});

test("sem volume ou embalagem válidos não há aviso", () => {
  for (const [volume, size] of [[null, 800], [14000, null], [0, 800], [-5, 800], [14000, 0], [Number.NaN, 800]]) {
    assert.equal(packageRounding(volume, size), null);
  }
});

test("repartição em embalagens fechadas entre fazendas", () => {
  const { volumes, packages, allocated } = packageAllocation(12000, 20, [6521, 376.5, 2979, 2819.5, 918, 1566, 2325], 17505);
  assert.equal(packages.reduce((a, b) => a + b, 0), 600);
  assert.equal(allocated, 12000);
  for (const value of volumes) assert.equal(value % 20, 0);
  assert.deepEqual(packages, [223, 13, 102, 97, 31, 54, 80]);
});

test("repartição não passa da necessidade nem do volume", () => {
  // Necessidade de 95 L com embalagem de 20 L: 5 embalagens (100 L), sobra o resto.
  assert.equal(packageAllocation(1000, 20, [60, 35], 95).allocated, 100);
  // Volume que não fecha embalagem: só as embalagens inteiras.
  assert.equal(packageAllocation(1010, 20, [1, 1]).allocated, 1000);
  assert.equal(packageAllocation(0, 20, [1]).allocated, 0);
  assert.equal(packageAllocation(100, 20, [0, 0]).allocated, 0);
});
