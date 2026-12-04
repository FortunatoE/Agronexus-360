// Visões do resumo de talhões e variedades em formato de tabela simples, usadas
// tanto na tela quanto nas exportações (Excel, PDF e imagem para WhatsApp).
import { summarize, type BasePlot } from "./plot-base";

export type SummaryKind = "text" | "ha" | "pct" | "int" | "num";
export type SummarySheet = {
  title: string;
  note?: string;
  columns: string[];
  kinds: SummaryKind[];
  rows: (string | number)[][];
  total?: (string | number)[];
};

const round = (value: number) => Math.round(value * 100) / 100;
const pctOf = (part: number, whole: number) => (whole ? round((part / whole) * 100) : 0);
const areaOf = (plots: BasePlot[]) => plots.reduce((sum, plot) => sum + plot.area, 0);

// Cada variedade com a tecnologia, a área por núcleo, o total, % e talhões.
export function varietySheet(title: string, plots: BasePlot[], pickVariety: (plot: BasePlot) => string, pickTech: (plot: BasePlot) => string, note?: string): SummarySheet {
  const nuclei = [...new Set(plots.map((plot) => plot.nucleus || "—"))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const total = areaOf(plots);
  const rows = summarize(plots, pickVariety).map((row) => {
    const list = plots.filter((plot) => (pickVariety(plot) || "—") === row.label);
    const techs = [...new Set(list.map(pickTech).filter(Boolean))].sort().join(", ") || "—";
    const byNucleus = nuclei.map((nucleus) => round(areaOf(list.filter((plot) => (plot.nucleus || "—") === nucleus))));
    return [row.label, techs, ...byNucleus, row.area, pctOf(row.area, total), row.plots];
  });
  return {
    title,
    note,
    columns: ["Variedade", "Tecnologia", ...nuclei.map((nucleus) => `${nucleus} (ha)`), "Total (ha)", "%", "Talhões"],
    kinds: ["text", "text", ...nuclei.map(() => "ha" as const), "ha", "pct", "int"],
    rows,
    total: rows.length ? ["Total", "", ...nuclei.map((nucleus) => round(areaOf(plots.filter((plot) => (plot.nucleus || "—") === nucleus)))), round(total), 100, plots.length] : undefined,
  };
}

// Área por cultura (sistema do talhão: SOJA + MILHO, SOJA + ALGODÃO...).
export function cultureSheet(plots: BasePlot[]): SummarySheet {
  const total = areaOf(plots);
  const rows = summarize(plots, (plot) => plot.system).map((row) => [row.label, row.nuclei.join(", "), row.area, pctOf(row.area, total), row.plots]);
  return {
    title: "Cultura",
    columns: ["Cultura", "Núcleos", "Área (ha)", "%", "Talhões"],
    kinds: ["text", "text", "ha", "pct", "int"],
    rows,
    total: rows.length ? ["Total", "", round(total), 100, plots.length] : undefined,
  };
}

// SEM. BE (semente própria): só nas áreas de algodão, pela tecnologia do algodão (TEC3).
export function seedBESheet(plots: BasePlot[]): SummarySheet {
  const cotton = plots.filter((plot) => /ALGOD/i.test(plot.system));
  const cottonArea = areaOf(cotton);
  const line = (label: string, list: BasePlot[]) => {
    const yes = areaOf(list.filter((plot) => plot.ownSeed));
    const all = areaOf(list);
    return [label, round(yes), pctOf(yes, all), round(all - yes), pctOf(all - yes, all), pctOf(all, cottonArea)];
  };
  const rows = summarize(cotton, (plot) => plot.safrinhaTech).map((row) => line(row.label, cotton.filter((plot) => (plot.safrinhaTech || "—") === row.label)));
  return {
    title: "SEM. BE do algodão",
    note: `Somente áreas de algodão (${Math.round(cottonArea).toLocaleString("pt-BR")} ha), pela tecnologia do algodão (TEC3).`,
    columns: ["Tecnologia", "Sim (ha)", "% Sim", "Não (ha)", "% Não", "% do algodão"],
    kinds: ["text", "ha", "pct", "ha", "pct", "pct"],
    rows,
    total: rows.length ? line("Total", cotton) : undefined,
  };
}

export function formatCell(value: string | number, kind: SummaryKind) {
  if (typeof value === "string") return value;
  if (kind === "pct") return `${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
  if (kind === "ha") return value ? value.toLocaleString("pt-BR", { maximumFractionDigits: 0 }) : "—";
  if (kind === "num") return value ? value.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) : "—";
  return value.toLocaleString("pt-BR");
}
