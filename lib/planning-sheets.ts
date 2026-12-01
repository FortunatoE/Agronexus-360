// Planilhas de planejamento editadas na aplicação (seção Planejamento):
//   preparo     — atividades de preparo de solo por talhão (hectares)
//   corretivos  — doses de calcário, gesso… por talhão (kg/ha)
//   adubacao    — doses de adubos por talhão e ciclo (kg/ha), com nutrientes
//   aereos      — catálogo de produtos liberados para aplicação aérea
// As três primeiras são uma grade talhão × item ligada à base de Talhões e
// variedades pelo código do talhão. Usado pela tela e pelo servidor.

export type PlotModule = "preparo" | "corretivos" | "adubacao";
export type PlanningModule = PlotModule | "aereos";
export const planningModules: PlanningModule[] = ["preparo", "corretivos", "adubacao", "aereos"];
export const plotModules: PlotModule[] = ["preparo", "corretivos", "adubacao"];

export const moduleInfo: Record<PlanningModule, { title: string; mode: "area" | "dose" | "catalog"; itemName: string; groups: string[] }> = {
  preparo: { title: "Preparo de solo", mode: "area", itemName: "atividade", groups: [] },
  corretivos: { title: "Corretivos de solo", mode: "dose", itemName: "produto", groups: [] },
  adubacao: { title: "Adubação", mode: "dose", itemName: "produto", groups: ["Safra", "Safrinha"] },
  aereos: { title: "Produtos aéreos", mode: "catalog", itemName: "produto", groups: [] },
};

export const nutrientKeys = ["N", "P", "K", "Ca", "S", "B"] as const;
export type Nutrient = (typeof nutrientKeys)[number];
export type Nutrients = Partial<Record<Nutrient, number>>;

// Item da grade: atividade (preparo) ou produto (corretivos, adubação).
// "material" é o nome do produto; o "label" distingue aplicações do mesmo produto.
export type PlanItem = { id: string; label: string; material: string; group: string };
export type PlotPlan = {
  module: PlotModule;
  season: string;
  items: PlanItem[];
  // talhão → item → valor (ha no preparo; kg/ha nos demais)
  values: Record<string, Record<string, number>>;
  // garantias por material (fração: 0,45 = 45%), só na adubação
  nutrients: Record<string, Nutrients>;
};

export const cultures = ["SOJA", "MILHO", "ALGODÃO", "ARROZ"] as const;
export type Culture = (typeof cultures)[number];
export type AerialProduct = {
  id: string;
  name: string;
  active: string;
  className: string;
  formulation: string;
  cultures: Partial<Record<Culture, boolean | null>>;
  caldaMin: number | null;
  caldaMax: number | null;
  notes: string;
};
export type AerialCatalog = { module: "aereos"; products: AerialProduct[] };
export type PlanningDoc = PlotPlan | AerialCatalog;
export type StoredDoc<T extends PlanningDoc = PlanningDoc> = T & { revision: number; updatedBy: string; updatedAt: string };

export class PlanningDocValidationError extends Error {
  name = "PlanningDocValidationError";
}

const clean = (value: unknown, max = 80) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const plain = (value: unknown) => clean(value, 200).normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
export const plotKey = (value: unknown) => clean(value, 30).toUpperCase();
function number(value: unknown): number | null {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const n = typeof value === "number" ? value : Number(String(value).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 1e4) / 1e4 : null;
}
function yesNo(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  const text = plain(value);
  if (text === "SIM" || text === "S" || text === "TRUE") return true;
  if (text === "NAO" || text === "N" || text === "FALSE") return false;
  return null;
}
const slug = (value: string) => plain(value).replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "item";

export function isPlanningModule(value: unknown): value is PlanningModule {
  return planningModules.includes(value as PlanningModule);
}

export function normalizePlotPlan(module: PlotModule, input: unknown): PlotPlan {
  const raw = (input && typeof input === "object" ? input : {}) as Partial<Record<keyof PlotPlan, unknown>>;
  const groups = moduleInfo[module].groups;
  const seen = new Set<string>();
  const items: PlanItem[] = [];
  for (const entry of Array.isArray(raw.items) ? raw.items : []) {
    const item = (entry || {}) as Partial<Record<keyof PlanItem, unknown>>;
    const label = clean(item.label, 60);
    if (!label) continue;
    let id = clean(item.id, 60) || slug(label);
    if (seen.has(id)) {
      if (clean(item.id, 60)) throw new PlanningDocValidationError(`Item repetido: ${label}.`);
      let n = 2;
      while (seen.has(`${id}-${n}`)) n += 1;
      id = `${id}-${n}`;
    }
    seen.add(id);
    const group = clean(item.group, 30);
    items.push({ id, label, material: clean(item.material, 80) || (moduleInfo[module].mode === "dose" ? label : ""), group: groups.length ? (groups.find((g) => plain(g) === plain(group)) ?? groups[0]) : "" });
  }
  if (items.length > 80) throw new PlanningDocValidationError("Limite de 80 itens por planilha.");
  const ids = new Set(items.map((item) => item.id));
  const values: PlotPlan["values"] = {};
  const rawValues = raw.values && typeof raw.values === "object" ? (raw.values as Record<string, unknown>) : {};
  for (const [plotCode, row] of Object.entries(rawValues)) {
    const plot = plotKey(plotCode);
    if (!plot || !row || typeof row !== "object") continue;
    const out: Record<string, number> = {};
    for (const [id, value] of Object.entries(row as Record<string, unknown>)) {
      const n = number(value);
      if (ids.has(id) && n !== null && n > 0) out[id] = n;
    }
    if (Object.keys(out).length) values[plot] = { ...(values[plot] || {}), ...out };
  }
  const nutrients: PlotPlan["nutrients"] = {};
  if (module === "adubacao" && raw.nutrients && typeof raw.nutrients === "object") {
    for (const [material, table] of Object.entries(raw.nutrients as Record<string, unknown>)) {
      const name = clean(material, 80);
      if (!name || !table || typeof table !== "object") continue;
      const out: Nutrients = {};
      for (const key of nutrientKeys) {
        const n = number((table as Record<string, unknown>)[key] ?? (table as Record<string, unknown>)[key.toUpperCase()]);
        if (n !== null && n > 0) out[key] = n > 1 ? Math.round(n * 100) / 1e4 : n; // aceita 45 (%) ou 0,45
      }
      if (Object.keys(out).length) nutrients[name] = out;
    }
  }
  return { module, season: clean(raw.season, 20) || "2026/2027", items, values, nutrients };
}

function calda(value: unknown): [number | null, number | null] {
  if (typeof value === "number") return [value, value];
  const found = String(value ?? "").match(/\d+(?:[.,]\d+)?/g)?.map((n) => Number(n.replace(",", "."))) ?? [];
  if (!found.length) return [null, null];
  return [Math.min(...found), Math.max(...found)];
}

export function normalizeProduct(input: Partial<Record<keyof AerialProduct | "calda", unknown>>, index = 0): AerialProduct {
  const name = clean(input.name, 100);
  const [fromMin, fromMax] = input.calda !== undefined ? calda(input.calda) : [null, null];
  const cultureInput = (input.cultures && typeof input.cultures === "object" ? input.cultures : {}) as Record<string, unknown>;
  const productCultures: AerialProduct["cultures"] = {};
  for (const culture of cultures) productCultures[culture] = yesNo(cultureInput[culture] ?? cultureInput[plain(culture)]);
  let min = input.caldaMin !== undefined ? number(input.caldaMin) : fromMin;
  let max = input.caldaMax !== undefined ? number(input.caldaMax) : fromMax;
  if (min !== null && max !== null && min > max) [min, max] = [max, min];
  return {
    id: clean(input.id, 60) || `${slug(name)}-${index + 1}`,
    name,
    active: clean(input.active, 160),
    className: clean(input.className, 40).toUpperCase(),
    formulation: clean(input.formulation, 12).toUpperCase(),
    cultures: productCultures,
    caldaMin: min,
    caldaMax: max ?? min,
    notes: clean(input.notes, 400),
  };
}

export function normalizeCatalog(input: unknown): AerialCatalog {
  const raw = (input && typeof input === "object" ? input : {}) as { products?: unknown };
  const products = (Array.isArray(raw.products) ? raw.products : []).map((item, index) => normalizeProduct((item || {}) as Record<string, unknown>, index)).filter((item) => item.name);
  const seen = new Set<string>();
  for (const product of products) {
    const key = plain(product.name);
    if (seen.has(key)) throw new PlanningDocValidationError(`Produto repetido: ${product.name}.`);
    seen.add(key);
  }
  const ids = new Set<string>();
  for (const product of products) {
    while (ids.has(product.id)) product.id = `${product.id}-x`;
    ids.add(product.id);
  }
  return { module: "aereos", products: products.sort((a, b) => a.name.localeCompare(b.name, "pt-BR")) };
}

export function normalizePlanningDoc(module: PlanningModule, input: unknown): PlanningDoc {
  return module === "aereos" ? normalizeCatalog(input) : normalizePlotPlan(module, input);
}

// ---------- Grade ligada à base de talhões ----------

type BasePlotLike = { plot: string; nucleus: string; farm: string; area: number; system: string };
export type PlanRow = BasePlotLike & { values: Record<string, number>; inBase: boolean };

// Linhas da grade: todos os talhões da base (com ou sem valores) e, ao final,
// os talhões que têm valores mas não estão mais na base (para corrigir).
export function planRows(plan: PlotPlan, plots: BasePlotLike[]): PlanRow[] {
  const known = new Set<string>();
  const rows: PlanRow[] = plots.map((plot) => {
    const key = plotKey(plot.plot);
    known.add(key);
    return { plot: plot.plot, nucleus: plot.nucleus, farm: plot.farm, area: plot.area, system: plot.system, values: plan.values[key] || {}, inBase: true };
  });
  for (const [plot, values] of Object.entries(plan.values)) {
    if (!known.has(plot)) rows.push({ plot, nucleus: "", farm: "", area: 0, system: "", values, inBase: false });
  }
  return rows;
}

// Total de cada item: hectares (preparo) ou volume em kg (dose × área).
export function itemTotal(plan: PlotPlan, rows: PlanRow[], itemId: string) {
  const mode = moduleInfo[plan.module].mode;
  let area = 0;
  let amount = 0;
  let plots = 0;
  for (const row of rows) {
    const value = row.values[itemId];
    if (!value) continue;
    plots += 1;
    if (mode === "area") {
      area += value;
      amount += value;
    } else {
      area += row.area;
      amount += value * row.area;
    }
  }
  return { plots, area: Math.round(area * 100) / 100, amount: Math.round(amount * 100) / 100 };
}

// Nutrientes aplicados no talhão (kg/ha), pelas doses e garantias dos materiais.
export function nutrientsPerHa(plan: PlotPlan, values: Record<string, number>, group = "") {
  const out: Record<Nutrient, number> = { N: 0, P: 0, K: 0, Ca: 0, S: 0, B: 0 };
  for (const item of plan.items) {
    if (group && item.group !== group) continue;
    const dose = values[item.id];
    const table = plan.nutrients[item.material];
    if (!dose || !table) continue;
    for (const key of nutrientKeys) out[key] += dose * (table[key] || 0);
  }
  for (const key of nutrientKeys) out[key] = Math.round(out[key] * 100) / 100;
  return out;
}

// Resumo por núcleo ou fazenda: área do grupo e total de cada item.
export function summarizePlan(plan: PlotPlan, rows: PlanRow[], by: "nucleus" | "farm") {
  const groups = new Map<string, PlanRow[]>();
  for (const row of rows) {
    if (!row.inBase) continue;
    const key = row[by] || "—";
    groups.set(key, [...(groups.get(key) || []), row]);
  }
  return [...groups.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], "pt-BR"))
    .map(([label, list]) => ({
      label,
      nucleus: list[0].nucleus,
      area: Math.round(list.reduce((sum, row) => sum + row.area, 0) * 100) / 100,
      plots: list.length,
      totals: Object.fromEntries(plan.items.map((item) => [item.id, itemTotal(plan, list, item.id)])),
    }));
}

export function planExportRows(plan: PlotPlan, rows: PlanRow[]) {
  const mode = moduleInfo[plan.module].mode;
  const head = (item: PlanItem) => (item.group ? `${item.group} · ${item.label}` : item.label);
  return rows.map((row) => {
    const out: Record<string, string | number> = { NUCLEO: row.nucleus, FAZENDA: row.farm, TALHAO: row.plot, AREA: row.area, CULTURA: row.system };
    for (const item of plan.items) {
      out[mode === "area" ? `${head(item)} (ha)` : `${head(item)} (kg/ha)`] = row.values[item.id] ?? "";
      if (mode === "dose") out[`${head(item)} · volume (kg)`] = row.values[item.id] ? Math.round(row.values[item.id] * row.area * 100) / 100 : "";
    }
    if (plan.module === "adubacao") for (const [key, value] of Object.entries(nutrientsPerHa(plan, row.values))) out[`${key} (kg/ha)`] = value || "";
    if (!row.inBase) out.OBS = "Talhão fora da base de talhões";
    return out;
  });
}

// ---------- Produtos aéreos ----------

// Ingredientes ativos em ordem e sem diferença de grafia: "B + A" agrupa com "a + b".
export const activeKey = (active: string) =>
  plain(active)
    .split(/\s*\+\s*/)
    .map((part) => part.trim())
    .filter(Boolean)
    .sort()
    .join(" + ");

export function groupByActive(products: AerialProduct[]) {
  const groups = new Map<string, AerialProduct[]>();
  for (const product of products) {
    const key = activeKey(product.active) || "SEM INGREDIENTE ATIVO";
    groups.set(key, [...(groups.get(key) || []), product]);
  }
  return [...groups.entries()]
    .map(([key, list]) => {
      const mins = list.map((p) => p.caldaMin).filter((n): n is number => n !== null);
      const maxs = list.map((p) => p.caldaMax).filter((n): n is number => n !== null);
      const allowed = Object.fromEntries(cultures.map((culture) => [culture, list.some((p) => p.cultures[culture] === true)])) as Record<Culture, boolean>;
      return {
        key,
        active: key === "SEM INGREDIENTE ATIVO" ? "" : list[0].active,
        products: list,
        classes: [...new Set(list.map((p) => p.className).filter(Boolean))],
        allowed,
        caldaMin: mins.length ? Math.min(...mins) : null,
        caldaMax: maxs.length ? Math.max(...maxs) : null,
      };
    })
    .sort((a, b) => (a.active ? 0 : 1) - (b.active ? 0 : 1) || a.key.localeCompare(b.key, "pt-BR"));
}

export const caldaText = (min: number | null, max: number | null) => (min === null ? "" : max === null || max === min ? `${min}` : `${min} a ${max}`);

export function catalogExportRows(catalog: AerialCatalog) {
  return catalog.products.map((p) => ({
    PRODUTO: p.name,
    "INGREDIENTE ATIVO": p.active,
    CLASSE: p.className,
    "FORMULAÇÃO": p.formulation,
    ...Object.fromEntries(cultures.map((culture) => [culture, p.cultures[culture] === null || p.cultures[culture] === undefined ? "" : p.cultures[culture] ? "SIM" : "NÃO"])),
    "VOLUME DE CALDA L/ha": caldaText(p.caldaMin, p.caldaMax),
    "OBSERVAÇÕES": p.notes,
  }));
}

// Indicação aérea de um produto da receita: acha pelo nome (ou pelo início do nome).
export function findAerial(products: AerialProduct[], name: string) {
  const key = plain(name);
  if (!key) return undefined;
  return products.find((p) => plain(p.name) === key) || products.find((p) => plain(p.name).split(/\s*,\s*/).includes(key)) || products.find((p) => key.startsWith(plain(p.name)) || plain(p.name).startsWith(key));
}

// ---------- Log de alterações ----------

const fmt = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");
const nutrientList = (table?: Nutrients) => nutrientKeys.map((key) => table?.[key] || 0).join("|");

export function diffPlanningDoc(before: PlanningDoc | null, after: PlanningDoc): string[] {
  if (after.module === "aereos") {
    if (!before || before.module !== "aereos") return [`Catálogo criado com ${after.products.length} produto(s)`];
    const old = new Map(before.products.map((p) => [plain(p.name), p]));
    const now = new Map(after.products.map((p) => [plain(p.name), p]));
    const lines: string[] = [];
    for (const [key, product] of now) {
      const prev = old.get(key);
      if (!prev) {
        lines.push(`Produto incluído: ${product.name}`);
        continue;
      }
      const changed: string[] = [];
      if (prev.active !== product.active) changed.push(`ativo "${prev.active || "—"}" → "${product.active || "—"}"`);
      if (prev.className !== product.className) changed.push(`classe ${prev.className || "—"} → ${product.className || "—"}`);
      if (prev.formulation !== product.formulation) changed.push(`formulação ${prev.formulation || "—"} → ${product.formulation || "—"}`);
      for (const culture of cultures) if ((prev.cultures[culture] ?? null) !== (product.cultures[culture] ?? null)) changed.push(`${culture.toLowerCase()} ${product.cultures[culture] ? "liberado" : product.cultures[culture] === false ? "não liberado" : "sem informação"}`);
      if (prev.caldaMin !== product.caldaMin || prev.caldaMax !== product.caldaMax) changed.push(`calda ${caldaText(prev.caldaMin, prev.caldaMax) || "—"} → ${caldaText(product.caldaMin, product.caldaMax) || "—"} L/ha`);
      if (prev.notes !== product.notes) changed.push("observações");
      if (changed.length) lines.push(`${product.name}: ${changed.join("; ")}`);
    }
    for (const [key, product] of old) if (!now.has(key)) lines.push(`Produto excluído: ${product.name}`);
    return lines.length ? lines : ["Sem mudanças de conteúdo"];
  }
  const unit = moduleInfo[after.module].mode === "area" ? "ha" : "kg/ha";
  if (!before || before.module === "aereos") return [`Planilha criada com ${after.items.length} item(ns) e ${Object.keys(after.values).length} talhão(ões) com valores`];
  const lines: string[] = [];
  const oldItems = new Map(before.items.map((item) => [item.id, item]));
  const newItems = new Map(after.items.map((item) => [item.id, item]));
  const name = (item: PlanItem) => (item.group ? `${item.label} (${item.group})` : item.label);
  for (const item of after.items) {
    const prev = oldItems.get(item.id);
    if (!prev) lines.push(`Item incluído: ${name(item)}`);
    else if (prev.label !== item.label || prev.material !== item.material || prev.group !== item.group) lines.push(`Item alterado: ${name(prev)} → ${name(item)}${prev.material !== item.material ? ` · material ${item.material}` : ""}`);
  }
  for (const item of before.items) if (!newItems.has(item.id)) lines.push(`Item excluído: ${name(item)}`);
  const plots = [...new Set([...Object.keys(before.values), ...Object.keys(after.values)])].sort();
  const valueLines: string[] = [];
  for (const plot of plots) {
    const a = before.values[plot] || {};
    const b = after.values[plot] || {};
    const changes: string[] = [];
    for (const item of after.items) {
      if (!oldItems.has(item.id)) {
        if (b[item.id]) changes.push(`${name(item)} ${fmt(b[item.id])} ${unit}`);
        continue;
      }
      if ((a[item.id] || 0) !== (b[item.id] || 0)) changes.push(`${name(item)} ${a[item.id] ? fmt(a[item.id]) : "—"} → ${b[item.id] ? fmt(b[item.id]) : "—"} ${unit}`);
    }
    if (changes.length) valueLines.push(`${plot}: ${changes.join("; ")}`);
  }
  lines.push(...valueLines.slice(0, 60));
  if (valueLines.length > 60) lines.push(`… e mais ${valueLines.length - 60} talhão(ões) alterados`);
  const materials = [...new Set([...Object.keys(before.nutrients), ...Object.keys(after.nutrients)])];
  for (const material of materials) if (nutrientList(before.nutrients[material]) !== nutrientList(after.nutrients[material])) lines.push(`Garantias alteradas: ${material}`);
  return lines.length ? lines : ["Sem mudanças de conteúdo"];
}
