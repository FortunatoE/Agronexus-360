// Sementes da base de talhões e variedades: cotações, fechamentos e sobras
// (editados na tela, carga inicial pela planilha "GERAL - Base planejamento
// variedades") e a distribuição em bags calculada a partir dos talhões.
// Usado pela tela e pelo servidor (validação ao salvar).

export type SeedQuote = {
  id: string;
  culture: string; // SOJA, ALGODÃO ou MILHO; vazio = pelo catálogo
  variety: string;
  supplier: string;
  status: string;
  seedsPerMeter: number | null;
  seedsPerBag: number;
  currency: string; // BRL ou USD: vale para o valor do bag e o frete
  bagPrice: number | null;
  freight: string; // CIF ou FOB
  freightPerBag: number | null;
  dueDate: string;
  pickup: string;
  note: string;
};

export type SeedClosing = {
  id: string;
  culture: string;
  supplier: string;
  order: string;
  nucleus: string;
  variety: string;
  bags: number;
  delivered: number | null;
  seedsPerBag: number;
  bagPrice: number | null;
  freight: string;
  dueDate: string;
  delivery: string;
  pickup: string;
  seller: string;
  sellerPhone: string;
  farm: string;
  seedsPerMeter: number | null; // vazio = pelo catálogo
};

// Sobra informada pela fazenda. Hectares e bags saem do peso: sementes/kg = 1.000.000 / PMS (g).
export type SeedLeftover = {
  id: string;
  nucleus: string;
  variety: string;
  kg: number | null;
  seedsPerMeter: number | null;
  thousandSeedWeight: number;
  status: string;
  note: string;
};

// Espaçamento entre linhas (m) por cultura, configurável na aba Sementes.
export type SeedSpacing = Record<string, number>;
// Sementes por embalagem padrão (bag da soja, saco do algodão e do milho), também na aba Premissas.
export type SeedPackaging = Record<string, number>;
// Culturas em que a área de semente própria (SEM. BE do talhão) sai do que precisa ser comprado.
export type SeedOwnSeed = Record<string, boolean>;
export const defaultOwnSeed: SeedOwnSeed = { SOJA: false, ALGODÃO: true, MILHO: false };
export type SeedData = { seedQuotes: SeedQuote[]; seedClosings: SeedClosing[]; seedLeftovers: SeedLeftover[]; seedSpacing: SeedSpacing; seedPackaging: SeedPackaging; seedOwnSeed: SeedOwnSeed };

// Espaçamento entre linhas (m) e sementes por bag padrão de cada cultura.
// Milho não usa espaçamento: a taxa já é população (sementes/ha).
// Milho é calculado pela população por hectare: o espaçamento dele fica só como referência.
export const rowSpacing: Record<string, number> = { SOJA: 0.45, ALGODÃO: 0.9, MILHO: 0.5 };
export const defaultSeedsPerBag: Record<string, number> = { SOJA: 5_000_000, ALGODÃO: 200_000, MILHO: 60_000 };
export const seedCultures = ["SOJA", "ALGODÃO", "MILHO"];
export const defaultThousandSeedWeight = 170;

const clean = (value: unknown, max = 80) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
export const plainName = (value: unknown) => clean(value).normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
function number(value: unknown): number | null {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const n = typeof value === "number" ? value : Number(String(value).replace(/\s/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 1e4) / 1e4 : null;
}
function date(value: unknown) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  const text = clean(value, 30);
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return br ? `${br[3]}-${br[2].padStart(2, "0")}-${br[1].padStart(2, "0")}` : "";
}
// "5MM" → 5.000.000; "200K" → 200.000.
export function seedsPerBagOf(value: unknown, fallback = defaultSeedsPerBag.SOJA) {
  const direct = number(value);
  if (direct && direct >= 1000) return direct;
  const text = plainName(value).replace(",", ".");
  const match = text.match(/^(\d+(?:\.\d+)?)\s*(MM|M|K)$/);
  if (!match) return fallback;
  return Number(match[1]) * (match[2] === "K" ? 1_000 : 1_000_000);
}
export const cultureOf = (value: unknown) => {
  const text = plainName(value);
  return text.startsWith("ALG") ? "ALGODÃO" : text.startsWith("MILHO") ? "MILHO" : text.startsWith("SOJA") ? "SOJA" : "";
};
export const quoteCurrencies = ["BRL", "USD"] as const;
const currencyOf = (value: unknown) => (/^(USD|US|DOL)/.test(plainName(value).replace(/[^A-Z]/g, "")) ? "USD" : "BRL");
const freightOf = (value: unknown) => (plainName(value).startsWith("FOB") ? "FOB" : plainName(value).startsWith("CIF") ? "CIF" : "");

export function normalizeQuote(input: Partial<Record<keyof SeedQuote, unknown>>, index = 0): SeedQuote {
  return {
    id: clean(input.id, 60) || `cotacao-${index}`,
    culture: cultureOf(input.culture),
    variety: clean(input.variety),
    supplier: clean(input.supplier, 60),
    status: clean(input.status, 30).toLocaleUpperCase("pt-BR"),
    seedsPerMeter: number(input.seedsPerMeter) || null,
    seedsPerBag: seedsPerBagOf(input.seedsPerBag, defaultSeedsPerBag[cultureOf(input.culture) || "SOJA"]),
    currency: currencyOf(input.currency),
    bagPrice: number(input.bagPrice) || null,
    freight: freightOf(input.freight),
    freightPerBag: number(input.freightPerBag),
    dueDate: date(input.dueDate),
    pickup: clean(input.pickup, 60),
    note: clean(input.note, 160),
  };
}

export function normalizeClosing(input: Partial<Record<keyof SeedClosing, unknown>>, index = 0): SeedClosing {
  return {
    id: clean(input.id, 60) || `fechamento-${index}`,
    culture: cultureOf(input.culture),
    supplier: clean(input.supplier, 60),
    order: clean(input.order, 20),
    nucleus: clean(input.nucleus, 40),
    variety: clean(input.variety),
    bags: number(input.bags) ?? 0,
    delivered: number(input.delivered),
    seedsPerBag: seedsPerBagOf(input.seedsPerBag, defaultSeedsPerBag[cultureOf(input.culture) || "SOJA"]),
    bagPrice: number(input.bagPrice) || null,
    freight: freightOf(input.freight),
    dueDate: date(input.dueDate),
    delivery: clean(input.delivery, 40),
    pickup: clean(input.pickup, 60),
    seller: clean(input.seller, 60),
    sellerPhone: clean(input.sellerPhone, 30),
    farm: clean(input.farm, 60),
    seedsPerMeter: number(input.seedsPerMeter) || null,
  };
}

export function normalizeLeftover(input: Partial<Record<keyof SeedLeftover, unknown>>, index = 0): SeedLeftover {
  return {
    id: clean(input.id, 60) || `sobra-${index}`,
    nucleus: clean(input.nucleus, 40),
    variety: clean(input.variety),
    kg: number(input.kg),
    seedsPerMeter: number(input.seedsPerMeter) || null,
    thousandSeedWeight: number(input.thousandSeedWeight) || defaultThousandSeedWeight,
    status: clean(input.status, 40),
    note: clean(input.note, 160),
  };
}

const uniqueIds = <T extends { id: string }>(items: T[]) => {
  const ids = new Set<string>();
  for (const item of items) {
    while (ids.has(item.id)) item.id = `${item.id}_`;
    ids.add(item.id);
  }
  return items;
};

export function normalizeSpacing(value: unknown): SeedSpacing {
  const input = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return Object.fromEntries(Object.entries(rowSpacing).map(([culture, fallback]) => {
    const meters = number(input[culture]);
    return [culture, meters !== null && meters >= 0.1 && meters <= 3 ? meters : fallback];
  }));
}

export function normalizePackaging(value: unknown): SeedPackaging {
  const input = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return Object.fromEntries(Object.entries(defaultSeedsPerBag).map(([culture, fallback]) => {
    const seeds = seedsPerBagOf(input[culture], 0);
    return [culture, seeds >= 1_000 && seeds <= 100_000_000 ? seeds : fallback];
  }));
}

export function normalizeOwnSeed(value: unknown): SeedOwnSeed {
  const input = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return Object.fromEntries(Object.entries(defaultOwnSeed).map(([culture, fallback]) => [culture, typeof input[culture] === "boolean" ? (input[culture] as boolean) : fallback]));
}

export function normalizeSeedData(value: Partial<SeedData>): SeedData {
  const list = (items: unknown, max: number) => (Array.isArray(items) ? items.slice(0, max) : []);
  return {
    seedQuotes: uniqueIds(list(value.seedQuotes, 2000).map((item, index) => normalizeQuote(item as Partial<Record<keyof SeedQuote, unknown>>, index)).filter((item) => item.variety && item.supplier)),
    seedClosings: uniqueIds(list(value.seedClosings, 3000).map((item, index) => normalizeClosing(item as Partial<Record<keyof SeedClosing, unknown>>, index)).filter((item) => item.variety && item.bags > 0)),
    seedSpacing: normalizeSpacing(value.seedSpacing),
    seedPackaging: normalizePackaging(value.seedPackaging),
    seedOwnSeed: normalizeOwnSeed(value.seedOwnSeed),
    seedLeftovers: uniqueIds(list(value.seedLeftovers, 1000).map((item, index) => normalizeLeftover(item as Partial<Record<keyof SeedLeftover, unknown>>, index)).filter((item) => item.variety || item.nucleus)),
  };
}

// ---------------------------------------------------------------- cálculos

const round = (value: number) => Math.round(value * 100) / 100;

const spacingOf = (spacing: SeedSpacing, culture: string) => spacing[culture] ?? rowSpacing[culture] ?? rowSpacing.SOJA;
export const seedsPerHectare = (rate: number | null | undefined, culture = "SOJA", spacing: SeedSpacing = rowSpacing) =>
  !rate ? 0 : culture === "MILHO" ? rate : (rate / spacingOf(spacing, culture)) * 10_000;

type PlotLike = { nucleus: string; area: number; system: string; soy: string; safrinha: string; seedsPerMeter: number | null; population: number | null; ownSeed: boolean };
type VarietyLike = { name: string; nameBJ: string; culture: string; seedsPerMeter: number | null };

// Variedades com área planejada na base (cultura | nome padrão), para marcar cotações sem planejamento.
export function plannedVarietyKeys(distribution: DistributionRow[], varieties: VarietyLike[]) {
  return new Set(distribution.filter((row) => row.area > 0).map((row) => varietyKey(varieties, row.culture, row.variety)));
}
export const varietyKey = (varieties: VarietyLike[], culture: string, variety: string) => `${culture}|${plainName(canonicalVariety(varieties, variety))}`;

// Nome padrão da variedade (catálogo), aceitando o nome BJ.
export function canonicalVariety(varieties: VarietyLike[], name: string) {
  const key = plainName(name);
  return varieties.find((variety) => plainName(variety.name) === key || (variety.nameBJ && plainName(variety.nameBJ) === key))?.name || clean(name);
}
export const catalogEntry = (varieties: VarietyLike[], name: string) => {
  const key = plainName(canonicalVariety(varieties, name));
  return varieties.find((variety) => plainName(variety.name) === key);
};
const cultureOfVariety = (varieties: VarietyLike[], name: string) => cultureOf(catalogEntry(varieties, name)?.culture) || "SOJA";

export type DistributionRow = {
  culture: string;
  variety: string;
  nucleus: string;
  area: number;
  ownSeedArea: number;
  seedsPerMeter: number | null;
  seedsPerBag: number;
  bags: number;
  bagsToBuy: number;
};

// Bags por variedade e núcleo: área × sementes/ha ÷ sementes por bag.
// Soja usa o sem/m do talhão (ou do catálogo); algodão usa o catálogo e
// desconta a área de semente própria (SEM. BE) do que precisa ser comprado;
// milho usa a população do talhão (ou do catálogo), em sacos de 60 mil.
export function seedDistribution(plots: PlotLike[], varieties: VarietyLike[], spacing: SeedSpacing = rowSpacing, packaging: SeedPackaging = defaultSeedsPerBag, ownSeedCultures: SeedOwnSeed = defaultOwnSeed): DistributionRow[] {
  const rows = new Map<string, DistributionRow & { seeds: number; seedsToBuy: number; rates: Set<number> }>();
  const add = (culture: string, name: string, plot: PlotLike, rate: number | null) => {
    const variety = canonicalVariety(varieties, name);
    const key = `${culture}|${plainName(variety)}|${plot.nucleus}`;
    const current = rows.get(key) || { culture, variety, nucleus: plot.nucleus, area: 0, ownSeedArea: 0, seedsPerMeter: null, seedsPerBag: packaging[culture] ?? defaultSeedsPerBag[culture], bags: 0, bagsToBuy: 0, seeds: 0, seedsToBuy: 0, rates: new Set<number>() };
    const own = Boolean(ownSeedCultures[culture]) && plot.ownSeed;
    const seeds = plot.area * seedsPerHectare(rate, culture, spacing);
    current.area += plot.area;
    if (own) current.ownSeedArea += plot.area;
    current.seeds += seeds;
    if (!own) current.seedsToBuy += seeds;
    if (rate) current.rates.add(rate);
    rows.set(key, current);
  };
  for (const plot of plots) {
    if (plot.soy) add("SOJA", plot.soy, plot, plot.seedsPerMeter ?? catalogEntry(varieties, plot.soy)?.seedsPerMeter ?? null);
    if (plot.safrinha && /ALGOD/i.test(plot.system)) add("ALGODÃO", plot.safrinha, plot, catalogEntry(varieties, plot.safrinha)?.seedsPerMeter ?? null);
    else if (plot.safrinha && /MILHO/i.test(plot.system)) add("MILHO", plot.safrinha, plot, plot.population ?? catalogEntry(varieties, plot.safrinha)?.seedsPerMeter ?? null);
  }
  return [...rows.values()]
    .map(({ seeds, seedsToBuy, rates, ...row }) => ({
      ...row,
      area: round(row.area),
      ownSeedArea: round(row.ownSeedArea),
      // Sem/m médio ponderado pela área quando os talhões diferem.
      seedsPerMeter: rates.size === 1 ? [...rates][0] : rates.size && row.area ? round(row.culture === "MILHO" ? seeds / row.area : (seeds / row.area / 10_000) * spacingOf(spacing, row.culture)) : null,
      bags: round(seeds / row.seedsPerBag),
      bagsToBuy: round(seedsToBuy / row.seedsPerBag),
    }))
    .sort((a, b) => a.culture.localeCompare(b.culture) || a.variety.localeCompare(b.variety, "pt-BR") || a.nucleus.localeCompare(b.nucleus));
}

export type ClosingStatus = "Fechada" | "Parcial" | "Não fechada" | "Sem planejamento";
export type ClosingSummaryRow = {
  culture: string;
  variety: string;
  plannedBags: number;
  closedBags: number;
  missingBags: number;
  closedValue: number;
  status: ClosingStatus;
  nuclei: { nucleus: string; plannedBags: number; closedBags: number; missingBags: number }[];
};

// Bags planejados (a comprar) × fechados, por variedade e por núcleo.
export function closingSummary(distribution: DistributionRow[], closings: SeedClosing[], varieties: VarietyLike[], packaging: SeedPackaging = defaultSeedsPerBag): ClosingSummaryRow[] {
  const groups = new Map<string, { culture: string; variety: string; closedValue: number; nuclei: Map<string, { planned: number; closed: number }> }>();
  const ensure = (culture: string, variety: string) => {
    const key = `${culture}|${plainName(variety)}`;
    const current = groups.get(key) || { culture, variety, closedValue: 0, nuclei: new Map() };
    groups.set(key, current);
    return current;
  };
  for (const row of distribution) {
    const group = ensure(row.culture, row.variety);
    const nucleus = group.nuclei.get(row.nucleus) || { planned: 0, closed: 0 };
    nucleus.planned += row.bagsToBuy;
    group.nuclei.set(row.nucleus, nucleus);
  }
  for (const closing of closings) {
    const variety = canonicalVariety(varieties, closing.variety);
    const planned = distribution.find((row) => plainName(row.variety) === plainName(variety));
    const group = ensure(closing.culture || planned?.culture || cultureOfVariety(varieties, variety), variety);
    // Embalagem diferente da padrão é convertida em bags padrão da cultura.
    const bags = (closing.bags * closing.seedsPerBag) / (packaging[group.culture] ?? defaultSeedsPerBag[group.culture] ?? closing.seedsPerBag);
    const nucleus = group.nuclei.get(closing.nucleus) || { planned: 0, closed: 0 };
    nucleus.closed += bags;
    group.nuclei.set(closing.nucleus, nucleus);
    group.closedValue += closing.bags * (closing.bagPrice || 0);
  }
  return [...groups.values()]
    .map((group) => {
      const nuclei = [...group.nuclei.entries()]
        .map(([nucleus, item]) => ({ nucleus, plannedBags: round(item.planned), closedBags: round(item.closed), missingBags: round(Math.max(0, item.planned - item.closed)) }))
        .sort((a, b) => a.nucleus.localeCompare(b.nucleus));
      const plannedBags = round(nuclei.reduce((sum, item) => sum + item.plannedBags, 0));
      const closedBags = round(nuclei.reduce((sum, item) => sum + item.closedBags, 0));
      const missingBags = round(Math.max(0, plannedBags - closedBags));
      const status: ClosingStatus = !plannedBags ? "Sem planejamento" : closedBags <= 0 ? "Não fechada" : missingBags >= 0.5 ? "Parcial" : "Fechada";
      return { culture: group.culture, variety: group.variety, plannedBags, closedBags, missingBags, closedValue: round(group.closedValue), status, nuclei };
    })
    .filter((row) => row.plannedBags > 0 || row.closedBags > 0)
    .sort((a, b) => a.culture.localeCompare(b.culture) || b.missingBags - a.missingBags || a.variety.localeCompare(b.variety, "pt-BR"));
}

export type QuoteAnalysis = SeedQuote & {
  culture: string;
  rate: number | null;
  totalBag: number | null;
  costPerHa: number | null;
  presentBag: number | null;
  /** Custo trazido a hoje por hectare: a medida que permite comparar variedades e embalagens diferentes. */
  presentPerHa: number | null;
  /** Meses até o 1º vencimento (0 sem vencimento ou já vencido). */
  months: number;
  /** Juros embutidos no bag pelo prazo: custo do bag − custo trazido a hoje. */
  interestBag: number | null;
  /** Juros do período em % ((1 + taxa)^meses − 1). */
  interestPct: number | null;
  missing: string;
  cheapest: boolean;
  best: boolean;
};

// Custo total do bag (valor + frete FOB), custo por hectare e o custo trazido
// à data de referência pela taxa mensal: pagar mais tarde vale menos hoje.
export type QuoteCoverage = {
  seedsPerHa: number | null;
  haPerBag: number | null;
  plannedArea: number;
  closedArea: number | null;
  missingArea: number | null;
  missingBags: number | null; // na embalagem da cotação (bag ou saco), arredondado para cima
  totalValue: number | null; // faltante × custo do bag (R$)
};

// Quanto da variedade da cotação está planejado, fechado e faltando. Fechado e faltante em área
// seguem a proporção dos bags sobre a área a comprar (sem a semente própria), como no fechado × falta.
export function quoteCoverage(quote: QuoteAnalysis, distribution: DistributionRow[], summary: ClosingSummaryRow[], varieties: VarietyLike[], spacing: SeedSpacing = rowSpacing, packaging: SeedPackaging = defaultSeedsPerBag): QuoteCoverage {
  const key = varietyKey(varieties, quote.culture, quote.variety);
  const rows = distribution.filter((row) => varietyKey(varieties, row.culture, row.variety) === key);
  const plannedArea = round(rows.reduce((sum, row) => sum + row.area, 0));
  const buyArea = rows.reduce((sum, row) => sum + row.area - row.ownSeedArea, 0);
  const closing = summary.find((row) => varietyKey(varieties, row.culture, row.variety) === key);
  const standardBag = packaging[quote.culture] ?? defaultSeedsPerBag[quote.culture] ?? quote.seedsPerBag;
  const seedsPerHa = quote.rate ? seedsPerHectare(quote.rate, quote.culture, spacing) : null;
  const haPerBag = seedsPerHa ? quote.seedsPerBag / seedsPerHa : null;
  const planned = closing?.plannedBags ?? 0;
  const closed = closing?.closedBags ?? 0;
  const missing = closing?.missingBags ?? 0;
  const areaOf = (bags: number) => (planned > 0 ? Math.min(buyArea, (buyArea * bags) / planned) : seedsPerHa ? (bags * standardBag) / seedsPerHa : null);
  const missingBags = closing ? Math.ceil((missing * standardBag) / quote.seedsPerBag - 1e-9) : null;
  const closedArea = closing ? areaOf(closed) : null;
  const missingArea = closing ? areaOf(missing) : null;
  return {
    seedsPerHa: seedsPerHa === null ? null : round(seedsPerHa),
    haPerBag: haPerBag === null ? null : round(haPerBag),
    plannedArea,
    closedArea: closedArea === null ? null : round(closedArea),
    missingArea: missingArea === null ? null : round(missingArea),
    missingBags,
    totalValue: missingBags !== null && quote.totalBag !== null ? round(missingBags * quote.totalBag) : null,
  };
}

// Conta de cada fechamento, como na planilha: sem/ha, área de plantio, ha por embalagem e custo por hectare.
export function closingMetrics(closing: SeedClosing, varieties: VarietyLike[], spacing: SeedSpacing = rowSpacing) {
  const culture = closing.culture || cultureOfVariety(varieties, closing.variety);
  const rate = closing.seedsPerMeter ?? catalogEntry(varieties, closing.variety)?.seedsPerMeter ?? null;
  const perHa = rate ? seedsPerHectare(rate, culture, spacing) : 0;
  const haPerBag = perHa ? closing.seedsPerBag / perHa : null;
  return {
    culture,
    rate,
    seedsPerHa: perHa ? round(perHa) : null,
    haPerBag: haPerBag === null ? null : round(haPerBag),
    area: haPerBag === null ? null : round(closing.bags * haPerBag),
    costPerHa: haPerBag && closing.bagPrice ? round(closing.bagPrice / haPerBag) : null,
    totalValue: closing.bagPrice ? round(closing.bags * closing.bagPrice) : null,
    deliveredShare: closing.bags > 0 && closing.delivered !== null ? Math.min(1, closing.delivered / closing.bags) : null,
  };
}

// Custos (custo bag, custo hoje, custo/ha) saem sempre em reais: cotação em dólar usa a taxa informada (R$ por US$).
export function analyzeQuotes(quotes: SeedQuote[], varieties: VarietyLike[], monthlyRate: number, reference: Date, dollarRate: number | null = null, spacing: SeedSpacing = rowSpacing): QuoteAnalysis[] {
  const rows: QuoteAnalysis[] = quotes.map((quote) => {
    const culture = quote.culture || cultureOfVariety(varieties, quote.variety);
    const rate = quote.seedsPerMeter ?? catalogEntry(varieties, quote.variety)?.seedsPerMeter ?? null;
    const freightMissing = quote.freight === "FOB" && quote.freightPerBag === null;
    const toReais = quote.currency === "USD" ? (dollarRate && dollarRate > 0 ? dollarRate : null) : 1;
    const totalBag = quote.bagPrice === null || freightMissing || toReais === null ? null : (quote.bagPrice + (quote.freight === "FOB" ? quote.freightPerBag || 0 : 0)) * toReais;
    const haPerBag = rate ? quote.seedsPerBag / seedsPerHectare(rate, culture, spacing) : null;
    const rawMonths = quote.dueDate ? (new Date(`${quote.dueDate}T00:00:00Z`).getTime() - reference.getTime()) / (30.4375 * 86_400_000) : 0;
    const months = Number.isFinite(rawMonths) ? rawMonths : 0;
    const presentBag = totalBag === null ? null : totalBag / Math.pow(1 + monthlyRate, months);
    // Vencido ou sem vencimento: não há juros de prazo a mostrar.
    const term = Math.max(0, months);
    const factor = Math.pow(1 + monthlyRate, term);
    const interestPct = quote.dueDate ? round((factor - 1) * 100) : null;
    const interestBag = totalBag === null || !quote.dueDate ? null : round(totalBag - totalBag / factor);
    const missing = quote.bagPrice === null ? "Sem preço" : freightMissing ? "Falta cotar o frete" : toReais === null ? "Informe o dólar" : !rate ? "Sem sem/m" : !quote.dueDate ? "Sem vencimento" : "";
    return { ...quote, culture, rate, totalBag: totalBag === null ? null : round(totalBag), costPerHa: totalBag !== null && haPerBag ? round(totalBag / haPerBag) : null, presentBag: presentBag === null ? null : round(presentBag), presentPerHa: presentBag !== null && haPerBag ? round(presentBag / haPerBag) : null, months: round(term), interestBag, interestPct, missing, cheapest: false, best: false };
  });
  const byVariety = new Map<string, QuoteAnalysis[]>();
  for (const row of rows) {
    const key = `${row.culture}|${plainName(canonicalVariety(varieties, row.variety))}`;
    byVariety.set(key, [...(byVariety.get(key) || []), row]);
  }
  for (const list of byVariety.values()) {
    const priced = list.filter((row) => row.totalBag !== null && row.presentBag !== null);
    if (!priced.length) continue;
    // Sem vencimento não dá para trazer a hoje: concorre só ao mais barato.
    const dated = priced.some((row) => row.dueDate) ? priced.filter((row) => row.dueDate) : priced;
    const cheapest = Math.min(...priced.map((row) => row.totalBag as number));
    const best = Math.min(...dated.map((row) => row.presentBag as number));
    for (const row of priced) row.cheapest = row.totalBag === cheapest;
    for (const row of dated) row.best = row.presentBag === best;
  }
  return rows;
}

// Comparativo entre variedades (dentro de cada cultura): cada variedade entra com a cotação que
// compensa mais, medida pelo custo trazido a hoje por hectare, que vale para bags e densidades diferentes.
export type VarietyComparison = {
  key: string;
  culture: string;
  variety: string;
  quotes: number;
  suppliers: number;
  best: QuoteAnalysis | null;
  cheapest: QuoteAnalysis | null;
  /** Faixa do custo hoje/ha entre as cotações da variedade (diferença entre fornecedores). */
  minPerHa: number | null;
  maxPerHa: number | null;
  /** Posição na cultura (1 = compensa mais); null quando falta preço, vencimento ou sem/m. */
  rank: number | null;
  /** Quanto a melhor cotação desta variedade fica acima da 1ª da cultura. */
  diffPerHa: number | null;
  diffPct: number | null;
};

export function compareVarieties(rows: QuoteAnalysis[], varieties: VarietyLike[]): VarietyComparison[] {
  const groups = new Map<string, QuoteAnalysis[]>();
  for (const row of rows) {
    const key = varietyKey(varieties, row.culture, row.variety);
    groups.set(key, [...(groups.get(key) || []), row]);
  }
  const list: VarietyComparison[] = [...groups.entries()].map(([key, items]) => {
    const perHa = items.map((row) => row.presentPerHa).filter((value): value is number => value !== null);
    return {
      key,
      culture: items[0].culture,
      variety: canonicalVariety(varieties, items[0].variety) || items[0].variety,
      quotes: items.length,
      suppliers: new Set(items.map((row) => plainName(row.supplier)).filter(Boolean)).size,
      best: items.find((row) => row.best) ?? null,
      cheapest: items.find((row) => row.cheapest) ?? null,
      minPerHa: perHa.length ? Math.min(...perHa) : null,
      maxPerHa: perHa.length ? Math.max(...perHa) : null,
      rank: null,
      diffPerHa: null,
      diffPct: null,
    };
  });
  for (const culture of new Set(list.map((item) => item.culture))) {
    const ranked = list
      .filter((item) => item.culture === culture && item.best?.presentPerHa != null)
      .sort((a, b) => (a.best!.presentPerHa as number) - (b.best!.presentPerHa as number));
    const leader = ranked[0]?.best?.presentPerHa ?? null;
    ranked.forEach((item, index) => {
      const value = item.best!.presentPerHa as number;
      item.rank = index + 1;
      item.diffPerHa = leader === null ? null : round(value - leader);
      item.diffPct = leader ? Math.round(((value - leader) / leader) * 1000) / 10 : null;
    });
  }
  return list.sort((a, b) => a.culture.localeCompare(b.culture, "pt-BR") || (a.rank ?? 9999) - (b.rank ?? 9999) || a.variety.localeCompare(b.variety, "pt-BR"));
}

// Comparativo entre fornecedores: em cada variedade, a melhor cotação de cada fornecedor (custo hoje/ha)
// e quanto ela fica acima da que compensa mais; no fornecedor, em quantas ganha e a média acima.
export type SupplierCell = { quote: QuoteAnalysis; isBest: boolean; abovePct: number | null };
export type SupplierComparison = {
  suppliers: { key: string; name: string; varieties: number; wins: number; avgAbovePct: number | null }[];
  /** cells[chave da variedade][chave do fornecedor] */
  cells: Record<string, Record<string, SupplierCell>>;
};

export function compareSuppliers(rows: QuoteAnalysis[], comparison: VarietyComparison[], varieties: VarietyLike[]): SupplierComparison {
  const cells: SupplierComparison["cells"] = {};
  const names = new Map<string, string>();
  const reference = new Map(comparison.map((item) => [item.key, item]));
  for (const row of rows) {
    const supplierKey = plainName(row.supplier);
    if (!supplierKey) continue;
    if (!names.has(supplierKey)) names.set(supplierKey, row.supplier.trim());
    const key = varietyKey(varieties, row.culture, row.variety);
    const current = cells[key]?.[supplierKey];
    const best = reference.get(key)?.best ?? null;
    const isBest = Boolean(best && row.id === best.id);
    // A que compensa mais sempre representa o seu fornecedor; senão, a de menor custo hoje/ha.
    const take = !current || isBest || (!current.isBest && (row.presentPerHa ?? Infinity) < (current.quote.presentPerHa ?? Infinity));
    if (!take) continue;
    const ref = best?.presentPerHa ?? null;
    cells[key] = {
      ...(cells[key] || {}),
      [supplierKey]: {
        quote: row,
        isBest,
        abovePct: ref && row.presentPerHa !== null ? Math.round(((row.presentPerHa - ref) / ref) * 1000) / 10 : null,
      },
    };
  }
  const suppliers = [...names.entries()].map(([key, name]) => {
    const mine = Object.values(cells).map((byVariety) => byVariety[key]).filter((cell): cell is SupplierCell => Boolean(cell));
    const above = mine.map((cell) => cell.abovePct).filter((value): value is number => value !== null);
    return {
      key,
      name,
      varieties: mine.length,
      wins: mine.filter((cell) => cell.isBest).length,
      avgAbovePct: above.length ? Math.round((above.reduce((sum, value) => sum + value, 0) / above.length) * 10) / 10 : null,
    };
  });
  suppliers.sort((a, b) => b.wins - a.wins || (a.avgAbovePct ?? Infinity) - (b.avgAbovePct ?? Infinity) || a.name.localeCompare(b.name, "pt-BR"));
  return { suppliers, cells };
}

export function leftoverEstimate(leftover: SeedLeftover, varieties: VarietyLike[], spacing: SeedSpacing = rowSpacing, packaging: SeedPackaging = defaultSeedsPerBag) {
  const culture = cultureOfVariety(varieties, leftover.variety);
  const seeds = leftover.kg ? (leftover.kg * 1_000_000) / leftover.thousandSeedWeight : 0;
  const rate = leftover.seedsPerMeter ?? catalogEntry(varieties, leftover.variety)?.seedsPerMeter ?? null;
  const perHa = seedsPerHectare(rate, culture, spacing);
  return { culture, rate, seeds: Math.round(seeds), hectares: perHa ? round(seeds / perHa) : null, bags: round(seeds / (packaging[culture] ?? defaultSeedsPerBag[culture])) };
}

// ---------------------------------------------------------------- planilha

type Sheet = unknown[][];
const headerIndex = (rows: Sheet, required: string[]) =>
  rows.slice(0, 30).findIndex((row) => Array.isArray(row) && required.every((name) => row.some((cell) => plainName(cell) === name)));
function columns(header: unknown[]) {
  const names = header.map(plainName);
  return (...candidates: string[]) => {
    for (const candidate of candidates) {
      const index = names.indexOf(candidate);
      if (index >= 0) return index;
    }
    return -1;
  };
}
const at = (row: unknown[], index: number) => (index >= 0 && Array.isArray(row) ? row[index] : undefined);
const filled = (value: unknown) => (String(value ?? "").trim() ? value : undefined);

const culturePrefix: Record<string, string> = { SOJA: "soja", ALGODÃO: "alg", MILHO: "milho" };

// Abas "SEM SOJA - COTAÇÃO", "SEM ALG - COTAÇÃO" e "SEM MILHO - COTAÇÃO".
// Soja vem em bag (VALOR BAG); algodão e milho em saco (VALOR SC), com tratamento.
export function parseQuoteSheet(rows: Sheet, culture = "SOJA"): SeedQuote[] {
  const start = headerIndex(rows, ["VARIEDADE", "FORNECEDOR"]);
  if (start < 0) return [];
  const header = rows[start];
  const col = columns(header);
  const due = header.findIndex((cell) => /^(1.*)?VENC$/.test(plainName(cell)));
  return rows
    .slice(start + 1)
    .map((row, index) =>
      normalizeQuote({
        id: `cotacao-${culturePrefix[culture] || "x"}-${index}`,
        culture,
        variety: at(row, col("VARIEDADE")),
        supplier: at(row, col("FORNECEDOR")),
        status: at(row, col("STATUS")),
        seedsPerMeter: culture === "MILHO" ? at(row, col("POPULACAO", "SEM / HA")) : at(row, col("SEM / M", "SEM/M")),
        seedsPerBag: filled(at(row, col("QTD BAG", "QTD EMB"))) ?? at(row, col("TIPO")),
        currency: at(row, col("MOEDA")),
        bagPrice: at(row, col("VALOR BAG", "VALOR SC")),
        freight: at(row, col("FRETE")),
        freightPerBag: at(row, col("FRETE / BAG", "FRETE / SC")),
        dueDate: at(row, due),
        pickup: filled(at(row, col("LOCAL RETIRADA"))) ?? at(row, col("LOGISTICA")),
        note: [at(row, col("TS")), at(row, col("TRATAMENTO"))].map((value) => clean(value, 60)).filter(Boolean).join(" · "),
      }, index),
    )
    .filter((quote) => quote.variety && quote.supplier && quote.bagPrice);
}

// Abas "SEM SOJA - FECHAMENTO" e "SEM ALG - FECHAMENTO".
export function parseClosingSheet(rows: Sheet, culture = "SOJA"): SeedClosing[] {
  const start = Math.max(headerIndex(rows, ["FORNECEDOR", "QTD. BAG"]), headerIndex(rows, ["FORNECEDOR", "QTD. EMBALAGEM"]));
  if (start < 0) return [];
  const col = columns(rows[start]);
  return rows
    .slice(start + 1)
    .map((row, index) =>
      normalizeClosing({
        id: `fechamento-${culturePrefix[culture] || "x"}-${index}`,
        culture,
        supplier: at(row, col("FORNECEDOR")),
        order: at(row, col("PEDIDOS", "PEDIDO")),
        nucleus: at(row, col("UNIDADES", "NUCLEO")),
        farm: at(row, col("FAZENDA")),
        variety: filled(at(row, col("VARIEDADE SAP", "VARIEDADE"))) ?? at(row, col("VARIEDADE FORNECEDOR")),
        bags: at(row, col("QTD. BAG", "QTD. EMBALAGEM", "QTD EMBALAGEM")),
        delivered: at(row, col("ENTREGUE")),
        seedsPerBag: filled(at(row, col("SEM BAG"))) ?? at(row, col("TIPO EMBALAGEM")),
        bagPrice: at(row, col("VALOR BAG", "VALOR EMBALAGEM")),
        freight: at(row, col("FRETE")),
        dueDate: at(row, col("VENCIMENTO")),
        delivery: at(row, col("DATA ENTREGA")),
        pickup: at(row, col("LOCAL CARREGAMENTO")),
        seller: at(row, col("VENDEDOR")),
        sellerPhone: at(row, col("CONTATO", "TELEFONE", "CONTATO VENDEDOR")),
        seedsPerMeter: at(row, col("SEM / M", "SEM/M")),
      }, index),
    )
    .filter((closing) => closing.variety && closing.bags > 0);
}

// Aba "SEM SOJA -SOBRA SEMENTE". A variedade vem em "VARIEDADE" ou "SOJA 26 / 27".
// O PMS sai do próprio peso e hectares da planilha.
export function parseLeftoverSheet(rows: Sheet): SeedLeftover[] {
  const start = headerIndex(rows, ["NUCLEO", "KG"]);
  if (start < 0) return [];
  const header = rows[start];
  const col = columns(header);
  const varietyCol = col("VARIEDADE") >= 0 ? col("VARIEDADE") : header.findIndex((cell) => /^(SOJA|ALGODAO|MILHO)\b/.test(plainName(cell)));
  return rows
    .slice(start + 1)
    .map((row, index) => {
      const kg = number(at(row, col("KG")));
      const hectares = number(at(row, col("HECTARES")));
      const perHa = number(at(row, col("SEM/HA")));
      const weight = kg && hectares && perHa ? Math.round(((kg * 1_000_000) / (hectares * perHa)) * 10) / 10 : defaultThousandSeedWeight;
      const note = clean(at(row, col("OBSERVACAO")), 160);
      const pending = /FALTA CONFIRMAR|NAO FINALIZ/.test(plainName(note));
      return normalizeLeftover({ id: `sobra-${index}`, nucleus: at(row, col("NUCLEO")), variety: at(row, varietyCol), kg, seedsPerMeter: at(row, col("SEM/M")), thousandSeedWeight: weight, status: pending ? "A confirmar" : kg ? "Informada" : "Sem sobra", note }, index);
    })
    // Variedade com 0 kg e sem observação é só a lista do núcleo, não uma sobra.
    .filter((leftover) => leftover.nucleus && (leftover.kg || leftover.note || !leftover.variety));
}

// Cultura pela aba: "SEM SOJA", "SEM ALG", "SEM MILHO".
const sheetCulture = (name: string) => (/^SEM ALG/.test(name) ? "ALGODÃO" : /^SEM MILHO/.test(name) ? "MILHO" : /^SEM SOJA/.test(name) ? "SOJA" : "");
const quoteKey = (quote: SeedQuote) => [quote.variety, quote.supplier, quote.note, quote.currency, quote.bagPrice, quote.freight, quote.freightPerBag, quote.dueDate].map(plainName).join("|");

// A planilha não mexe nas premissas (espaçamento e embalagem): são configuradas na aba.
export function parseSeedWorkbook(sheets: { name: string; rows: Sheet }[]): Omit<SeedData, "seedSpacing" | "seedPackaging" | "seedOwnSeed"> & { found: string[] } {
  const named = sheets.map((sheet) => ({ ...sheet, key: plainName(sheet.name), culture: sheetCulture(plainName(sheet.name)) }));
  const quoteSheets = named.filter((sheet) => sheet.culture && sheet.key.includes("COTACAO") && !sheet.key.includes("(") && !sheet.key.includes("%"));
  const closingSheets = named.filter((sheet) => sheet.culture && sheet.key.includes("FECHAMENTO"));
  const leftovers = named.find((sheet) => sheet.key.includes("SOBRA SEMENTE") && !sheet.key.startsWith("DIN"));
  // Cotação repetida em outra aba (mesma variedade, fornecedor, tratamento, preço e vencimento) entra uma vez só.
  const seen = new Set<string>();
  const seedQuotes = quoteSheets
    .flatMap((sheet) => parseQuoteSheet(sheet.rows, sheet.culture))
    .filter((quote) => {
      const key = quoteKey(quote);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  return {
    seedQuotes,
    seedClosings: closingSheets.flatMap((sheet) => parseClosingSheet(sheet.rows, sheet.culture)),
    seedLeftovers: leftovers ? parseLeftoverSheet(leftovers.rows) : [],
    found: [...quoteSheets, ...closingSheets, ...(leftovers ? [leftovers] : [])].map((sheet) => sheet.name),
  };
}
