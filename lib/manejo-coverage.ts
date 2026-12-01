// Abrangência dos manejos a partir da base de talhões e variedades:
// quais talhões seguem cada manejo, com a área da base (a referência).
import type { ManejoDesign, ManejoPlot } from "@/lib/manejo-parse";
import { divisionRoot, type BasePlot, type PlotBase } from "@/lib/plot-base";

export type CoverageMode = "lista" | "manejoSoja" | "tecnologia" | "variedade" | "cultura";
export type CoverageCrop = "soja" | "safrinha";
export type Coverage = { mode: CoverageMode; crop: CoverageCrop; values: string[] };

export const coverageModes: { mode: CoverageMode; label: string; help: string }[] = [
  { mode: "manejoSoja", label: "Manejo da soja do talhão", help: "Talhões cujo campo “Manejo soja” na base é um dos escolhidos." },
  { mode: "tecnologia", label: "Tecnologia", help: "Talhões com a tecnologia escolhida (soja: TEC2; safrinha: TEC3)." },
  { mode: "variedade", label: "Variedade", help: "Talhões plantados com uma das variedades escolhidas." },
  { mode: "cultura", label: "Toda a cultura", help: "Todos os talhões da cultura (na safrinha, pelo sistema do talhão)." },
  { mode: "lista", label: "Lista de talhões", help: "Talhões escolhidos um a um." },
];
export const soyManejos = ["Padrão", "Regenerativo", "Aphelenchoides"];

const plain = (value: unknown) => String(value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[\s-]+/g, "").toUpperCase();

export function normalizeCoverage(input: unknown): Coverage {
  const value = (input && typeof input === "object" ? input : {}) as Partial<Coverage>;
  const mode = coverageModes.some((item) => item.mode === value.mode) ? (value.mode as CoverageMode) : "lista";
  const crop: CoverageCrop = value.crop === "safrinha" ? "safrinha" : "soja";
  const values = [...new Set((Array.isArray(value.values) ? value.values : []).map((item) => String(item ?? "").replace(/\s+/g, " ").trim().slice(0, 80)).filter(Boolean))].slice(0, 200);
  return { mode, crop, values };
}

// Talhão → manejos da soja ("Aphelenchoides + Regenerativo" vale para os dois).
export const plotSoyManejos = (plot: Pick<BasePlot, "soyManejo">) => String(plot.soyManejo || "").split("+").map((item) => item.trim()).filter(Boolean);

const cropVariety = (plot: BasePlot, crop: CoverageCrop) => (crop === "soja" ? plot.soy : plot.safrinha);
const cropTech = (plot: BasePlot, crop: CoverageCrop) => (crop === "soja" ? plot.soyTech : plot.safrinhaTech);
const hasCrop = (plot: BasePlot, crop: CoverageCrop) => Boolean(cropVariety(plot, crop)) && cropVariety(plot, crop) !== "0";

function matches(plot: BasePlot, coverage: Coverage, varietyKeys: Set<string>, base: PlotBase) {
  const { mode, crop, values } = coverage;
  if (mode === "manejoSoja") return hasCrop(plot, "soja") && plotSoyManejos(plot).some((item) => values.some((value) => plain(value) === plain(item)));
  if (mode === "tecnologia") return hasCrop(plot, crop) && values.some((value) => plain(value) === plain(cropTech(plot, crop)));
  if (mode === "variedade") {
    const name = plain(cropVariety(plot, crop));
    if (!name) return false;
    if (varietyKeys.has(name)) return true;
    const catalog = base.varieties.find((variety) => plain(variety.name) === name || plain(variety.nameBJ) === name);
    return Boolean(catalog && (varietyKeys.has(plain(catalog.name)) || varietyKeys.has(plain(catalog.nameBJ))));
  }
  if (mode === "cultura") {
    if (crop === "soja") return hasCrop(plot, "soja");
    return hasCrop(plot, "safrinha") && values.some((value) => plain(plot.system).includes(plain(value)));
  }
  return false;
}

const toManejoPlot = (plot: BasePlot, crop: CoverageCrop): ManejoPlot => ({ nucleus: plot.nucleus, farm: plot.farm, plot: plot.plot, area: plot.area, variety: cropVariety(plot, crop), tech: cropTech(plot, crop) });

export type ResolvedCoverage = { plots: ManejoPlot[]; fromBase: boolean; missing: string[]; unusedValues: string[] };

// `claimed`: talhões listados por outros manejos da mesma cultura e família; a divisão de um
// talhão só é herdada pela lista do talhão original se nenhum outro manejo a listar.
export function resolveCoverage(design: Pick<ManejoDesign, "plots"> & { coverage?: Coverage }, base: PlotBase | null | undefined, claimed: Set<string> = new Set()): ResolvedCoverage {
  const coverage = normalizeCoverage(design.coverage);
  if (!base) return { plots: design.plots, fromBase: false, missing: [], unusedValues: [] };
  if (coverage.mode === "lista") {
    // Segue a base: um talhão listado sem letra (AV-18) inclui as divisões criadas depois (AV-18B, AV-18C).
    const plots: ManejoPlot[] = [];
    const missing: string[] = [];
    const taken = new Set<string>();
    const claimedKeys = new Set([...claimed].map(plain));
    for (const item of design.plots) {
      const code = plain(item.plot);
      const isRoot = plain(divisionRoot(item.plot)) === code;
      const found = base.plots.filter((plot) => plain(plot.plot) === code || (isRoot && plain(divisionRoot(plot.plot)) === code && !claimedKeys.has(plain(plot.plot))));
      if (!found.length) {
        missing.push(item.plot);
        plots.push(item);
        continue;
      }
      for (const plot of found) {
        if (taken.has(plain(plot.plot))) continue;
        taken.add(plain(plot.plot));
        plots.push(toManejoPlot(plot, coverage.crop));
      }
    }
    return { plots, fromBase: true, missing, unusedValues: [] };
  }
  const varietyKeys = new Set(coverage.values.map(plain));
  const plots = base.plots.filter((plot) => matches(plot, coverage, varietyKeys, base)).map((plot) => toManejoPlot(plot, coverage.crop));
  const unusedValues = coverage.mode === "cultura" && coverage.crop === "soja" ? [] : coverage.values.filter((value) => !base.plots.some((plot) => matches(plot, { ...coverage, values: [value] }, new Set([plain(value)]), base)));
  return { plots, fromBase: true, missing: [], unusedValues };
}

// Opções para o editor: valores existentes na base para cada regra.
export function coverageOptions(base: PlotBase | null | undefined, coverage: Coverage) {
  if (!base) return [];
  const sorted = (list: string[]) => [...new Set(list.filter((item) => item && item !== "0"))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  if (coverage.mode === "manejoSoja") return soyManejos;
  if (coverage.mode === "tecnologia") return sorted(base.plots.filter((plot) => hasCrop(plot, coverage.crop)).map((plot) => cropTech(plot, coverage.crop)));
  if (coverage.mode === "variedade") return sorted(base.plots.map((plot) => cropVariety(plot, coverage.crop)));
  if (coverage.mode === "cultura" && coverage.crop === "safrinha") return ["ALGODÃO", "MILHO", "BRACHIARA", "MILHETO"];
  return [];
}

export function describeCoverage(coverage: Coverage | undefined) {
  const value = normalizeCoverage(coverage);
  const crop = value.crop === "soja" ? "soja" : "safrinha";
  if (value.mode === "manejoSoja") return `Manejo da soja: ${value.values.join(", ") || "—"}`;
  if (value.mode === "tecnologia") return `Tecnologia da ${crop}: ${value.values.join(", ") || "—"}`;
  if (value.mode === "variedade") return `Variedades da ${crop}: ${value.values.length}`;
  if (value.mode === "cultura") return value.crop === "soja" ? "Toda a soja" : `Toda a safrinha de ${value.values.join(", ").toLocaleLowerCase("pt-BR") || "—"}`;
  return "Lista de talhões";
}

// ---------- Talhões e variedades sem manejo ----------
// Talhões da cultura na base (soja: com variedade de soja; safrinha: pelo sistema do talhão).
export function culturePlots(base: PlotBase, culture: string) {
  const key = plain(culture);
  if (key.startsWith("ALGOD")) return base.plots.filter((plot) => /ALGOD/.test(plain(plot.system)) && hasCrop(plot, "safrinha"));
  if (key.startsWith("MILHO")) return base.plots.filter((plot) => /MILHO/.test(plain(plot.system)) && !/MILHETO/.test(plain(plot.system)) && hasCrop(plot, "safrinha"));
  return base.plots.filter((plot) => hasCrop(plot, "soja") && plain(plot.soy) !== "OUTROS");
}

export type CoverageGap = {
  family: string;
  total: { plots: number; area: number };
  covered: { plots: number; area: number };
  missing: BasePlot[];
  byVariety: { variety: string; tech: string; plots: string[]; area: number }[];
};

// Para cada família de manejo da cultura: talhões da base que nenhum manejo da família cobre.
export function coverageGaps(designs: { culture: string; family: string; plots: ManejoPlot[] }[], base: PlotBase, culture: string): CoverageGap[] {
  const universe = culturePlots(base, culture);
  const crop: CoverageCrop = /^(ALGOD|MILHO)/.test(plain(culture)) ? "safrinha" : "soja";
  const families = [...new Set(designs.filter((design) => plain(design.culture) === plain(culture)).map((design) => design.family))];
  const round = (value: number) => Math.round(value * 100) / 100;
  return families.map((family) => {
    const covered = new Set(designs.filter((design) => plain(design.culture) === plain(culture) && design.family === family).flatMap((design) => design.plots.map((plot) => plain(plot.plot))));
    const inside = universe.filter((plot) => covered.has(plain(plot.plot)));
    const missing = universe.filter((plot) => !covered.has(plain(plot.plot)));
    const groups = new Map<string, { variety: string; tech: string; plots: string[]; area: number }>();
    for (const plot of missing) {
      const variety = cropVariety(plot, crop) || "—";
      const tech = cropTech(plot, crop) || "—";
      const group = groups.get(`${variety}|${tech}`) || { variety, tech, plots: [], area: 0 };
      group.plots.push(plot.plot);
      group.area = round(group.area + plot.area);
      groups.set(`${variety}|${tech}`, group);
    }
    return {
      family,
      total: { plots: universe.length, area: round(universe.reduce((sum, plot) => sum + plot.area, 0)) },
      covered: { plots: inside.length, area: round(inside.reduce((sum, plot) => sum + plot.area, 0)) },
      missing,
      byVariety: [...groups.values()].sort((a, b) => b.area - a.area),
    };
  });
}
