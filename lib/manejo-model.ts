// Planejamento de manejo editável: validação de um manejo salvo pela tela e
// montagem das planilhas de exportação. Usado pela tela e pelo servidor.
import type { ManejoApplication, ManejoDesign, ManejoFormat, ManejoPlot, ManejoProduct } from "@/lib/manejo-parse";
import { normalizeCoverage } from "@/lib/manejo-coverage";
import { normalizePositioning } from "@/lib/herbicide-positioning";

export type StoredDesign = ManejoDesign & { revision: number; source: string; updatedBy: string; updatedAt: string };

const formats: ManejoFormat[] = ["receita", "talhao", "variedade", "tratamento", "posicionamento"];
const units = ["dose/ha", "dose/100 kg"];
const clean = (value: unknown, max = 120) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const round = (value: number) => Math.round(value * 1e6) / 1e6;
function amount(value: unknown) {
  const n = typeof value === "number" ? value : Number(String(value ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? round(n) : 0;
}

export class ManejoValidationError extends Error {
  name = "ManejoValidationError";
}

// Aceita o manejo vindo da tela e devolve só campos conhecidos, com totais recalculados.
export function normalizeDesign(input: unknown): Omit<ManejoDesign, "id"> & { id: string } {
  const value = (input && typeof input === "object" ? input : {}) as Partial<ManejoDesign>;
  const name = clean(value.name, 120);
  const culture = clean(value.culture, 60);
  if (!name) throw new ManejoValidationError("Dê um nome ao manejo.");
  if (!culture) throw new ManejoValidationError("Informe a cultura.");

  const seen = new Set<string>();
  const applications: ManejoApplication[] = (Array.isArray(value.applications) ? value.applications : []).slice(0, 80).map((item, index) => {
    let key = clean(item?.key, 40) || `n${index}`;
    while (seen.has(key)) key = `${key}_`;
    seen.add(key);
    const dae = item?.dae === null || item?.dae === undefined || String(item.dae).trim() === "" ? null : Number(item.dae);
    return {
      key,
      label: clean(item?.label, 80) || `Aplicação ${index + 1}`,
      timing: clean(item?.timing, 60),
      dae: dae !== null && Number.isFinite(dae) ? Math.round(dae) : null,
      unit: units.includes(String(item?.unit)) ? String(item?.unit) : "dose/ha",
    };
  });
  const keys = new Set(applications.map((application) => application.key));

  const productIds = new Set<string>();
  const products: ManejoProduct[] = [];
  for (const item of (Array.isArray(value.products) ? value.products : []).slice(0, 300)) {
    const product = clean(item?.product, 80).toLocaleUpperCase("pt-BR");
    if (!product) continue;
    const group = clean(item?.group, 40) || "Sem grupo";
    const id = `${group.toLocaleLowerCase("pt-BR")}|${product}`;
    if (productIds.has(id)) throw new ManejoValidationError(`${product} aparece duas vezes em ${group}.`);
    productIds.add(id);
    const doses: Record<string, number> = {};
    for (const [key, dose] of Object.entries(item?.doses || {})) if (keys.has(key) && amount(dose)) doses[key] = amount(dose);
    const values = Object.values(doses);
    products.push({ group, product, doses, total: round(values.reduce((sum, dose) => sum + dose, 0)), applications: values.length });
  }

  const plots: ManejoPlot[] = (Array.isArray(value.plots) ? value.plots : []).slice(0, 2000)
    .map((plot) => ({
      nucleus: clean(plot?.nucleus, 40),
      farm: clean(plot?.farm, 80),
      plot: clean(plot?.plot, 40),
      area: amount(plot?.area),
      variety: clean(plot?.variety, 80),
      tech: clean(plot?.tech, 40),
    }))
    .filter((plot) => plot.plot);
  const varieties = [...new Set((Array.isArray(value.varieties) ? value.varieties : []).map((item) => clean(item, 80)).filter(Boolean))].slice(0, 200);

  const format = formats.includes(value.format as ManejoFormat) ? (value.format as ManejoFormat) : "receita";
  // Posicionamento: etapas e opções ficam em `positioning`; as aplicações espelham as etapas.
  if (format === "posicionamento") {
    const positioning = normalizePositioning(value.positioning);
    return {
      id: clean(value.id, 80),
      culture,
      family: clean(value.family, 40) || "Herbicida",
      name,
      format,
      sheet: clean(value.sheet, 120),
      applications: positioning.stages.map((stage) => ({ key: stage.key, label: stage.label, timing: stage.timing, dae: stage.dae, unit: "dose/ha" })),
      products: [],
      plots: [],
      varieties: [],
      note: clean(value.note, 300),
      coverage: normalizeCoverage({ mode: "cultura", crop: "soja", values: [] }),
      positioning,
    };
  }
  return {
    id: clean(value.id, 80),
    culture,
    family: clean(value.family, 40) || "Manejo",
    name,
    format,
    sheet: clean(value.sheet, 120),
    applications,
    products,
    plots,
    varieties,
    note: clean(value.note, 300),
    coverage: normalizeCoverage(value.coverage),
  };
}

const designArea = (design: Pick<ManejoDesign, "plots">) => round(design.plots.reduce((sum, plot) => sum + plot.area, 0));

// Planilha "como a dos coordenadores": produtos nas linhas, aplicações nas colunas.
export function designGrid(design: ManejoDesign) {
  const area = designArea(design);
  const header = ["Grupo", "Produto", ...design.applications.map((application) => [application.label, application.timing, application.unit !== "dose/ha" ? application.unit : ""].filter(Boolean).join(" · ")), "Total/ha", "Nº aplicações"];
  if (area) header.push("Volume");
  const rows = design.products.map((product) => {
    const perHectare = round(design.applications.filter((application) => application.unit === "dose/ha").reduce((sum, application) => sum + (product.doses[application.key] || 0), 0));
    const row: (string | number | null)[] = [product.group, product.product, ...design.applications.map((application) => product.doses[application.key] ?? null), perHectare || null, product.applications];
    if (area) row.push(perHectare ? round(perHectare * area) : null);
    return row;
  });
  return [
    [`${design.culture} · ${design.family} · ${design.name}`],
    [area ? `${design.plots.length} talhões · ${area} ha` : design.varieties.length ? `Variedades: ${design.varieties.join(", ")}` : ""],
    [],
    header,
    ...rows,
  ];
}

// Lista longa (uma linha por produto × aplicação) para filtros e tabelas dinâmicas.
export function designRows(design: ManejoDesign) {
  const area = designArea(design);
  return design.products.flatMap((product) =>
    design.applications
      .filter((application) => (product.doses[application.key] || 0) > 0)
      .map((application) => ({
        Cultura: design.culture,
        Grupo: product.group,
        Manejo: design.name,
        "Família": design.family,
        Produto: product.product,
        "Aplicação": application.label,
        Momento: application.timing,
        DAE: application.dae,
        Dose: product.doses[application.key],
        Unidade: application.unit,
        "Talhões": design.plots.length || null,
        "Área (ha)": area || null,
        Volume: application.unit === "dose/ha" && area ? round(product.doses[application.key] * area) : null,
        Variedades: design.varieties.join(", "),
      })),
  );
}

export function designPlotRows(design: ManejoDesign) {
  return design.plots.map((plot) => ({ Cultura: design.culture, Manejo: design.name, "Núcleo": plot.nucleus, Fazenda: plot.farm, "Talhão": plot.plot, "Área (ha)": plot.area, Variedade: plot.variety, Tecnologia: plot.tech }));
}

// Nome de aba do Excel: até 31 caracteres, sem []:*?/\ e sem repetir.
export function sheetName(name: string, used: Set<string>) {
  const base = name.replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 28) || "Manejo";
  let candidate = base;
  for (let index = 2; used.has(candidate.toLocaleLowerCase("pt-BR")); index += 1) candidate = `${base.slice(0, 26)} ${index}`;
  used.add(candidate.toLocaleLowerCase("pt-BR"));
  return candidate;
}
