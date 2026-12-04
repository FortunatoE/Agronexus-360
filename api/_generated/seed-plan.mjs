// Arquivo gerado por `npm run build:server`. Não edite à mão.
//#region lib/seed-plan.ts
var defaultOwnSeed = {
	SOJA: false,
	ALGODÃO: true,
	MILHO: false
};
var rowSpacing = {
	SOJA: .45,
	ALGODÃO: .9,
	MILHO: .5
};
var defaultSeedsPerBag = {
	SOJA: 5e6,
	ALGODÃO: 2e5,
	MILHO: 6e4
};
var seedCultures = [
	"SOJA",
	"ALGODÃO",
	"MILHO"
];
var defaultThousandSeedWeight = 170;
var clean = (value, max = 80) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
var plainName = (value) => clean(value).normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
function number(value) {
	if (value === null || value === void 0 || String(value).trim() === "") return null;
	const n = typeof value === "number" ? value : Number(String(value).replace(/\s/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
	return Number.isFinite(n) && n >= 0 ? Math.round(n * 1e4) / 1e4 : null;
}
function date(value) {
	if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
	const text = clean(value, 30);
	const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
	if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
	const br = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
	return br ? `${br[3]}-${br[2].padStart(2, "0")}-${br[1].padStart(2, "0")}` : "";
}
function seedsPerBagOf(value, fallback = defaultSeedsPerBag.SOJA) {
	const direct = number(value);
	if (direct && direct >= 1e3) return direct;
	const match = plainName(value).replace(",", ".").match(/^(\d+(?:\.\d+)?)\s*(MM|M|K)$/);
	if (!match) return fallback;
	return Number(match[1]) * (match[2] === "K" ? 1e3 : 1e6);
}
var cultureOf = (value) => {
	const text = plainName(value);
	return text.startsWith("ALG") ? "ALGODÃO" : text.startsWith("MILHO") ? "MILHO" : text.startsWith("SOJA") ? "SOJA" : "";
};
var quoteCurrencies = ["BRL", "USD"];
var currencyOf = (value) => /^(USD|US|DOL)/.test(plainName(value).replace(/[^A-Z]/g, "")) ? "USD" : "BRL";
var freightOf = (value) => plainName(value).startsWith("FOB") ? "FOB" : plainName(value).startsWith("CIF") ? "CIF" : "";
function normalizeQuote(input, index = 0) {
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
		note: clean(input.note, 160)
	};
}
function normalizeClosing(input, index = 0) {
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
		seedsPerMeter: number(input.seedsPerMeter) || null
	};
}
function normalizeLeftover(input, index = 0) {
	return {
		id: clean(input.id, 60) || `sobra-${index}`,
		nucleus: clean(input.nucleus, 40),
		variety: clean(input.variety),
		kg: number(input.kg),
		seedsPerMeter: number(input.seedsPerMeter) || null,
		thousandSeedWeight: number(input.thousandSeedWeight) || 170,
		status: clean(input.status, 40),
		note: clean(input.note, 160)
	};
}
var uniqueIds = (items) => {
	const ids = /* @__PURE__ */ new Set();
	for (const item of items) {
		while (ids.has(item.id)) item.id = `${item.id}_`;
		ids.add(item.id);
	}
	return items;
};
function normalizeSpacing(value) {
	const input = value && typeof value === "object" ? value : {};
	return Object.fromEntries(Object.entries(rowSpacing).map(([culture, fallback]) => {
		const meters = number(input[culture]);
		return [culture, meters !== null && meters >= .1 && meters <= 3 ? meters : fallback];
	}));
}
function normalizePackaging(value) {
	const input = value && typeof value === "object" ? value : {};
	return Object.fromEntries(Object.entries(defaultSeedsPerBag).map(([culture, fallback]) => {
		const seeds = seedsPerBagOf(input[culture], 0);
		return [culture, seeds >= 1e3 && seeds <= 1e8 ? seeds : fallback];
	}));
}
function normalizeOwnSeed(value) {
	const input = value && typeof value === "object" ? value : {};
	return Object.fromEntries(Object.entries(defaultOwnSeed).map(([culture, fallback]) => [culture, typeof input[culture] === "boolean" ? input[culture] : fallback]));
}
function normalizeSeedData(value) {
	const list = (items, max) => Array.isArray(items) ? items.slice(0, max) : [];
	return {
		seedQuotes: uniqueIds(list(value.seedQuotes, 2e3).map((item, index) => normalizeQuote(item, index)).filter((item) => item.variety && item.supplier)),
		seedClosings: uniqueIds(list(value.seedClosings, 3e3).map((item, index) => normalizeClosing(item, index)).filter((item) => item.variety && item.bags > 0)),
		seedSpacing: normalizeSpacing(value.seedSpacing),
		seedPackaging: normalizePackaging(value.seedPackaging),
		seedOwnSeed: normalizeOwnSeed(value.seedOwnSeed),
		seedLeftovers: uniqueIds(list(value.seedLeftovers, 1e3).map((item, index) => normalizeLeftover(item, index)).filter((item) => item.variety || item.nucleus))
	};
}
var round = (value) => Math.round(value * 100) / 100;
var spacingOf = (spacing, culture) => spacing[culture] ?? rowSpacing[culture] ?? rowSpacing.SOJA;
var seedsPerHectare = (rate, culture = "SOJA", spacing = rowSpacing) => !rate ? 0 : culture === "MILHO" ? rate : rate / spacingOf(spacing, culture) * 1e4;
function plannedVarietyKeys(distribution, varieties) {
	return new Set(distribution.filter((row) => row.area > 0).map((row) => varietyKey(varieties, row.culture, row.variety)));
}
var varietyKey = (varieties, culture, variety) => `${culture}|${plainName(canonicalVariety(varieties, variety))}`;
function canonicalVariety(varieties, name) {
	const key = plainName(name);
	return varieties.find((variety) => plainName(variety.name) === key || variety.nameBJ && plainName(variety.nameBJ) === key)?.name || clean(name);
}
var catalogEntry = (varieties, name) => {
	const key = plainName(canonicalVariety(varieties, name));
	return varieties.find((variety) => plainName(variety.name) === key);
};
var cultureOfVariety = (varieties, name) => cultureOf(catalogEntry(varieties, name)?.culture) || "SOJA";
function seedDistribution(plots, varieties, spacing = rowSpacing, packaging = defaultSeedsPerBag, ownSeedCultures = defaultOwnSeed) {
	const rows = /* @__PURE__ */ new Map();
	const add = (culture, name, plot, rate) => {
		const variety = canonicalVariety(varieties, name);
		const key = `${culture}|${plainName(variety)}|${plot.nucleus}`;
		const current = rows.get(key) || {
			culture,
			variety,
			nucleus: plot.nucleus,
			area: 0,
			ownSeedArea: 0,
			seedsPerMeter: null,
			seedsPerBag: packaging[culture] ?? defaultSeedsPerBag[culture],
			bags: 0,
			bagsToBuy: 0,
			seeds: 0,
			seedsToBuy: 0,
			rates: /* @__PURE__ */ new Set()
		};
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
	return [...rows.values()].map(({ seeds, seedsToBuy, rates, ...row }) => ({
		...row,
		area: round(row.area),
		ownSeedArea: round(row.ownSeedArea),
		seedsPerMeter: rates.size === 1 ? [...rates][0] : rates.size && row.area ? round(row.culture === "MILHO" ? seeds / row.area : seeds / row.area / 1e4 * spacingOf(spacing, row.culture)) : null,
		bags: round(seeds / row.seedsPerBag),
		bagsToBuy: round(seedsToBuy / row.seedsPerBag)
	})).sort((a, b) => a.culture.localeCompare(b.culture) || a.variety.localeCompare(b.variety, "pt-BR") || a.nucleus.localeCompare(b.nucleus));
}
function closingSummary(distribution, closings, varieties, packaging = defaultSeedsPerBag) {
	const groups = /* @__PURE__ */ new Map();
	const ensure = (culture, variety) => {
		const key = `${culture}|${plainName(variety)}`;
		const current = groups.get(key) || {
			culture,
			variety,
			closedValue: 0,
			nuclei: /* @__PURE__ */ new Map()
		};
		groups.set(key, current);
		return current;
	};
	for (const row of distribution) {
		const group = ensure(row.culture, row.variety);
		const nucleus = group.nuclei.get(row.nucleus) || {
			planned: 0,
			closed: 0
		};
		nucleus.planned += row.bagsToBuy;
		group.nuclei.set(row.nucleus, nucleus);
	}
	for (const closing of closings) {
		const variety = canonicalVariety(varieties, closing.variety);
		const planned = distribution.find((row) => plainName(row.variety) === plainName(variety));
		const group = ensure(closing.culture || planned?.culture || cultureOfVariety(varieties, variety), variety);
		const bags = closing.bags * closing.seedsPerBag / (packaging[group.culture] ?? defaultSeedsPerBag[group.culture] ?? closing.seedsPerBag);
		const nucleus = group.nuclei.get(closing.nucleus) || {
			planned: 0,
			closed: 0
		};
		nucleus.closed += bags;
		group.nuclei.set(closing.nucleus, nucleus);
		group.closedValue += closing.bags * (closing.bagPrice || 0);
	}
	return [...groups.values()].map((group) => {
		const nuclei = [...group.nuclei.entries()].map(([nucleus, item]) => ({
			nucleus,
			plannedBags: round(item.planned),
			closedBags: round(item.closed),
			missingBags: round(Math.max(0, item.planned - item.closed))
		})).sort((a, b) => a.nucleus.localeCompare(b.nucleus));
		const plannedBags = round(nuclei.reduce((sum, item) => sum + item.plannedBags, 0));
		const closedBags = round(nuclei.reduce((sum, item) => sum + item.closedBags, 0));
		const missingBags = round(Math.max(0, plannedBags - closedBags));
		const status = !plannedBags ? "Sem planejamento" : closedBags <= 0 ? "Não fechada" : missingBags >= .5 ? "Parcial" : "Fechada";
		return {
			culture: group.culture,
			variety: group.variety,
			plannedBags,
			closedBags,
			missingBags,
			closedValue: round(group.closedValue),
			status,
			nuclei
		};
	}).filter((row) => row.plannedBags > 0 || row.closedBags > 0).sort((a, b) => a.culture.localeCompare(b.culture) || b.missingBags - a.missingBags || a.variety.localeCompare(b.variety, "pt-BR"));
}
function quoteCoverage(quote, distribution, summary, varieties, spacing = rowSpacing, packaging = defaultSeedsPerBag) {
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
	const areaOf = (bags) => planned > 0 ? Math.min(buyArea, buyArea * bags / planned) : seedsPerHa ? bags * standardBag / seedsPerHa : null;
	const missingBags = closing ? Math.ceil(missing * standardBag / quote.seedsPerBag - 1e-9) : null;
	const closedArea = closing ? areaOf(closed) : null;
	const missingArea = closing ? areaOf(missing) : null;
	return {
		seedsPerHa: seedsPerHa === null ? null : round(seedsPerHa),
		haPerBag: haPerBag === null ? null : round(haPerBag),
		plannedArea,
		closedArea: closedArea === null ? null : round(closedArea),
		missingArea: missingArea === null ? null : round(missingArea),
		missingBags,
		totalValue: missingBags !== null && quote.totalBag !== null ? round(missingBags * quote.totalBag) : null
	};
}
function closingMetrics(closing, varieties, spacing = rowSpacing) {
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
		deliveredShare: closing.bags > 0 && closing.delivered !== null ? Math.min(1, closing.delivered / closing.bags) : null
	};
}
function analyzeQuotes(quotes, varieties, monthlyRate, reference, dollarRate = null, spacing = rowSpacing) {
	const rows = quotes.map((quote) => {
		const culture = quote.culture || cultureOfVariety(varieties, quote.variety);
		const rate = quote.seedsPerMeter ?? catalogEntry(varieties, quote.variety)?.seedsPerMeter ?? null;
		const freightMissing = quote.freight === "FOB" && quote.freightPerBag === null;
		const toReais = quote.currency === "USD" ? dollarRate && dollarRate > 0 ? dollarRate : null : 1;
		const totalBag = quote.bagPrice === null || freightMissing || toReais === null ? null : (quote.bagPrice + (quote.freight === "FOB" ? quote.freightPerBag || 0 : 0)) * toReais;
		const haPerBag = rate ? quote.seedsPerBag / seedsPerHectare(rate, culture, spacing) : null;
		const rawMonths = quote.dueDate ? ((/* @__PURE__ */ new Date(`${quote.dueDate}T00:00:00Z`)).getTime() - reference.getTime()) / (30.4375 * 864e5) : 0;
		const months = Number.isFinite(rawMonths) ? rawMonths : 0;
		const presentBag = totalBag === null ? null : totalBag / Math.pow(1 + monthlyRate, months);
		const term = Math.max(0, months);
		const factor = Math.pow(1 + monthlyRate, term);
		const interestPct = quote.dueDate ? round((factor - 1) * 100) : null;
		const interestBag = totalBag === null || !quote.dueDate ? null : round(totalBag - totalBag / factor);
		const missing = quote.bagPrice === null ? "Sem preço" : freightMissing ? "Falta cotar o frete" : toReais === null ? "Informe o dólar" : !rate ? "Sem sem/m" : !quote.dueDate ? "Sem vencimento" : "";
		return {
			...quote,
			culture,
			rate,
			totalBag: totalBag === null ? null : round(totalBag),
			costPerHa: totalBag !== null && haPerBag ? round(totalBag / haPerBag) : null,
			presentBag: presentBag === null ? null : round(presentBag),
			presentPerHa: presentBag !== null && haPerBag ? round(presentBag / haPerBag) : null,
			months: round(term),
			interestBag,
			interestPct,
			missing,
			cheapest: false,
			best: false
		};
	});
	const byVariety = /* @__PURE__ */ new Map();
	for (const row of rows) {
		const key = `${row.culture}|${plainName(canonicalVariety(varieties, row.variety))}`;
		byVariety.set(key, [...byVariety.get(key) || [], row]);
	}
	for (const list of byVariety.values()) {
		const priced = list.filter((row) => row.totalBag !== null && row.presentBag !== null);
		if (!priced.length) continue;
		const dated = priced.some((row) => row.dueDate) ? priced.filter((row) => row.dueDate) : priced;
		const cheapest = Math.min(...priced.map((row) => row.totalBag));
		const best = Math.min(...dated.map((row) => row.presentBag));
		for (const row of priced) row.cheapest = row.totalBag === cheapest;
		for (const row of dated) row.best = row.presentBag === best;
	}
	return rows;
}
function compareVarieties(rows, varieties) {
	const groups = /* @__PURE__ */ new Map();
	for (const row of rows) {
		const key = varietyKey(varieties, row.culture, row.variety);
		groups.set(key, [...groups.get(key) || [], row]);
	}
	const list = [...groups.entries()].map(([key, items]) => {
		const perHa = items.map((row) => row.presentPerHa).filter((value) => value !== null);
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
			diffPct: null
		};
	});
	for (const culture of new Set(list.map((item) => item.culture))) {
		const ranked = list.filter((item) => item.culture === culture && item.best?.presentPerHa != null).sort((a, b) => a.best.presentPerHa - b.best.presentPerHa);
		const leader = ranked[0]?.best?.presentPerHa ?? null;
		ranked.forEach((item, index) => {
			const value = item.best.presentPerHa;
			item.rank = index + 1;
			item.diffPerHa = leader === null ? null : round(value - leader);
			item.diffPct = leader ? Math.round((value - leader) / leader * 1e3) / 10 : null;
		});
	}
	return list.sort((a, b) => a.culture.localeCompare(b.culture, "pt-BR") || (a.rank ?? 9999) - (b.rank ?? 9999) || a.variety.localeCompare(b.variety, "pt-BR"));
}
function compareSuppliers(rows, comparison, varieties) {
	const cells = {};
	const names = /* @__PURE__ */ new Map();
	const reference = new Map(comparison.map((item) => [item.key, item]));
	for (const row of rows) {
		const supplierKey = plainName(row.supplier);
		if (!supplierKey) continue;
		if (!names.has(supplierKey)) names.set(supplierKey, row.supplier.trim());
		const key = varietyKey(varieties, row.culture, row.variety);
		const current = cells[key]?.[supplierKey];
		const best = reference.get(key)?.best ?? null;
		const isBest = Boolean(best && row.id === best.id);
		if (!(!current || isBest || !current.isBest && (row.presentPerHa ?? Infinity) < (current.quote.presentPerHa ?? Infinity))) continue;
		const ref = best?.presentPerHa ?? null;
		cells[key] = {
			...cells[key] || {},
			[supplierKey]: {
				quote: row,
				isBest,
				abovePct: ref && row.presentPerHa !== null ? Math.round((row.presentPerHa - ref) / ref * 1e3) / 10 : null
			}
		};
	}
	const suppliers = [...names.entries()].map(([key, name]) => {
		const mine = Object.values(cells).map((byVariety) => byVariety[key]).filter((cell) => Boolean(cell));
		const above = mine.map((cell) => cell.abovePct).filter((value) => value !== null);
		return {
			key,
			name,
			varieties: mine.length,
			wins: mine.filter((cell) => cell.isBest).length,
			avgAbovePct: above.length ? Math.round(above.reduce((sum, value) => sum + value, 0) / above.length * 10) / 10 : null
		};
	});
	suppliers.sort((a, b) => b.wins - a.wins || (a.avgAbovePct ?? Infinity) - (b.avgAbovePct ?? Infinity) || a.name.localeCompare(b.name, "pt-BR"));
	return {
		suppliers,
		cells
	};
}
function leftoverEstimate(leftover, varieties, spacing = rowSpacing, packaging = defaultSeedsPerBag) {
	const culture = cultureOfVariety(varieties, leftover.variety);
	const seeds = leftover.kg ? leftover.kg * 1e6 / leftover.thousandSeedWeight : 0;
	const rate = leftover.seedsPerMeter ?? catalogEntry(varieties, leftover.variety)?.seedsPerMeter ?? null;
	const perHa = seedsPerHectare(rate, culture, spacing);
	return {
		culture,
		rate,
		seeds: Math.round(seeds),
		hectares: perHa ? round(seeds / perHa) : null,
		bags: round(seeds / (packaging[culture] ?? defaultSeedsPerBag[culture]))
	};
}
var headerIndex = (rows, required) => rows.slice(0, 30).findIndex((row) => Array.isArray(row) && required.every((name) => row.some((cell) => plainName(cell) === name)));
function columns(header) {
	const names = header.map(plainName);
	return (...candidates) => {
		for (const candidate of candidates) {
			const index = names.indexOf(candidate);
			if (index >= 0) return index;
		}
		return -1;
	};
}
var at = (row, index) => index >= 0 && Array.isArray(row) ? row[index] : void 0;
var filled = (value) => String(value ?? "").trim() ? value : void 0;
var culturePrefix = {
	SOJA: "soja",
	ALGODÃO: "alg",
	MILHO: "milho"
};
function parseQuoteSheet(rows, culture = "SOJA") {
	const start = headerIndex(rows, ["VARIEDADE", "FORNECEDOR"]);
	if (start < 0) return [];
	const header = rows[start];
	const col = columns(header);
	const due = header.findIndex((cell) => /^(1.*)?VENC$/.test(plainName(cell)));
	return rows.slice(start + 1).map((row, index) => normalizeQuote({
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
		note: [at(row, col("TS")), at(row, col("TRATAMENTO"))].map((value) => clean(value, 60)).filter(Boolean).join(" · ")
	}, index)).filter((quote) => quote.variety && quote.supplier && quote.bagPrice);
}
function parseClosingSheet(rows, culture = "SOJA") {
	const start = Math.max(headerIndex(rows, ["FORNECEDOR", "QTD. BAG"]), headerIndex(rows, ["FORNECEDOR", "QTD. EMBALAGEM"]));
	if (start < 0) return [];
	const col = columns(rows[start]);
	return rows.slice(start + 1).map((row, index) => normalizeClosing({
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
		seedsPerMeter: at(row, col("SEM / M", "SEM/M"))
	}, index)).filter((closing) => closing.variety && closing.bags > 0);
}
function parseLeftoverSheet(rows) {
	const start = headerIndex(rows, ["NUCLEO", "KG"]);
	if (start < 0) return [];
	const header = rows[start];
	const col = columns(header);
	const varietyCol = col("VARIEDADE") >= 0 ? col("VARIEDADE") : header.findIndex((cell) => /^(SOJA|ALGODAO|MILHO)\b/.test(plainName(cell)));
	return rows.slice(start + 1).map((row, index) => {
		const kg = number(at(row, col("KG")));
		const hectares = number(at(row, col("HECTARES")));
		const perHa = number(at(row, col("SEM/HA")));
		const weight = kg && hectares && perHa ? Math.round(kg * 1e6 / (hectares * perHa) * 10) / 10 : 170;
		const note = clean(at(row, col("OBSERVACAO")), 160);
		const pending = /FALTA CONFIRMAR|NAO FINALIZ/.test(plainName(note));
		return normalizeLeftover({
			id: `sobra-${index}`,
			nucleus: at(row, col("NUCLEO")),
			variety: at(row, varietyCol),
			kg,
			seedsPerMeter: at(row, col("SEM/M")),
			thousandSeedWeight: weight,
			status: pending ? "A confirmar" : kg ? "Informada" : "Sem sobra",
			note
		}, index);
	}).filter((leftover) => leftover.nucleus && (leftover.kg || leftover.note || !leftover.variety));
}
var sheetCulture = (name) => /^SEM ALG/.test(name) ? "ALGODÃO" : /^SEM MILHO/.test(name) ? "MILHO" : /^SEM SOJA/.test(name) ? "SOJA" : "";
var quoteKey = (quote) => [
	quote.variety,
	quote.supplier,
	quote.note,
	quote.currency,
	quote.bagPrice,
	quote.freight,
	quote.freightPerBag,
	quote.dueDate
].map(plainName).join("|");
function parseSeedWorkbook(sheets) {
	const named = sheets.map((sheet) => ({
		...sheet,
		key: plainName(sheet.name),
		culture: sheetCulture(plainName(sheet.name))
	}));
	const quoteSheets = named.filter((sheet) => sheet.culture && sheet.key.includes("COTACAO") && !sheet.key.includes("(") && !sheet.key.includes("%"));
	const closingSheets = named.filter((sheet) => sheet.culture && sheet.key.includes("FECHAMENTO"));
	const leftovers = named.find((sheet) => sheet.key.includes("SOBRA SEMENTE") && !sheet.key.startsWith("DIN"));
	const seen = /* @__PURE__ */ new Set();
	return {
		seedQuotes: quoteSheets.flatMap((sheet) => parseQuoteSheet(sheet.rows, sheet.culture)).filter((quote) => {
			const key = quoteKey(quote);
			if (seen.has(key)) return false;
			seen.add(key);
			return true;
		}),
		seedClosings: closingSheets.flatMap((sheet) => parseClosingSheet(sheet.rows, sheet.culture)),
		seedLeftovers: leftovers ? parseLeftoverSheet(leftovers.rows) : [],
		found: [
			...quoteSheets,
			...closingSheets,
			...leftovers ? [leftovers] : []
		].map((sheet) => sheet.name)
	};
}
//#endregion
export { analyzeQuotes, canonicalVariety, catalogEntry, closingMetrics, closingSummary, compareSuppliers, compareVarieties, cultureOf, defaultOwnSeed, defaultSeedsPerBag, defaultThousandSeedWeight, leftoverEstimate, normalizeClosing, normalizeLeftover, normalizeOwnSeed, normalizePackaging, normalizeQuote, normalizeSeedData, normalizeSpacing, parseClosingSheet, parseLeftoverSheet, parseQuoteSheet, parseSeedWorkbook, plainName, plannedVarietyKeys, quoteCoverage, quoteCurrencies, rowSpacing, seedCultures, seedDistribution, seedsPerBagOf, seedsPerHectare, varietyKey };
