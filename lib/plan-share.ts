// Operações de preparo, corretivos e adubação em tabelas para repassar (WhatsApp):
// por talhão, uma tabela por operação e resumo por fazenda ou núcleo.
import { itemTotal, moduleInfo, summarizePlan, type PlanItem, type PlanRow, type PlotPlan } from "./planning-sheets";
import type { SummaryKind, SummarySheet } from "./plot-summary";

const round = (value: number) => Math.round(value * 100) / 100;
const itemName = (item: PlanItem) => (item.group ? `${item.group} · ${item.label}` : item.label);
const used = (items: PlanItem[], rows: PlanRow[]) => items.filter((item) => rows.some((row) => row.values[item.id]));

// Talhões com alguma operação e as operações lançadas em cada um.
export function plotsSheet(plan: PlotPlan, rows: PlanRow[], items: PlanItem[]): SummarySheet {
  const area = moduleInfo[plan.module].mode === "area";
  const list = used(items, rows);
  const filled = rows.filter((row) => list.some((item) => row.values[item.id]));
  return {
    title: "Operações por talhão",
    note: area ? "Hectares de cada operação." : "Dose em kg/ha; no total, volume em toneladas.",
    columns: ["Talhão", "Núcleo", "Fazenda", "Área (ha)", ...list.map((item) => `${itemName(item)} (${area ? "ha" : "kg/ha"})`)],
    kinds: ["text", "text", "text", "num", ...list.map(() => "num" as SummaryKind)],
    rows: filled.map((row) => [row.plot, row.nucleus, row.farm, round(row.area), ...list.map((item) => row.values[item.id] || 0)]),
    total: filled.length ? [`Total (${filled.length})`, "", "", round(filled.reduce((sum, row) => sum + row.area, 0)), ...list.map((item) => {
      const total = itemTotal(plan, filled, item.id);
      return area ? total.amount : `${round(total.amount / 1000).toLocaleString("pt-BR")} t`;
    })] : undefined,
  };
}

// Uma tabela por operação: os talhões onde ela entra, com hectares (ou dose e volume).
export function operationSheets(plan: PlotPlan, rows: PlanRow[], items: PlanItem[]): SummarySheet[] {
  const area = moduleInfo[plan.module].mode === "area";
  return used(items, rows).map((item) => {
    const list = rows.filter((row) => row.values[item.id]);
    const total = itemTotal(plan, list, item.id);
    return area
      ? {
          title: itemName(item),
          note: `${list.length} talhão(ões) · ${total.amount.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ha`,
          columns: ["Talhão", "Núcleo", "Fazenda", "Área do talhão (ha)", "Operação (ha)"],
          kinds: ["text", "text", "text", "num", "num"],
          rows: list.map((row) => [row.plot, row.nucleus, row.farm, round(row.area), row.values[item.id]]),
          total: ["Total", "", "", round(list.reduce((sum, row) => sum + row.area, 0)), total.amount],
        }
      : {
          title: itemName(item),
          note: `${item.material && item.material !== item.label ? `${item.material} · ` : ""}${list.length} talhão(ões) · ${round(total.amount / 1000).toLocaleString("pt-BR")} t`,
          columns: ["Talhão", "Núcleo", "Fazenda", "Área (ha)", "Dose (kg/ha)", "Volume (kg)"],
          kinds: ["text", "text", "text", "num", "num", "num"],
          rows: list.map((row) => [row.plot, row.nucleus, row.farm, round(row.area), row.values[item.id], round(row.values[item.id] * row.area)]),
          total: ["Total", "", "", total.area, "", total.amount],
        };
  });
}

// Resumo por fazenda ou núcleo: área e total de cada operação (ha, ou t nos produtos).
export function groupSheet(plan: PlotPlan, rows: PlanRow[], items: PlanItem[], by: "farm" | "nucleus"): SummarySheet {
  const area = moduleInfo[plan.module].mode === "area";
  const list = used(items, rows);
  const amount = (value: number) => (area ? value : round(value / 1000));
  const lines = summarizePlan(plan, rows, by);
  return {
    title: by === "farm" ? "Resumo por fazenda" : "Resumo por núcleo",
    columns: [by === "farm" ? "Fazenda" : "Núcleo", "Área (ha)", "Talhões", ...list.map((item) => `${itemName(item)} (${area ? "ha" : "t"})`)],
    kinds: ["text", "num", "int", ...list.map(() => "num" as SummaryKind)],
    rows: lines.map((line) => [line.label, line.area, line.plots, ...list.map((item) => amount(line.totals[item.id].amount))]),
    total: lines.length ? ["Total", round(rows.reduce((sum, row) => sum + row.area, 0)), rows.length, ...list.map((item) => amount(itemTotal(plan, rows, item.id).amount))] : undefined,
  };
}
