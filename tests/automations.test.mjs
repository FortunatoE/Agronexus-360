// Agenda da extração do SAP: quando o Power Automate deve rodar.
import assert from "node:assert/strict";
import { test } from "node:test";
import { dueSlots, localClock, nextSlot, normalizeSettings } from "../api/_automation-schedule.js";

const settings = (changes = {}) => normalizeSettings({ schedule: { enabled: true, weekdays: [1, 2, 3, 4, 5], times: ["05:30", "13:00"] }, ...changes });
const at = (weekday, hhmm, date = "2026-11-30") => ({ date, weekday, minutes: Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)) });

test("horário agendado vale da hora marcada até uma hora depois", () => {
  assert.deepEqual(dueSlots(settings(), at(1, "05:29")), []);
  assert.deepEqual(dueSlots(settings(), at(1, "05:30")), ["agenda:2026-11-30:05:30"]);
  assert.deepEqual(dueSlots(settings(), at(1, "06:29")), ["agenda:2026-11-30:05:30"]);
  assert.deepEqual(dueSlots(settings(), at(1, "06:30")), []);
  assert.deepEqual(dueSlots(settings(), at(1, "13:10")), ["agenda:2026-11-30:13:00"]);
});

test("fim de semana, agenda desligada ou pausa não disparam", () => {
  assert.deepEqual(dueSlots(settings(), at(0, "05:40")), []);
  assert.deepEqual(dueSlots(settings({ paused: true }), at(1, "05:40")), []);
  assert.deepEqual(dueSlots(normalizeSettings({ schedule: { enabled: false, weekdays: [1], times: ["05:30"] } }), at(1, "05:40")), []);
});

test("configuração inválida é limpa antes de salvar", () => {
  const clean = normalizeSettings({ paused: "sim", pausedSources: ["consumo", "inventada", "consumo"], schedule: { enabled: true, weekdays: [9, 1, "2"], times: ["25:00", "07:00", "7:5", "07:00"] } }, ["consumo", "transito"]);
  assert.deepEqual(clean, { paused: false, pausedSources: ["consumo"], schedule: { enabled: true, weekdays: [1, 2], times: ["07:00"] } });
});

test("próximo horário pula o fim de semana", () => {
  assert.deepEqual(nextSlot(settings(), at(5, "14:00")), { daysAhead: 3, weekday: 1, time: "05:30" });
  assert.deepEqual(nextSlot(settings(), at(2, "06:00")), { daysAhead: 0, weekday: 2, time: "13:00" });
  assert.equal(nextSlot(settings({ paused: true }), at(2, "06:00")), null);
});

test("relógio usa o fuso de Cuiabá", () => {
  // 09:40 UTC de segunda = 05:40 em Cuiabá (UTC-4).
  assert.deepEqual(localClock("America/Cuiaba", new Date("2026-11-30T09:40:00Z")), at(1, "05:40"));
});
