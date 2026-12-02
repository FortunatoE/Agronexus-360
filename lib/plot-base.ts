// Base de talhões e variedades (o "cérebro" do planejamento): para cada
// talhão da safra, o sistema, a variedade e a tecnologia da soja e da
// safrinha, datas e população; mais o catálogo de variedades.
// Usado pela tela e pelo servidor.
import { normalizeSeedData, type SeedData } from "./seed-plan";

export type BasePlot = {
  id: string;
  nucleus: string;
  farm: string;
  plot: string;
  area: number;
  system: string;
  prevSystem: string;
  prevSoy: string;
  prevSafrinha: string;
  prevTech: string;
  soy: string;
  soyManejo: string;
  soyTech: string;
  sts: boolean | null;
  seedsPerMeter: number | null;
  nucleusBJ: string;
  varietyBJ: string;
  plantingDate: string;
  harvestDate: string;
  safrinha: string;
  safrinhaTech: string;
  population: number | null;
  ownSeed: boolean;
};
export type BaseVariety = { name: string; nameBJ: string; culture: string; tech: string; seedsPerMeter: number | null; sts: boolean | null; cycle: number | null };
// Sementes (cotações, fechamentos e sobras) ficam no mesmo documento da base.
export type PlotBase = { season: string; plots: BasePlot[]; varieties: BaseVariety[] } & SeedData;
export type StoredPlotBase = PlotBase & { revision: number; updatedBy: string; updatedAt: string };

export class PlotBaseValidationError extends Error {
  name = "PlotBaseValidationError";
}

// Colunas na ordem e com os nomes da planilha (exportação e cabeçalhos da tela).
export const plotColumns: { key: keyof BasePlot; label: string; group: "Talhão" | "Soja" | "Safrinha" | "Safra anterior"; kind: "text" | "number" | "date" | "bool" }[] = [
  { key: "nucleus", label: "NUCLEO", group: "Talhão", kind: "text" },
  { key: "farm", label: "FAZENDA", group: "Talhão", kind: "text" },
  { key: "plot", label: "TL", group: "Talhão", kind: "text" },
  { key: "area", label: "AREA", group: "Talhão", kind: "number" },
  { key: "system", label: "CULTURA", group: "Talhão", kind: "text" },
  { key: "prevSystem", label: "CULTURA SAFRA ANTERIOR", group: "Safra anterior", kind: "text" },
  { key: "prevSoy", label: "SOJA SAFRA ANTERIOR", group: "Safra anterior", kind: "text" },
  { key: "prevSafrinha", label: "SAFRINHA SAFRA ANTERIOR", group: "Safra anterior", kind: "text" },
  { key: "prevTech", label: "TEC", group: "Safra anterior", kind: "text" },
  { key: "soy", label: "SOJA", group: "Soja", kind: "text" },
  { key: "soyManejo", label: "MANEJO SOJA", group: "Soja", kind: "text" },
  { key: "varietyBJ", label: "VARIEDADE BJ", group: "Soja", kind: "text" },
  { key: "seedsPerMeter", label: "SEM / M", group: "Soja", kind: "number" },
  { key: "sts", label: "STS?", group: "Soja", kind: "bool" },
  { key: "soyTech", label: "TEC2", group: "Soja", kind: "text" },
  { key: "plantingDate", label: "DATA DE PLANTIO", group: "Soja", kind: "date" },
  { key: "harvestDate", label: "DATA DE COLHEITA", group: "Soja", kind: "date" },
  { key: "ownSeed", label: "SEM. BE", group: "Soja", kind: "bool" },
  { key: "safrinha", label: "SAFRINHA", group: "Safrinha", kind: "text" },
  { key: "safrinhaTech", label: "TEC3", group: "Safrinha", kind: "text" },
  { key: "population", label: "POP.", group: "Safrinha", kind: "number" },
];

const clean = (value: unknown, max = 80) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const plain = (value: unknown) => clean(value).normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
function number(value: unknown): number | null {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const n = typeof value === "number" ? value : Number(String(value).replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 1e4) / 1e4 : null;
}
function yesNo(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  const text = plain(value);
  if (text === "SIM" || text === "S" || text === "TRUE") return true;
  if (text === "NAO" || text === "N" || text === "FALSE") return false;
  return null;
}
function date(value: unknown) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  const text = clean(value, 30);
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return br ? `${br[3]}-${br[2].padStart(2, "0")}-${br[1].padStart(2, "0")}` : "";
}
// "0" na coluna VARIEDADE BJ da planilha significa "sem variedade BJ".
const optionalText = (value: unknown) => (String(value ?? "").trim() === "0" ? "" : clean(value));

export function normalizePlot(input: Partial<Record<keyof BasePlot, unknown>>, index = 0): BasePlot {
  const plot = clean(input.plot, 40);
  return {
    id: clean(input.id, 60) || `${clean(input.farm, 60)}|${plot}|${index}`,
    nucleus: clean(input.nucleus, 40),
    farm: clean(input.farm, 80),
    plot,
    area: number(input.area) ?? 0,
    system: clean(input.system, 60),
    prevSystem: clean(input.prevSystem, 60),
    prevSoy: clean(input.prevSoy),
    prevSafrinha: clean(input.prevSafrinha),
    prevTech: clean(input.prevTech, 20),
    soy: clean(input.soy),
    soyManejo: clean(input.soyManejo, 60),
    soyTech: clean(input.soyTech, 20),
    sts: yesNo(input.sts),
    seedsPerMeter: number(input.seedsPerMeter),
    nucleusBJ: clean(input.nucleusBJ, 40),
    varietyBJ: optionalText(input.varietyBJ),
    plantingDate: date(input.plantingDate),
    harvestDate: date(input.harvestDate),
    safrinha: clean(input.safrinha),
    safrinhaTech: clean(input.safrinhaTech, 20),
    population: number(input.population),
    ownSeed: yesNo(input.ownSeed) === true,
  };
}

export function normalizeVariety(input: Partial<Record<keyof BaseVariety, unknown>>): BaseVariety {
  const cycle = number(input.cycle);
  return {
    name: clean(input.name),
    nameBJ: clean(input.nameBJ),
    culture: clean(input.culture, 30).toLocaleUpperCase("pt-BR"),
    tech: clean(input.tech, 20),
    seedsPerMeter: number(input.seedsPerMeter),
    sts: yesNo(input.sts),
    cycle: cycle === null ? null : Math.round(cycle),
  };
}

export function normalizeBase(input: unknown): PlotBase {
  const value = (input && typeof input === "object" ? input : {}) as Partial<PlotBase>;
  const plots = (Array.isArray(value.plots) ? value.plots : []).slice(0, 3000).map((plot, index) => normalizePlot(plot as Partial<Record<keyof BasePlot, unknown>>, index)).filter((plot) => plot.plot);
  const seen = new Map<string, number>();
  const ids = new Set<string>();
  for (const plot of plots) {
    const key = plain(plot.plot);
    seen.set(key, (seen.get(key) || 0) + 1);
    while (ids.has(plot.id)) plot.id = `${plot.id}_`;
    ids.add(plot.id);
  }
  const repeated = [...seen].filter(([, count]) => count > 1).map(([key]) => key);
  if (repeated.length) throw new PlotBaseValidationError(`Talhão repetido: ${repeated.slice(0, 5).join(", ")}.`);
  const missing = plots.filter((plot) => !plot.nucleus || plot.area <= 0).map((plot) => plot.plot);
  if (missing.length) throw new PlotBaseValidationError(`Informe núcleo e área dos talhões: ${missing.slice(0, 5).join(", ")}.`);

  const varieties = (Array.isArray(value.varieties) ? value.varieties : []).slice(0, 1000).map((item) => normalizeVariety(item as Partial<Record<keyof BaseVariety, unknown>>)).filter((item) => item.name);
  const names = new Set<string>();
  for (const variety of varieties) {
    const key = plain(variety.name);
    if (names.has(key)) throw new PlotBaseValidationError(`Variedade repetida no catálogo: ${variety.name}.`);
    names.add(key);
  }
  return { season: clean(value.season, 20) || "2026/2027", plots, varieties, ...normalizeSeedData(value) };
}

export function findVariety(varieties: BaseVariety[], name: string) {
  const key = plain(name);
  return key ? varieties.find((variety) => plain(variety.name) === key || plain(variety.nameBJ) === key) : undefined;
}

// Área e talhões por um campo (variedade, tecnologia, sistema, núcleo).
export function summarize(plots: BasePlot[], pick: (plot: BasePlot) => string) {
  const map = new Map<string, { label: string; plots: number; area: number; nuclei: Set<string> }>();
  for (const plot of plots) {
    const label = pick(plot) || "—";
    const current = map.get(label) || { label, plots: 0, area: 0, nuclei: new Set<string>() };
    current.plots += 1;
    current.area += plot.area;
    current.nuclei.add(plot.nucleus);
    map.set(label, current);
  }
  return [...map.values()].map((item) => ({ label: item.label, plots: item.plots, area: Math.round(item.area * 100) / 100, nuclei: [...item.nuclei].sort() })).sort((a, b) => b.area - a.area);
}

const yesNoText = (value: boolean | null) => (value === null ? "" : value ? "SIM" : "NÃO");

export function plotExportRows(base: PlotBase) {
  return base.plots.map((plot) => Object.fromEntries(plotColumns.map((column) => {
    const value = plot[column.key];
    const label = column.key === "soy" || column.key === "safrinha" ? `${column.label} ${base.season}` : column.label;
    return [label, column.kind === "bool" ? yesNoText(value as boolean | null) : value === null ? "" : value];
  })));
}

export function varietyExportRows(base: PlotBase) {
  return base.varieties.map((variety) => ({
    "PADRÃO BE": variety.name,
    "PADRÃO BJ": variety.nameBJ,
    CULTURA: variety.culture,
    TEC: variety.tech,
    "SEM / M": variety.seedsPerMeter ?? "",
    "STS?": yesNoText(variety.sts),
    CICLO: variety.cycle ?? "",
  }));
}

// Divisões de talhão: "AV-18B" é a 2ª divisão de "AV-18", "BE-13C" a 3ª de "BE-13".
// O talhão sem letra é a 1ª divisão. Um talhão pode estar dividido na safra e não na safrinha.
export function divisionRoot(code: string) {
  const match = String(code ?? "").trim().match(/^(.*\d)([A-Z])$/i);
  return match ? match[1] : String(code ?? "").trim();
}

export function groupDivisions<T extends Pick<BasePlot, "plot">>(plots: T[]) {
  const groups = new Map<string, T[]>();
  for (const plot of plots) {
    const root = divisionRoot(plot.plot).toUpperCase();
    groups.set(root, [...(groups.get(root) || []), plot]);
  }
  return [...groups.entries()].map(([root, list]) => ({
    root: list.find((plot) => plot.plot.trim().toUpperCase() === root)?.plot ?? divisionRoot(list[0].plot),
    plots: [...list].sort((a, b) => a.plot.localeCompare(b.plot, "pt-BR", { numeric: true })),
  }));
}

// Valor de um campo para o talhão inteiro: o comum a todas as divisões, ou null quando diferem.
export function commonValue<K extends keyof BasePlot>(plots: BasePlot[], key: K): BasePlot[K] | null | undefined {
  const values = [...new Set(plots.map((plot) => JSON.stringify(plot[key] ?? null)))];
  return values.length === 1 ? (JSON.parse(values[0]) as BasePlot[K]) : undefined;
}
