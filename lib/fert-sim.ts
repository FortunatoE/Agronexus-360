// Simulação de custo da adubação (planilha "SIMULAÇÃO AJUSTE PRODUÇÃO - COMPOSTO ORGÂNICO"):
//  - preços e garantias dos produtos (dólar, frete);
//  - formulações de composto orgânico: custo da tonelada (matérias-primas + operação + biológicos),
//    nutrientes por hectare e quanto custaria entregar os mesmos nutrientes com adubo mineral;
//  - manejos completos (safra + safrinha): custo por hectare e pontos de nutriente, comparados a um
//    manejo de referência. Déficit de nutriente é coberto com a fonte mineral escolhida e entra no
//    "custo ajustado", para que um manejo não pareça mais barato só por entregar menos nutriente.
// Usado pela tela e pelo servidor (fica dentro do documento de Adubação).

export const simNutrients = ["N", "P", "K", "Ca", "S", "B"] as const;
export type SimNutrient = (typeof simNutrients)[number];
export type Guarantee = Partial<Record<SimNutrient, number>>; // fração: 0,45 = 45%
export type Cycle = "safra" | "safrinha";
export const cycles: Cycle[] = ["safra", "safrinha"];
export const cycleLabel: Record<Cycle, string> = { safra: "Safra", safrinha: "Safrinha" };

export type SimProduct = { id: string; name: string; currency: "BRL" | "USD"; price: number; freight: number; guarantee: Guarantee };
export type CompostItem = { id: string; material: string; price: number; share: number; guarantee: Guarantee };
export type Compost = { id: string; name: string; items: CompostItem[]; operational: number; biological: number; dose: number };
export type ProgramLine = { id: string; product: string; dose: number };
export type Program = { id: string; name: string; note: string; lines: Record<Cycle, ProgramLine[]>; extra: Record<Cycle, number> };
export type FertSim = {
  dollar: number;
  products: SimProduct[];
  composts: Compost[];
  programs: Program[];
  reference: string; // id do manejo de referência
  sources: Partial<Record<SimNutrient, string>>; // produto usado para cobrir déficit e valorar nutriente
};

export const compostPrefix = "COMPOSTO: ";

const clean = (value: unknown, max = 80) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const plain = (value: unknown) => clean(value, 200).normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
const round = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;
function num(value: unknown): number {
  if (value === null || value === undefined || String(value).trim() === "") return 0;
  const n = typeof value === "number" ? value : Number(String(value).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 1e6) / 1e6 : 0;
}
const fraction = (value: unknown) => {
  const n = num(value);
  return n > 1 ? n / 100 : n; // aceita 45 (%) ou 0,45
};
function guarantee(input: unknown): Guarantee {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out: Guarantee = {};
  for (const key of simNutrients) {
    // garantia: 1 ou mais é % (nenhum adubo tem 100% de um nutriente); abaixo de 1 é fração
    const value = num(raw[key] ?? raw[key.toUpperCase()]);
    const n = value >= 1 ? value / 100 : value;
    if (n > 0) out[key] = n;
  }
  return out;
}
const list = (value: unknown, max: number) => (Array.isArray(value) ? value.slice(0, max) : []);
const id = (value: unknown, fallback: string) => clean(value, 40) || fallback;

export function normalizeFertSim(input: unknown): FertSim {
  const raw = (input && typeof input === "object" ? input : {}) as Partial<Record<keyof FertSim, unknown>>;
  const products = list(raw.products, 200).map((entry, index) => {
    const p = (entry || {}) as Record<string, unknown>;
    return { id: id(p.id, `p${index + 1}`), name: clean(p.name), currency: p.currency === "USD" ? "USD" : "BRL", price: num(p.price), freight: num(p.freight), guarantee: guarantee(p.guarantee) } as SimProduct;
  }).filter((p) => p.name);
  const composts = list(raw.composts, 40).map((entry, index) => {
    const c = (entry || {}) as Record<string, unknown>;
    return {
      id: id(c.id, `c${index + 1}`),
      name: clean(c.name, 60),
      items: list(c.items, 30).map((item, i) => {
        const it = (item || {}) as Record<string, unknown>;
        return { id: id(it.id, `i${i + 1}`), material: clean(it.material), price: num(it.price), share: fraction(it.share), guarantee: guarantee(it.guarantee) };
      }).filter((it) => it.material),
      operational: num(c.operational),
      biological: num(c.biological),
      dose: num(c.dose),
    };
  }).filter((c) => c.name);
  const programs = list(raw.programs, 40).map((entry, index) => {
    const p = (entry || {}) as Record<string, unknown>;
    const lines = (p.lines && typeof p.lines === "object" ? p.lines : {}) as Record<string, unknown>;
    const extra = (p.extra && typeof p.extra === "object" ? p.extra : {}) as Record<string, unknown>;
    return {
      id: id(p.id, `m${index + 1}`),
      name: clean(p.name, 80),
      note: clean(p.note, 200),
      lines: Object.fromEntries(cycles.map((cycle) => [cycle, list(lines[cycle], 30).map((line, i) => {
        const l = (line || {}) as Record<string, unknown>;
        return { id: id(l.id, `${cycle}-${i + 1}`), product: clean(l.product), dose: num(l.dose) };
      }).filter((l) => l.product)])) as Record<Cycle, ProgramLine[]>,
      extra: { safra: num(extra.safra), safrinha: num(extra.safrinha) },
    };
  }).filter((p) => p.name);
  const sourcesRaw = (raw.sources && typeof raw.sources === "object" ? raw.sources : {}) as Record<string, unknown>;
  const sources: FertSim["sources"] = {};
  for (const key of simNutrients) if (clean(sourcesRaw[key])) sources[key] = clean(sourcesRaw[key]);
  const reference = clean(raw.reference, 40);
  return { dollar: num(raw.dollar) || 5, products, composts, programs, reference: programs.some((p) => p.id === reference) ? reference : programs[0]?.id || "", sources };
}

// ---------- Cálculos ----------

// Preço da tonelada em reais, com frete (o frete é lançado em reais).
export const productTon = (product: SimProduct, dollar: number) => round((product.currency === "USD" ? product.price * dollar : product.price) + product.freight);

const zero = () => Object.fromEntries(simNutrients.map((key) => [key, 0])) as Record<SimNutrient, number>;
export const mainNutrients: SimNutrient[] = ["N", "P", "K"];

export function findProduct(sim: FertSim, name: string) {
  const key = plain(name);
  return sim.products.find((p) => plain(p.name) === key);
}

// Custo (R$/ha) de entregar `kg` de um nutriente com a fonte mineral configurada.
export function sourceCost(sim: FertSim, nutrient: SimNutrient, kg: number): number | null {
  if (kg <= 0) return 0;
  const name = sim.sources[nutrient];
  const product = name ? findProduct(sim, name) : undefined;
  const g = product?.guarantee[nutrient] || 0;
  if (!product || !g) return null;
  return round((kg / g / 1000) * productTon(product, sim.dollar));
}

export type CompostResult = {
  compost: Compost;
  share: number; // soma das participações (deve dar 100%)
  materialsTon: number;
  costTon: number;
  content: Record<SimNutrient, number>; // fração no composto pronto
  perHa: Record<SimNutrient, number>; // kg/ha na dose
  costHa: number;
  mineralHa: number | null; // custo de entregar o mesmo N, P e K com as fontes minerais
  savingHa: number | null; // mineral − composto (positivo = composto compensa)
  savingPct: number | null;
  costPerPoint: number | null; // R$ por kg de N+P+K
  missingSources: SimNutrient[];
  rank: number;
};

export function compostResult(sim: FertSim, compost: Compost): CompostResult {
  const content = zero();
  let materialsTon = 0;
  let share = 0;
  for (const item of compost.items) {
    share += item.share;
    materialsTon += item.share * item.price;
    for (const key of simNutrients) content[key] += item.share * (item.guarantee[key] || 0);
  }
  const costTon = round(materialsTon + compost.operational + compost.biological);
  const perHa = zero();
  for (const key of simNutrients) {
    content[key] = round(content[key], 6);
    perHa[key] = round(compost.dose * content[key]);
  }
  const costHa = round((compost.dose / 1000) * costTon);
  const missingSources: SimNutrient[] = [];
  let mineral = 0;
  for (const key of mainNutrients) {
    const cost = sourceCost(sim, key, perHa[key]);
    if (cost === null) missingSources.push(key);
    else mineral += cost;
  }
  const mineralHa = missingSources.length ? null : round(mineral);
  const points = perHa.N + perHa.P + perHa.K;
  return {
    compost,
    share: round(share, 4),
    materialsTon: round(materialsTon),
    costTon,
    content,
    perHa,
    costHa,
    mineralHa,
    savingHa: mineralHa === null ? null : round(mineralHa - costHa),
    savingPct: mineralHa ? round(((mineralHa - costHa) / mineralHa) * 100, 1) : null,
    costPerPoint: points ? round(costHa / points) : null,
    missingSources,
    rank: 0,
  };
}

// Formulações em ordem do que mais compensa: maior economia (%) frente a comprar os mesmos
// N, P e K em adubo mineral — não depende da dose; empate (ou sem fonte) pelo R$ por ponto.
export function compareComposts(sim: FertSim): CompostResult[] {
  const rows = sim.composts.map((compost) => compostResult(sim, compost));
  const sorted = [...rows].sort((a, b) => (b.savingPct ?? -Infinity) - (a.savingPct ?? -Infinity) || (a.costPerPoint ?? Infinity) - (b.costPerPoint ?? Infinity));
  sorted.forEach((row, index) => (row.rank = index + 1));
  return sorted;
}

// Produto que um manejo pode usar: produto da tabela ou composto ("COMPOSTO: nome").
export type Resolved = { name: string; tonBRL: number; guarantee: Guarantee } | null;
export function resolveProduct(sim: FertSim, name: string): Resolved {
  if (plain(name).startsWith(plain(compostPrefix).trim())) {
    const key = plain(name.slice(name.indexOf(":") + 1));
    const compost = sim.composts.find((c) => plain(c.name) === key);
    if (!compost) return null;
    const result = compostResult(sim, compost);
    return { name, tonBRL: result.costTon, guarantee: Object.fromEntries(simNutrients.map((k) => [k, result.content[k]])) };
  }
  const product = findProduct(sim, name);
  return product ? { name: product.name, tonBRL: productTon(product, sim.dollar), guarantee: product.guarantee } : null;
}

export type LineResult = { line: ProgramLine; found: boolean; tonBRL: number; costHa: number; nutrients: Record<SimNutrient, number> };
export type CycleResult = { lines: LineResult[]; extra: number; costHa: number; nutrients: Record<SimNutrient, number>; missing: string[] };

export function cycleResult(sim: FertSim, program: Program, cycle: Cycle): CycleResult {
  const nutrients = zero();
  const missing: string[] = [];
  let cost = program.extra[cycle] || 0;
  const lines = program.lines[cycle].map((line) => {
    const product = resolveProduct(sim, line.product);
    const out = zero();
    if (!product) missing.push(line.product);
    for (const key of simNutrients) {
      out[key] = round(line.dose * (product?.guarantee[key] || 0));
      nutrients[key] += out[key];
    }
    const costHa = product ? round((line.dose / 1000) * product.tonBRL) : 0;
    cost += costHa;
    return { line, found: Boolean(product), tonBRL: product?.tonBRL || 0, costHa, nutrients: out };
  });
  for (const key of simNutrients) nutrients[key] = round(nutrients[key]);
  return { lines, extra: program.extra[cycle] || 0, costHa: round(cost), nutrients, missing };
}

export type Scope = "sistema" | Cycle;
export const scopeLabel: Record<Scope, string> = { sistema: "Sistema (safra + safrinha)", safra: "Só safra", safrinha: "Só safrinha" };

export function scopeResult(sim: FertSim, program: Program, scope: Scope) {
  const parts = (scope === "sistema" ? cycles : [scope]).map((cycle) => cycleResult(sim, program, cycle));
  const nutrients = zero();
  for (const part of parts) for (const key of simNutrients) nutrients[key] = round(nutrients[key] + part.nutrients[key]);
  return { costHa: round(parts.reduce((sum, part) => sum + part.costHa, 0)), nutrients, missing: [...new Set(parts.flatMap((part) => part.missing))] };
}

export type ProgramComparison = {
  program: Program;
  costHa: number;
  nutrients: Record<SimNutrient, number>;
  deficit: Partial<Record<SimNutrient, number>>; // kg/ha abaixo da referência
  surplus: Partial<Record<SimNutrient, number>>;
  deficitCost: number; // R$/ha para cobrir o déficit com as fontes minerais
  uncovered: SimNutrient[]; // déficit sem fonte mineral configurada
  adjustedCost: number;
  costPerPoint: number | null;
  missing: string[];
  isReference: boolean;
  rank: number;
  vsReference: number | null; // custo ajustado − custo da referência (negativo = mais barato)
  vsReferencePct: number | null;
};

// Compara os manejos no escopo: déficit frente à referência, coberto pela fonte mineral,
// e ordem pelo custo ajustado (custo + déficit coberto).
export function comparePrograms(sim: FertSim, scope: Scope): ProgramComparison[] {
  const reference = sim.programs.find((p) => p.id === sim.reference);
  const ref = reference ? scopeResult(sim, reference, scope) : null;
  const rows: ProgramComparison[] = sim.programs.map((program) => {
    const result = scopeResult(sim, program, scope);
    const deficit: ProgramComparison["deficit"] = {};
    const surplus: ProgramComparison["surplus"] = {};
    const uncovered: SimNutrient[] = [];
    let deficitCost = 0;
    if (ref) {
      for (const key of simNutrients) {
        const diff = round(result.nutrients[key] - ref.nutrients[key]);
        if (diff < -0.5) {
          deficit[key] = -diff;
          const cost = sourceCost(sim, key, -diff);
          if (cost === null) uncovered.push(key);
          else deficitCost += cost;
        } else if (diff > 0.5) surplus[key] = diff;
      }
    }
    const points = result.nutrients.N + result.nutrients.P + result.nutrients.K;
    return {
      program,
      costHa: result.costHa,
      nutrients: result.nutrients,
      deficit,
      surplus,
      deficitCost: round(deficitCost),
      uncovered,
      adjustedCost: round(result.costHa + deficitCost),
      costPerPoint: points ? round(result.costHa / points) : null,
      missing: result.missing,
      isReference: program.id === reference?.id,
      rank: 0,
      vsReference: null,
      vsReferencePct: null,
    };
  });
  const refRow = rows.find((row) => row.isReference);
  for (const row of rows) {
    if (refRow && refRow.costHa) {
      row.vsReference = round(row.adjustedCost - refRow.costHa);
      row.vsReferencePct = round((row.vsReference / refRow.costHa) * 100, 1);
    }
  }
  const sorted = [...rows].sort((a, b) => a.adjustedCost - b.adjustedCost || a.program.name.localeCompare(b.program.name, "pt-BR"));
  sorted.forEach((row, index) => (row.rank = index + 1));
  return sorted;
}

// ---------- Log ----------

export function diffFertSim(before: FertSim | undefined, after: FertSim | undefined): string[] {
  if (!after) return [];
  if (!before) return [`Simulação de custo criada com ${after.products.length} produto(s), ${after.composts.length} composto(s) e ${after.programs.length} manejo(s)`];
  const lines: string[] = [];
  if (before.dollar !== after.dollar) lines.push(`Simulação: dólar ${before.dollar} → ${after.dollar}`);
  const section = <T extends { name: string }>(label: string, a: T[], b: T[]) => {
    const old = new Map(a.map((item) => [plain(item.name), item]));
    const now = new Map(b.map((item) => [plain(item.name), item]));
    for (const [key, item] of now) {
      const prev = old.get(key);
      if (!prev) lines.push(`Simulação: ${label} incluído: ${item.name}`);
      else if (JSON.stringify(prev) !== JSON.stringify(item)) lines.push(`Simulação: ${label} alterado: ${item.name}`);
    }
    for (const [key, item] of old) if (!now.has(key)) lines.push(`Simulação: ${label} excluído: ${item.name}`);
  };
  section("produto", before.products, after.products);
  section("composto", before.composts, after.composts);
  section("manejo", before.programs, after.programs);
  if (before.reference !== after.reference) lines.push("Simulação: manejo de referência alterado");
  if (JSON.stringify(before.sources) !== JSON.stringify(after.sources)) lines.push("Simulação: fontes minerais alteradas");
  return lines;
}
