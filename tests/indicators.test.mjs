import assert from "node:assert/strict";
import { test } from "node:test";
import { baseStatus, freshnessStatus } from "../lib/data-freshness.ts";
import { formatPercent, singleValue, summarizeByGroup, unplannedApplication } from "../lib/execution-indicators.ts";
import { canonicalGroup, canonicalSubgroup } from "../lib/merchandise-group.ts";
import { viewFromHash, viewHash } from "../lib/view-routing.ts";
import { assertDirectConnection } from "./support/temp-neon.mjs";
import { readFileSync } from "node:fs";
import { hiddenClosingFields, operatorClosing, operatorClosingFields } from "../api/workspace.js";
import { openClosingBalance, splitByDestination } from "../lib/commercial-allocation.ts";

test("grupos que só diferem em maiúsculas ou espaços são o mesmo", () => {
  assert.equal(canonicalGroup(" Defensivos "), "DEFENSIVOS");
  assert.equal(canonicalGroup("DEFENSIVOS"), "DEFENSIVOS");
  for (const empty of ["", null, undefined, "sem  grupo"]) assert.equal(canonicalGroup(empty), "Sem grupo");
});

test("execução por grupo mostra o atraso que o total esconde", () => {
  const groups = summarizeByGroup([
    { group: "DEFENSIVOS", planned: 20, applied: 4 },
    { group: "CORRETIVOS", planned: 900, applied: 720 },
    { group: "DEFENSIVOS", planned: 80, applied: 16 },
  ]);
  assert.deepEqual(groups.map((item) => [item.group, item.percent, item.share]), [
    ["CORRETIVOS", 80, 90],
    ["DEFENSIVOS", 20, 10],
  ]);
  assert.equal(summarizeByGroup([{ group: "X", planned: 0, applied: 5 }])[0].percent, null);
});

test("valor único só quando todas as linhas concordam", () => {
  assert.equal(singleValue([{ m: "A" }, { m: "A" }], (row) => row.m), "A");
  assert.equal(singleValue([{ m: "A" }, { m: "B" }], (row) => row.m), null);
  assert.equal(singleValue([], (row) => row.m), null);
});

test("percentual em formato brasileiro", () => {
  assert.equal(formatPercent(58.66), "58,7%");
  assert.equal(formatPercent(null), "n.a.");
});

test("ter dados não basta para a base ser considerada atual", () => {
  const now = Date.parse("2026-11-28T12:00:00Z");
  const hoursAgo = (hours) => new Date(now - hours * 3_600_000).toISOString();
  assert.equal(baseStatus(false, undefined, now).title, "Aguardando fontes");
  assert.equal(baseStatus(true, hoursAgo(2), now).title, "Base atualizada");
  assert.equal(baseStatus(true, hoursAgo(30), now).title, "Base em atenção · há 1 dia e 6 horas");
  const old = baseStatus(true, hoursAgo(236), now);
  assert.deepEqual([old.tone, old.stale, old.title], ["rose", true, "Base desatualizada · há 9 dias e 20 horas"]);
  assert.equal(baseStatus(true, undefined, now).title, "Idade da base não informada");
  assert.equal(freshnessStatus("data inválida", now).tone, "slate");
});

test("cada tela tem endereço próprio", () => {
  const views = ["Visão geral", "Calendarização", "Transferências"];
  assert.equal(viewHash("Calendarização"), "#/calendarizacao");
  for (const view of views) assert.equal(viewFromHash(viewHash(view), views), view);
  assert.equal(viewFromHash("#/inexistente", views), null);
});

test("os testes do servidor recusam o endereço do pooler", () => {
  assert.throws(() => assertDirectConnection("postgres://u:s@ep-exemplo-123-pooler.regiao.aws.neon.tech/db"), /pooler/);
  assert.doesNotThrow(() => assertDirectConnection("postgres://u:s@ep-exemplo-123.regiao.aws.neon.tech/db"));
});

test("todo campo de fechamento está classificado como visível ou oculto para o operador", () => {
  const lines = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8").split(/\r?\n/);
  const start = lines.indexOf("type CommercialClosing = {");
  assert.ok(start >= 0, "tipo CommercialClosing não encontrado");
  const block = lines.slice(start + 1, lines.indexOf("};", start));
  const fields = block.map((line) => line.match(/^ {2}(\w+)\??:/)?.[1]).filter(Boolean);
  assert.ok(fields.length > 20);
  const unclassified = fields.filter((field) => !operatorClosingFields.includes(field) && !(field in hiddenClosingFields));
  assert.deepEqual(unclassified, []);
});

test("o item do pedido chega ao operador e o preço não", () => {
  const seen = operatorClosing({ id: "c", orderItem: "20", unitPrice: 5, supplier: "X", campoNovo: "segredo" });
  assert.equal(seen.orderItem, "20");
  assert.deepEqual([seen.unitPrice, seen.supplier, seen.campoNovo], [0, "", undefined]);
});

test("a política de conteúdo usa as palavras-chave entre aspas", () => {
  const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  const csp = config.headers[0].headers.find((header) => header.key === "Content-Security-Policy").value;
  assert.ok(csp.includes("frame-ancestors 'none'"));
  assert.doesNotMatch(csp, /(^|\s)(none|self)(;|\s|$)/);
});

test("fechamento sem pedido e sem faturamento informado fica todo a faturar", () => {
  assert.deepEqual(openClosingBalance({ volume: 30000, linkedVolume: 0, hasOrderReference: false }), { balance: 30000, source: "Fechamento sem pedido vinculado" });
  // Pedido citado mas não encontrado: não se presume saldo.
  assert.equal(openClosingBalance({ volume: 500, linkedVolume: 0, hasOrderReference: true }).balance, 0);
});

test("pedido SAP e faturamento informado continuam valendo como antes", () => {
  assert.equal(openClosingBalance({ volume: 40, order: { balance: 50 }, linkedVolume: 100, hasOrderReference: true }).balance, 20);
  assert.equal(openClosingBalance({ volume: 40, order: { balance: 0 }, linkedVolume: 40, hasOrderReference: true }).balance, 0);
  assert.equal(openClosingBalance({ volume: 100, linkedVolume: 0, invoicedVolume: 30, hasOrderReference: true }).balance, 70);
  assert.equal(openClosingBalance({ volume: 100, linkedVolume: 0, invoicedVolume: 100, hasOrderReference: false }).balance, 0);
});

test("saldo é dividido entre as fazendas do fechamento", () => {
  const farms = [{ farm: "FAV1", volume: 15000 }, { farm: "FBE1", volume: 20235 }, { farm: "FAV1", volume: 5000 }, { farm: "FCD2", volume: 0 }];
  const shares = splitByDestination(40235, "FAV1", farms);
  assert.deepEqual(shares.map((item) => [item.center, Math.round(item.balance)]), [["FAV1", 20000], ["FBE1", 20235]]);
  // Metade já faturada: cada fazenda fica com metade.
  assert.deepEqual(splitByDestination(20117.5, "", farms).map((item) => item.balance), [10000, 10117.5]);
  assert.deepEqual(splitByDestination(900, "0714", []), [{ center: "0714", balance: 900 }]);
});

test("subgrupos que só diferem em maiúsculas são o mesmo", () => {
  for (const value of ["Herbicida", " HERBICIDA ", "herbicida"]) assert.equal(canonicalSubgroup(value), "HERBICIDA");
  for (const empty of ["", undefined, "sem subgrupo"]) assert.equal(canonicalSubgroup(empty), "Sem subgrupo");
});

test("aplicado sem planejamento é separado do percentual comparável", () => {
  const result = unplannedApplication([
    { planned: 100, applied: 40 },
    { planned: 0, applied: 10 },
    { planned: 50, applied: 0 },
    { planned: 0, applied: 0 },
  ]);
  assert.deepEqual(result, { planned: 150, applied: 50, unplannedApplied: 10, count: 1, plannedOnlyApplied: 40 });
});
