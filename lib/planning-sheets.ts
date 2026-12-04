// Planilhas de planejamento editadas na aplicação (seção Planejamento):
//   preparo     — atividades de preparo de solo por talhão (hectares)
//   corretivos  — doses de calcário, gesso… por talhão (kg/ha)
//   adubacao    — doses de adubos por talhão e ciclo (kg/ha), com nutrientes
//   aereos      — catálogo de produtos liberados para aplicação aérea
// As três primeiras são uma grade talhão × item ligada à base de Talhões e
// variedades pelo código do talhão. Usado pela tela e pelo servidor.

import { diffFertSim, normalizeFertSim, type FertSim } from "./fert-sim";
export { compareComposts, comparePrograms } from "./fert-sim";

export type PlotModule = "preparo" | "corretivos" | "adubacao";
export type PlanningModule = PlotModule | "aereos" | "controle";
export const planningModules: PlanningModule[] = ["preparo", "corretivos", "adubacao", "aereos", "controle"];
export const plotModules: PlotModule[] = ["preparo", "corretivos", "adubacao"];

export const moduleInfo: Record<PlanningModule, { title: string; mode: "area" | "dose" | "catalog" | "control"; itemName: string; groups: string[] }> = {
  preparo: { title: "Preparo de solo", mode: "area", itemName: "atividade", groups: [] },
  corretivos: { title: "Corretivos de solo", mode: "dose", itemName: "produto", groups: [] },
  adubacao: { title: "Adubação", mode: "dose", itemName: "produto", groups: ["Safra", "Safrinha"] },
  aereos: { title: "Produtos aéreos", mode: "catalog", itemName: "produto", groups: [] },
  controle: { title: "Controle de adubos e corretivos", mode: "control", itemName: "lançamento", groups: ["Safra", "Safrinha"] },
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
  // simulação de custo (preços, compostos e manejos), só na adubação
  simulation?: FertSim;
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
// Controle de adubos e corretivos: o que já existe para cobrir o planejado.
// Compras vêm dos pedidos SAP importados; passagem e movimentações são lançadas aqui.
export type StockRow = { id: string; nucleus: string; material: string; cycle: string; quantity: number; note: string };
export type MoveRow = { id: string; date: string; material: string; document: string; from: string; to: string; quantity: number; cycle: string; note: string };
export type ControlDoc = {
  module: "controle";
  season: string;
  // nome do material (SAP ou estoque, sem acento) → material do planejamento
  materials: Record<string, string>;
  // centro SAP → núcleo (complementa o cadastro de dimensões)
  centers: Record<string, string>;
  stock: StockRow[];
  movements: MoveRow[];
  // pedidos emitidos antes desta data já estão no estoque de passagem (não somam de novo)
  purchasesFrom: string;
  // pedidos tirados do controle ("pedido/item"), ex.: compra para a safra seguinte
  excluded: string[];
};
export type PlanningDoc = PlotPlan | AerialCatalog | ControlDoc;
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
  const plan: PlotPlan = { module, season: clean(raw.season, 20) || "2026/2027", items, values, nutrients };
  if (module === "adubacao" && raw.simulation && typeof raw.simulation === "object") plan.simulation = normalizeFertSim(raw.simulation);
  return plan;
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
  if (module === "controle") return normalizeControl(input);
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
  if (after.module === "controle") return diffControl(before && before.module === "controle" ? before : null, after);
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
  if (!before || before.module !== after.module) return [`Planilha criada com ${after.items.length} item(ns) e ${Object.keys(after.values).length} talhão(ões) com valores`];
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
  lines.push(...diffFertSim(before.simulation, after.simulation));
  return lines.length ? lines : ["Sem mudanças de conteúdo"];
}

// ---------- Controle de adubos e corretivos ----------

export const materialKey = (value: unknown) => plain(value);
const nucleusKey = (value: unknown) => clean(value, 20).toUpperCase().replace("NC-VER", "NC-AGV");
const cycleOf = (value: unknown) => (/SAFRINHA|ALGOD|MILHO/.test(plain(value)) ? "Safrinha" : "Safra");
function isoDate(value: unknown) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  const text = clean(value, 30);
  const br = text.match(/^(\d{2})[./](\d{2})[./](\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : "";
}

export function normalizeControl(input: unknown): ControlDoc {
  const raw = (input && typeof input === "object" ? input : {}) as Partial<Record<keyof ControlDoc, unknown>>;
  const materials: Record<string, string> = {};
  for (const [from, to] of Object.entries(raw.materials && typeof raw.materials === "object" ? (raw.materials as Record<string, unknown>) : {})) {
    const key = materialKey(from);
    const target = clean(to, 80);
    if (key && target && materialKey(target) !== key) materials[key] = target;
  }
  const centers: Record<string, string> = {};
  for (const [code, nucleus] of Object.entries(raw.centers && typeof raw.centers === "object" ? (raw.centers as Record<string, unknown>) : {})) {
    const key = clean(code, 10).toUpperCase();
    const value = nucleusKey(nucleus);
    if (key && value) centers[key] = value;
  }
  let n = 0;
  const id = (value: unknown, prefix: string) => clean(value, 40) || `${prefix}-${(n += 1)}`;
  const stock: StockRow[] = (Array.isArray(raw.stock) ? raw.stock : []).map((entry) => {
    const row = (entry || {}) as Record<string, unknown>;
    return { id: id(row.id, "p"), nucleus: nucleusKey(row.nucleus), material: clean(row.material, 80), cycle: cycleOf(row.cycle), quantity: number(row.quantity) ?? 0, note: clean(row.note, 200) };
  }).filter((row) => row.material && row.nucleus && row.quantity > 0);
  const movements: MoveRow[] = (Array.isArray(raw.movements) ? raw.movements : []).map((entry) => {
    const row = (entry || {}) as Record<string, unknown>;
    return { id: id(row.id, "m"), date: isoDate(row.date), material: clean(row.material, 80), document: clean(row.document, 40), from: nucleusKey(row.from), to: nucleusKey(row.to), quantity: number(row.quantity) ?? 0, cycle: cycleOf(row.cycle), note: clean(row.note, 200) };
  }).filter((row) => row.material && row.quantity > 0 && (row.from || row.to));
  const ids = new Set<string>();
  for (const row of [...stock, ...movements]) {
    while (ids.has(row.id)) row.id = `${row.id}-x`;
    ids.add(row.id);
  }
  const excluded = [...new Set((Array.isArray(raw.excluded) ? raw.excluded : []).map((value) => clean(value, 40)).filter(Boolean))].sort();
  return { module: "controle", season: clean(raw.season, 20) || "2026/2027", materials, centers, stock, movements, purchasesFrom: isoDate(raw.purchasesFrom), excluded };
}

export const purchaseKey = (line: Pick<PurchaseLine, "doc" | "item">) => `${line.doc}/${line.item}`;
// Situação do pedido no controle: entra, emitido antes do corte (já é passagem) ou excluído.
export function purchaseStatus(control: ControlDoc, line: PurchaseLine): "controle" | "antes do corte" | "excluído" {
  if (control.excluded.includes(purchaseKey(line))) return "excluído";
  if (control.purchasesFrom && line.date && line.date < control.purchasesFrom) return "antes do corte";
  return "controle";
}

// Linha de pedido de compra SAP já filtrada (fertilizantes e corretivos da safra), em kg.
export type PurchaseLine = { doc: string; item: string; date: string; center: string; supplier: string; material: string; quantity: number; delivered: number; balance: number; unit: string; status: string };

const sapNumber = (value: unknown) => {
  if (typeof value === "number") return value;
  const text = String(value ?? "").trim();
  if (!text) return 0;
  const n = Number(text.includes(",") ? text.replace(/\./g, "").replace(",", ".") : /^\d{1,3}(\.\d{3})+$/.test(text) ? text.replace(/\./g, "") : text);
  return Number.isFinite(n) ? n : 0;
};
const field = (row: Record<string, unknown>, ...names: string[]) => {
  const wanted = names.map((name) => plain(name));
  for (const [key, value] of Object.entries(row)) if (wanted.includes(plain(key))) return value;
  return undefined;
};

// Pedidos de compra (relatório SAP) → linhas de fertilizantes/corretivos da safra.
export function purchaseLines(rows: Record<string, unknown>[], season: string): PurchaseLine[] {
  const out: PurchaseLine[] = [];
  for (const row of rows || []) {
    if (!row || typeof row !== "object") continue;
    const group = plain(field(row, "Grp.merc.", "Grupo de mercadorias", "Grp. mercadorias"));
    if (!/FERTIL|CORRETIV/.test(group)) continue;
    const rowSeason = clean(field(row, "Safra"), 20);
    if (rowSeason && rowSeason !== season) continue;
    if (clean(field(row, "Eliminado?", "Eliminado"), 5)) continue;
    const unit = plain(field(row, "UMP", "UM", "Unidade"));
    const factor = unit === "TO" || unit === "TON" || unit === "T" ? 1000 : 1;
    const material = clean(field(row, "Descrição Material", "Descricao Material", "Texto breve"), 80);
    if (!material) continue;
    out.push({
      doc: clean(field(row, "Doc.compra", "Pedido"), 20),
      item: clean(field(row, "Item"), 10),
      date: isoDate(field(row, "Data doc.")),
      center: clean(field(row, "Centro"), 10).toUpperCase(),
      supplier: clean(field(row, "Nome Fornecedor", "Fornecedor"), 60),
      material,
      quantity: sapNumber(field(row, "Qtd.pedido", "Qtd. pedido")) * factor,
      delivered: sapNumber(field(row, "Qtde. Forn", "Qtde. Fornecida", "Qtd. fornecida")) * factor,
      balance: sapNumber(field(row, "Saldo Forn", "Saldo Fornecer", "Saldo a fornecer")) * factor,
      unit: factor === 1000 ? "TO" : unit || "KG",
      status: clean(field(row, "Código de", "Código de liberação", "Status"), 20),
    });
  }
  return out;
}

export type BalanceRow = {
  nucleus: string;
  material: string;
  kind: "Corretivos" | "Adubação" | "Sem planejamento";
  planned: number;
  plannedSafra: number;
  plannedSafrinha: number;
  stock: number;
  moveIn: number;
  moveOut: number;
  ordered: number;
  delivered: number;
  toDeliver: number;
  available: number;
  gap: number;
  demand: number;
  coverage: number | null;
};

// Cultura do talhão em cada ciclo, pelo sistema: "SOJA + ALGODÃO" → safra SOJA, safrinha ALGODÃO.
export function plotCulture(system: string, cycle: string) {
  const parts = String(system || "").split("+").map((part) => clean(part).toLocaleUpperCase("pt-BR")).filter(Boolean);
  if (plain(cycle) === "SAFRINHA") return parts.length > 1 ? parts.slice(1).join(" + ") : "";
  return parts[0] || "";
}
export function systemCultures(plots: BasePlotLike[]) {
  return [...new Set(plots.flatMap((plot) => [plotCulture(plot.system, "Safra"), plotCulture(plot.system, "Safrinha")]).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

// Balanço por núcleo × material: planejado (dose × área da base) contra passagem,
// movimentações e pedidos SAP. Materiais com outro nome passam pelo de-para.
// Filtros: ciclo (planejado, passagem e movimentações; pedidos SAP não têm ciclo) e cultura
// (só o planejado — corretivos contam como safra; passagem, movimentações e pedidos são do núcleo).
export function buildBalance(input: { corretivos?: PlotPlan | null; adubacao?: PlotPlan | null; plots: BasePlotLike[]; control: ControlDoc; purchases: PurchaseLine[]; centers: Record<string, string>; cycle?: string; culture?: string }) {
  const { control } = input;
  const cycleFilter = plain(input.cycle || "");
  const cultureFilter = plain(input.culture || "");
  const itemCycle = (item: PlanItem) => (plain(item.group) === "SAFRINHA" ? "Safrinha" : "Safra");
  const canonical = new Map<string, string>();
  const kinds = new Map<string, BalanceRow["kind"]>();
  for (const plan of [input.corretivos, input.adubacao]) {
    for (const item of plan?.items || []) {
      const name = item.material || item.label;
      const key = materialKey(control.materials[materialKey(name)] || name);
      if (!canonical.has(key)) canonical.set(key, control.materials[materialKey(name)] || name);
      if (!kinds.has(key)) kinds.set(key, plan?.module === "corretivos" ? "Corretivos" : "Adubação");
    }
  }
  const resolve = (name: string) => {
    const target = control.materials[materialKey(name)];
    const key = materialKey(target || name);
    if (!canonical.has(key)) canonical.set(key, target || name);
    return key;
  };
  const centers: Record<string, string> = { ...input.centers, ...control.centers };
  const rows = new Map<string, BalanceRow>();
  const at = (nucleus: string, key: string) => {
    const id = `${nucleus}|${key}`;
    let row = rows.get(id);
    if (!row) {
      row = { nucleus, material: canonical.get(key) || key, kind: kinds.get(key) || "Sem planejamento", planned: 0, plannedSafra: 0, plannedSafrinha: 0, stock: 0, moveIn: 0, moveOut: 0, ordered: 0, delivered: 0, toDeliver: 0, available: 0, gap: 0, demand: 0, coverage: null };
      rows.set(id, row);
    }
    return row;
  };
  const plotByCode = new Map(input.plots.map((plot) => [plotKey(plot.plot), plot]));
  for (const plan of [input.corretivos, input.adubacao]) {
    if (!plan) continue;
    for (const [plotCode, values] of Object.entries(plan.values)) {
      const plot = plotByCode.get(plotCode);
      if (!plot) continue;
      for (const item of plan.items) {
        const dose = values[item.id];
        if (!dose) continue;
        const cycle = itemCycle(item);
        if (cycleFilter && plain(cycle) !== cycleFilter) continue;
        if (cultureFilter && plain(plotCulture(plot.system, cycle)) !== cultureFilter) continue;
        const row = at(nucleusKey(plot.nucleus), resolve(item.material || item.label));
        const kg = dose * plot.area;
        row.planned += kg;
        if (item.group === "Safrinha") row.plannedSafrinha += kg;
        else row.plannedSafra += kg;
      }
    }
  }
  const inCycle = (cycle: string) => !cycleFilter || plain(cycle || "Safra") === cycleFilter;
  for (const stock of control.stock) if (inCycle(stock.cycle)) at(stock.nucleus, resolve(stock.material)).stock += stock.quantity;
  for (const move of control.movements) {
    if (!inCycle(move.cycle)) continue;
    const key = resolve(move.material);
    if (move.from) at(move.from, key).moveOut += move.quantity;
    if (move.to) at(move.to, key).moveIn += move.quantity;
  }
  const unlinkedCenters = new Map<string, number>();
  const unplannedMaterials = new Map<string, number>();
  const skipped = { beforeCutoff: 0, excluded: 0 };
  for (const line of input.purchases) {
    const status = purchaseStatus(control, line);
    if (status === "antes do corte") skipped.beforeCutoff += 1;
    if (status === "excluído") skipped.excluded += 1;
    if (status !== "controle") continue;
    const nucleus = centers[line.center];
    if (!nucleus) {
      const code = line.center || "(vazio)";
      unlinkedCenters.set(code, (unlinkedCenters.get(code) || 0) + line.quantity);
      continue;
    }
    const key = resolve(line.material);
    if (!kinds.has(key)) unplannedMaterials.set(line.material, (unplannedMaterials.get(line.material) || 0) + line.quantity);
    const row = at(nucleusKey(nucleus), key);
    row.ordered += line.quantity;
    row.delivered += line.delivered;
    row.toDeliver += line.balance;
  }
  const round = (value: number) => Math.round(value * 100) / 100;
  const list: BalanceRow[] = [...rows.values()].map((row) => {
    const available = row.stock + row.moveIn - row.moveOut + row.ordered;
    const gap = row.planned - available;
    return {
      ...row,
      planned: round(row.planned), plannedSafra: round(row.plannedSafra), plannedSafrinha: round(row.plannedSafrinha),
      stock: round(row.stock), moveIn: round(row.moveIn), moveOut: round(row.moveOut), ordered: round(row.ordered), delivered: round(row.delivered), toDeliver: round(row.toDeliver),
      available: round(available), gap: round(gap), demand: round(Math.max(0, gap)), coverage: row.planned ? Math.round((available / row.planned) * 1000) / 10 : null,
    };
  });
  list.sort((a, b) => a.material.localeCompare(b.material, "pt-BR") || a.nucleus.localeCompare(b.nucleus, "pt-BR"));
  return {
    rows: list,
    skipped,
    unlinkedCenters: [...unlinkedCenters.entries()].map(([center, quantity]) => ({ center, quantity: round(quantity) })),
    unplannedMaterials: [...unplannedMaterials.entries()].map(([material, quantity]) => ({ material, quantity: round(quantity) })).sort((a, b) => b.quantity - a.quantity),
    plannedMaterials: [...kinds.keys()].map((key) => canonical.get(key) || key).sort((a, b) => a.localeCompare(b, "pt-BR")),
  };
}

function diffControl(before: ControlDoc | null, after: ControlDoc): string[] {
  if (!before) return [`Controle criado com ${after.stock.length} linha(s) de passagem e ${after.movements.length} movimentação(ões)`];
  const lines: string[] = [];
  const kg = (value: number) => `${fmt(value)} kg`;
  const stockLabel = (row: StockRow) => `${row.nucleus} · ${row.material} (${row.cycle})`;
  const moveLabel = (row: MoveRow) => `${row.material} ${row.from || "—"} → ${row.to || "—"}${row.document ? ` nota ${row.document}` : ""}`;
  const oldStock = new Map(before.stock.map((row) => [row.id, row]));
  const newStock = new Map(after.stock.map((row) => [row.id, row]));
  for (const row of after.stock) {
    const prev = oldStock.get(row.id);
    if (!prev) lines.push(`Passagem incluída: ${stockLabel(row)} ${kg(row.quantity)}`);
    else if (prev.quantity !== row.quantity || stockLabel(prev) !== stockLabel(row) || prev.note !== row.note) lines.push(`Passagem alterada: ${stockLabel(prev)} ${kg(prev.quantity)} → ${stockLabel(row)} ${kg(row.quantity)}`);
  }
  for (const row of before.stock) if (!newStock.has(row.id)) lines.push(`Passagem excluída: ${stockLabel(row)} ${kg(row.quantity)}`);
  const oldMoves = new Map(before.movements.map((row) => [row.id, row]));
  const newMoves = new Map(after.movements.map((row) => [row.id, row]));
  for (const row of after.movements) {
    const prev = oldMoves.get(row.id);
    if (!prev) lines.push(`Movimentação incluída: ${moveLabel(row)} ${kg(row.quantity)}`);
    else if (JSON.stringify(prev) !== JSON.stringify(row)) lines.push(`Movimentação alterada: ${moveLabel(prev)} ${kg(prev.quantity)} → ${moveLabel(row)} ${kg(row.quantity)}`);
  }
  for (const row of before.movements) if (!newMoves.has(row.id)) lines.push(`Movimentação excluída: ${moveLabel(row)} ${kg(row.quantity)}`);
  for (const key of new Set([...Object.keys(before.materials), ...Object.keys(after.materials)])) {
    if (before.materials[key] !== after.materials[key]) lines.push(after.materials[key] ? `De-para: ${key} → ${after.materials[key]}` : `De-para removido: ${key}`);
  }
  for (const key of new Set([...Object.keys(before.centers), ...Object.keys(after.centers)])) {
    if (before.centers[key] !== after.centers[key]) lines.push(after.centers[key] ? `Centro ${key} → ${after.centers[key]}` : `Centro removido: ${key}`);
  }
  if (before.purchasesFrom !== after.purchasesFrom) lines.push(`Data de corte dos pedidos: ${before.purchasesFrom || "—"} → ${after.purchasesFrom || "—"}`);
  for (const key of after.excluded) if (!before.excluded.includes(key)) lines.push(`Pedido ${key} tirado do controle`);
  for (const key of before.excluded) if (!after.excluded.includes(key)) lines.push(`Pedido ${key} voltou ao controle`);
  return lines.length ? lines : ["Sem mudanças de conteúdo"];
}
