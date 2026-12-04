// Arquivo gerado por `npm run build:server`. Não edite à mão.
//#region lib/fert-sim.ts
var simNutrients = [
	"N",
	"P",
	"K",
	"Ca",
	"S",
	"B"
];
var cycles = ["safra", "safrinha"];
var clean$1 = (value, max = 80) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
var plain$1 = (value) => clean$1(value, 200).normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
var round = (value, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;
function num(value) {
	if (value === null || value === void 0 || String(value).trim() === "") return 0;
	const n = typeof value === "number" ? value : Number(String(value).replace(/\s/g, "").replace(",", "."));
	return Number.isFinite(n) && n >= 0 ? Math.round(n * 1e6) / 1e6 : 0;
}
var fraction = (value) => {
	const n = num(value);
	return n > 1 ? n / 100 : n;
};
function guarantee(input) {
	const raw = input && typeof input === "object" ? input : {};
	const out = {};
	for (const key of simNutrients) {
		const value = num(raw[key] ?? raw[key.toUpperCase()]);
		const n = value >= 1 ? value / 100 : value;
		if (n > 0) out[key] = n;
	}
	return out;
}
var list = (value, max) => Array.isArray(value) ? value.slice(0, max) : [];
var id = (value, fallback) => clean$1(value, 40) || fallback;
function normalizeFertSim(input) {
	const raw = input && typeof input === "object" ? input : {};
	const products = list(raw.products, 200).map((entry, index) => {
		const p = entry || {};
		return {
			id: id(p.id, `p${index + 1}`),
			name: clean$1(p.name),
			currency: p.currency === "USD" ? "USD" : "BRL",
			price: num(p.price),
			freight: num(p.freight),
			guarantee: guarantee(p.guarantee)
		};
	}).filter((p) => p.name);
	const composts = list(raw.composts, 40).map((entry, index) => {
		const c = entry || {};
		return {
			id: id(c.id, `c${index + 1}`),
			name: clean$1(c.name, 60),
			items: list(c.items, 30).map((item, i) => {
				const it = item || {};
				return {
					id: id(it.id, `i${i + 1}`),
					material: clean$1(it.material),
					price: num(it.price),
					share: fraction(it.share),
					guarantee: guarantee(it.guarantee)
				};
			}).filter((it) => it.material),
			operational: num(c.operational),
			biological: num(c.biological),
			dose: num(c.dose)
		};
	}).filter((c) => c.name);
	const programs = list(raw.programs, 40).map((entry, index) => {
		const p = entry || {};
		const lines = p.lines && typeof p.lines === "object" ? p.lines : {};
		const extra = p.extra && typeof p.extra === "object" ? p.extra : {};
		return {
			id: id(p.id, `m${index + 1}`),
			name: clean$1(p.name, 80),
			note: clean$1(p.note, 200),
			lines: Object.fromEntries(cycles.map((cycle) => [cycle, list(lines[cycle], 30).map((line, i) => {
				const l = line || {};
				return {
					id: id(l.id, `${cycle}-${i + 1}`),
					product: clean$1(l.product),
					dose: num(l.dose)
				};
			}).filter((l) => l.product)])),
			extra: {
				safra: num(extra.safra),
				safrinha: num(extra.safrinha)
			}
		};
	}).filter((p) => p.name);
	const sourcesRaw = raw.sources && typeof raw.sources === "object" ? raw.sources : {};
	const sources = {};
	for (const key of simNutrients) if (clean$1(sourcesRaw[key])) sources[key] = clean$1(sourcesRaw[key]);
	const reference = clean$1(raw.reference, 40);
	return {
		dollar: num(raw.dollar) || 5,
		products,
		composts,
		programs,
		reference: programs.some((p) => p.id === reference) ? reference : programs[0]?.id || "",
		sources
	};
}
var productTon = (product, dollar) => round((product.currency === "USD" ? product.price * dollar : product.price) + product.freight);
var zero = () => Object.fromEntries(simNutrients.map((key) => [key, 0]));
var mainNutrients = [
	"N",
	"P",
	"K"
];
function findProduct(sim, name) {
	const key = plain$1(name);
	return sim.products.find((p) => plain$1(p.name) === key);
}
function sourceCost(sim, nutrient, kg) {
	if (kg <= 0) return 0;
	const name = sim.sources[nutrient];
	const product = name ? findProduct(sim, name) : void 0;
	const g = product?.guarantee[nutrient] || 0;
	if (!product || !g) return null;
	return round(kg / g / 1e3 * productTon(product, sim.dollar));
}
function compostResult(sim, compost) {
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
	const costHa = round(compost.dose / 1e3 * costTon);
	const missingSources = [];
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
		savingPct: mineralHa ? round((mineralHa - costHa) / mineralHa * 100, 1) : null,
		costPerPoint: points ? round(costHa / points) : null,
		missingSources,
		rank: 0
	};
}
function compareComposts(sim) {
	const sorted = [...sim.composts.map((compost) => compostResult(sim, compost))].sort((a, b) => (b.savingPct ?? -Infinity) - (a.savingPct ?? -Infinity) || (a.costPerPoint ?? Infinity) - (b.costPerPoint ?? Infinity));
	sorted.forEach((row, index) => row.rank = index + 1);
	return sorted;
}
function resolveProduct(sim, name) {
	if (plain$1(name).startsWith(plain$1("COMPOSTO: ").trim())) {
		const key = plain$1(name.slice(name.indexOf(":") + 1));
		const compost = sim.composts.find((c) => plain$1(c.name) === key);
		if (!compost) return null;
		const result = compostResult(sim, compost);
		return {
			name,
			tonBRL: result.costTon,
			guarantee: Object.fromEntries(simNutrients.map((k) => [k, result.content[k]]))
		};
	}
	const product = findProduct(sim, name);
	return product ? {
		name: product.name,
		tonBRL: productTon(product, sim.dollar),
		guarantee: product.guarantee
	} : null;
}
function cycleResult(sim, program, cycle) {
	const nutrients = zero();
	const missing = [];
	let cost = program.extra[cycle] || 0;
	const lines = program.lines[cycle].map((line) => {
		const product = resolveProduct(sim, line.product);
		const out = zero();
		if (!product) missing.push(line.product);
		for (const key of simNutrients) {
			out[key] = round(line.dose * (product?.guarantee[key] || 0));
			nutrients[key] += out[key];
		}
		const costHa = product ? round(line.dose / 1e3 * product.tonBRL) : 0;
		cost += costHa;
		return {
			line,
			found: Boolean(product),
			tonBRL: product?.tonBRL || 0,
			costHa,
			nutrients: out
		};
	});
	for (const key of simNutrients) nutrients[key] = round(nutrients[key]);
	return {
		lines,
		extra: program.extra[cycle] || 0,
		costHa: round(cost),
		nutrients,
		missing
	};
}
function scopeResult(sim, program, scope) {
	const parts = (scope === "sistema" ? cycles : [scope]).map((cycle) => cycleResult(sim, program, cycle));
	const nutrients = zero();
	for (const part of parts) for (const key of simNutrients) nutrients[key] = round(nutrients[key] + part.nutrients[key]);
	return {
		costHa: round(parts.reduce((sum, part) => sum + part.costHa, 0)),
		nutrients,
		missing: [...new Set(parts.flatMap((part) => part.missing))]
	};
}
function comparePrograms(sim, scope) {
	const reference = sim.programs.find((p) => p.id === sim.reference);
	const ref = reference ? scopeResult(sim, reference, scope) : null;
	const rows = sim.programs.map((program) => {
		const result = scopeResult(sim, program, scope);
		const deficit = {};
		const surplus = {};
		const uncovered = [];
		let deficitCost = 0;
		if (ref) for (const key of simNutrients) {
			const diff = round(result.nutrients[key] - ref.nutrients[key]);
			if (diff < -.5) {
				deficit[key] = -diff;
				const cost = sourceCost(sim, key, -diff);
				if (cost === null) uncovered.push(key);
				else deficitCost += cost;
			} else if (diff > .5) surplus[key] = diff;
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
			vsReferencePct: null
		};
	});
	const refRow = rows.find((row) => row.isReference);
	for (const row of rows) if (refRow && refRow.costHa) {
		row.vsReference = round(row.adjustedCost - refRow.costHa);
		row.vsReferencePct = round(row.vsReference / refRow.costHa * 100, 1);
	}
	const sorted = [...rows].sort((a, b) => a.adjustedCost - b.adjustedCost || a.program.name.localeCompare(b.program.name, "pt-BR"));
	sorted.forEach((row, index) => row.rank = index + 1);
	return sorted;
}
function diffFertSim(before, after) {
	if (!after) return [];
	if (!before) return [`Simulação de custo criada com ${after.products.length} produto(s), ${after.composts.length} composto(s) e ${after.programs.length} manejo(s)`];
	const lines = [];
	if (before.dollar !== after.dollar) lines.push(`Simulação: dólar ${before.dollar} → ${after.dollar}`);
	const section = (label, a, b) => {
		const old = new Map(a.map((item) => [plain$1(item.name), item]));
		const now = new Map(b.map((item) => [plain$1(item.name), item]));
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
//#endregion
//#region lib/planning-sheets.ts
var planningModules = [
	"preparo",
	"corretivos",
	"adubacao",
	"aereos",
	"controle"
];
var plotModules = [
	"preparo",
	"corretivos",
	"adubacao"
];
var moduleInfo = {
	preparo: {
		title: "Preparo de solo",
		mode: "area",
		itemName: "atividade",
		groups: []
	},
	corretivos: {
		title: "Corretivos de solo",
		mode: "dose",
		itemName: "produto",
		groups: []
	},
	adubacao: {
		title: "Adubação",
		mode: "dose",
		itemName: "produto",
		groups: ["Safra", "Safrinha"]
	},
	aereos: {
		title: "Produtos aéreos",
		mode: "catalog",
		itemName: "produto",
		groups: []
	},
	controle: {
		title: "Controle de adubos e corretivos",
		mode: "control",
		itemName: "lançamento",
		groups: ["Safra", "Safrinha"]
	}
};
var nutrientKeys = [
	"N",
	"P",
	"K",
	"Ca",
	"S",
	"B"
];
var cultures = [
	"SOJA",
	"MILHO",
	"ALGODÃO",
	"ARROZ"
];
var PlanningDocValidationError = class extends Error {
	constructor(..._args) {
		super(..._args);
		this.name = "PlanningDocValidationError";
	}
};
var clean = (value, max = 80) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
var plain = (value) => clean(value, 200).normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
var plotKey = (value) => clean(value, 30).toUpperCase();
function number(value) {
	if (value === null || value === void 0 || String(value).trim() === "") return null;
	const n = typeof value === "number" ? value : Number(String(value).replace(/\s/g, "").replace(",", "."));
	return Number.isFinite(n) && n >= 0 ? Math.round(n * 1e4) / 1e4 : null;
}
function yesNo(value) {
	if (typeof value === "boolean") return value;
	const text = plain(value);
	if (text === "SIM" || text === "S" || text === "TRUE") return true;
	if (text === "NAO" || text === "N" || text === "FALSE") return false;
	return null;
}
var slug = (value) => plain(value).replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "item";
function isPlanningModule(value) {
	return planningModules.includes(value);
}
function normalizePlotPlan(module, input) {
	const raw = input && typeof input === "object" ? input : {};
	const groups = moduleInfo[module].groups;
	const seen = /* @__PURE__ */ new Set();
	const items = [];
	for (const entry of Array.isArray(raw.items) ? raw.items : []) {
		const item = entry || {};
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
		items.push({
			id,
			label,
			material: clean(item.material, 80) || (moduleInfo[module].mode === "dose" ? label : ""),
			group: groups.length ? groups.find((g) => plain(g) === plain(group)) ?? groups[0] : ""
		});
	}
	if (items.length > 80) throw new PlanningDocValidationError("Limite de 80 itens por planilha.");
	const ids = new Set(items.map((item) => item.id));
	const values = {};
	const rawValues = raw.values && typeof raw.values === "object" ? raw.values : {};
	for (const [plotCode, row] of Object.entries(rawValues)) {
		const plot = plotKey(plotCode);
		if (!plot || !row || typeof row !== "object") continue;
		const out = {};
		for (const [id, value] of Object.entries(row)) {
			const n = number(value);
			if (ids.has(id) && n !== null && n > 0) out[id] = n;
		}
		if (Object.keys(out).length) values[plot] = {
			...values[plot] || {},
			...out
		};
	}
	const nutrients = {};
	if (module === "adubacao" && raw.nutrients && typeof raw.nutrients === "object") for (const [material, table] of Object.entries(raw.nutrients)) {
		const name = clean(material, 80);
		if (!name || !table || typeof table !== "object") continue;
		const out = {};
		for (const key of nutrientKeys) {
			const n = number(table[key] ?? table[key.toUpperCase()]);
			if (n !== null && n > 0) out[key] = n > 1 ? Math.round(n * 100) / 1e4 : n;
		}
		if (Object.keys(out).length) nutrients[name] = out;
	}
	const plan = {
		module,
		season: clean(raw.season, 20) || "2026/2027",
		items,
		values,
		nutrients
	};
	if (module === "adubacao" && raw.simulation && typeof raw.simulation === "object") plan.simulation = normalizeFertSim(raw.simulation);
	return plan;
}
function calda(value) {
	if (typeof value === "number") return [value, value];
	const found = String(value ?? "").match(/\d+(?:[.,]\d+)?/g)?.map((n) => Number(n.replace(",", "."))) ?? [];
	if (!found.length) return [null, null];
	return [Math.min(...found), Math.max(...found)];
}
function normalizeProduct(input, index = 0) {
	const name = clean(input.name, 100);
	const [fromMin, fromMax] = input.calda !== void 0 ? calda(input.calda) : [null, null];
	const cultureInput = input.cultures && typeof input.cultures === "object" ? input.cultures : {};
	const productCultures = {};
	for (const culture of cultures) productCultures[culture] = yesNo(cultureInput[culture] ?? cultureInput[plain(culture)]);
	let min = input.caldaMin !== void 0 ? number(input.caldaMin) : fromMin;
	let max = input.caldaMax !== void 0 ? number(input.caldaMax) : fromMax;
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
		notes: clean(input.notes, 400)
	};
}
function normalizeCatalog(input) {
	const raw = input && typeof input === "object" ? input : {};
	const products = (Array.isArray(raw.products) ? raw.products : []).map((item, index) => normalizeProduct(item || {}, index)).filter((item) => item.name);
	const seen = /* @__PURE__ */ new Set();
	for (const product of products) {
		const key = plain(product.name);
		if (seen.has(key)) throw new PlanningDocValidationError(`Produto repetido: ${product.name}.`);
		seen.add(key);
	}
	const ids = /* @__PURE__ */ new Set();
	for (const product of products) {
		while (ids.has(product.id)) product.id = `${product.id}-x`;
		ids.add(product.id);
	}
	return {
		module: "aereos",
		products: products.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
	};
}
function normalizePlanningDoc(module, input) {
	if (module === "controle") return normalizeControl(input);
	return module === "aereos" ? normalizeCatalog(input) : normalizePlotPlan(module, input);
}
function planRows(plan, plots) {
	const known = /* @__PURE__ */ new Set();
	const rows = plots.map((plot) => {
		const key = plotKey(plot.plot);
		known.add(key);
		return {
			plot: plot.plot,
			nucleus: plot.nucleus,
			farm: plot.farm,
			area: plot.area,
			system: plot.system,
			values: plan.values[key] || {},
			inBase: true
		};
	});
	for (const [plot, values] of Object.entries(plan.values)) if (!known.has(plot)) rows.push({
		plot,
		nucleus: "",
		farm: "",
		area: 0,
		system: "",
		values,
		inBase: false
	});
	return rows;
}
function itemTotal(plan, rows, itemId) {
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
	return {
		plots,
		area: Math.round(area * 100) / 100,
		amount: Math.round(amount * 100) / 100
	};
}
function nutrientsPerHa(plan, values, group = "") {
	const out = {
		N: 0,
		P: 0,
		K: 0,
		Ca: 0,
		S: 0,
		B: 0
	};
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
function summarizePlan(plan, rows, by) {
	const groups = /* @__PURE__ */ new Map();
	for (const row of rows) {
		if (!row.inBase) continue;
		const key = row[by] || "—";
		groups.set(key, [...groups.get(key) || [], row]);
	}
	return [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0], "pt-BR")).map(([label, list]) => ({
		label,
		nucleus: list[0].nucleus,
		area: Math.round(list.reduce((sum, row) => sum + row.area, 0) * 100) / 100,
		plots: list.length,
		totals: Object.fromEntries(plan.items.map((item) => [item.id, itemTotal(plan, list, item.id)]))
	}));
}
function planExportRows(plan, rows) {
	const mode = moduleInfo[plan.module].mode;
	const head = (item) => item.group ? `${item.group} · ${item.label}` : item.label;
	return rows.map((row) => {
		const out = {
			NUCLEO: row.nucleus,
			FAZENDA: row.farm,
			TALHAO: row.plot,
			AREA: row.area,
			CULTURA: row.system
		};
		for (const item of plan.items) {
			out[mode === "area" ? `${head(item)} (ha)` : `${head(item)} (kg/ha)`] = row.values[item.id] ?? "";
			if (mode === "dose") out[`${head(item)} · volume (kg)`] = row.values[item.id] ? Math.round(row.values[item.id] * row.area * 100) / 100 : "";
		}
		if (plan.module === "adubacao") for (const [key, value] of Object.entries(nutrientsPerHa(plan, row.values))) out[`${key} (kg/ha)`] = value || "";
		if (!row.inBase) out.OBS = "Talhão fora da base de talhões";
		return out;
	});
}
var activeKey = (active) => plain(active).split(/\s*\+\s*/).map((part) => part.trim()).filter(Boolean).sort().join(" + ");
function groupByActive(products) {
	const groups = /* @__PURE__ */ new Map();
	for (const product of products) {
		const key = activeKey(product.active) || "SEM INGREDIENTE ATIVO";
		groups.set(key, [...groups.get(key) || [], product]);
	}
	return [...groups.entries()].map(([key, list]) => {
		const mins = list.map((p) => p.caldaMin).filter((n) => n !== null);
		const maxs = list.map((p) => p.caldaMax).filter((n) => n !== null);
		const allowed = Object.fromEntries(cultures.map((culture) => [culture, list.some((p) => p.cultures[culture] === true)]));
		return {
			key,
			active: key === "SEM INGREDIENTE ATIVO" ? "" : list[0].active,
			products: list,
			classes: [...new Set(list.map((p) => p.className).filter(Boolean))],
			allowed,
			caldaMin: mins.length ? Math.min(...mins) : null,
			caldaMax: maxs.length ? Math.max(...maxs) : null
		};
	}).sort((a, b) => (a.active ? 0 : 1) - (b.active ? 0 : 1) || a.key.localeCompare(b.key, "pt-BR"));
}
var caldaText = (min, max) => min === null ? "" : max === null || max === min ? `${min}` : `${min} a ${max}`;
function catalogExportRows(catalog) {
	return catalog.products.map((p) => ({
		PRODUTO: p.name,
		"INGREDIENTE ATIVO": p.active,
		CLASSE: p.className,
		"FORMULAÇÃO": p.formulation,
		...Object.fromEntries(cultures.map((culture) => [culture, p.cultures[culture] === null || p.cultures[culture] === void 0 ? "" : p.cultures[culture] ? "SIM" : "NÃO"])),
		"VOLUME DE CALDA L/ha": caldaText(p.caldaMin, p.caldaMax),
		"OBSERVAÇÕES": p.notes
	}));
}
function findAerial(products, name) {
	const key = plain(name);
	if (!key) return void 0;
	return products.find((p) => plain(p.name) === key) || products.find((p) => plain(p.name).split(/\s*,\s*/).includes(key)) || products.find((p) => key.startsWith(plain(p.name)) || plain(p.name).startsWith(key));
}
var fmt = (n) => String(Math.round(n * 100) / 100).replace(".", ",");
var nutrientList = (table) => nutrientKeys.map((key) => table?.[key] || 0).join("|");
function diffPlanningDoc(before, after) {
	if (after.module === "controle") return diffControl(before && before.module === "controle" ? before : null, after);
	if (after.module === "aereos") {
		if (!before || before.module !== "aereos") return [`Catálogo criado com ${after.products.length} produto(s)`];
		const old = new Map(before.products.map((p) => [plain(p.name), p]));
		const now = new Map(after.products.map((p) => [plain(p.name), p]));
		const lines = [];
		for (const [key, product] of now) {
			const prev = old.get(key);
			if (!prev) {
				lines.push(`Produto incluído: ${product.name}`);
				continue;
			}
			const changed = [];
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
	const lines = [];
	const oldItems = new Map(before.items.map((item) => [item.id, item]));
	const newItems = new Map(after.items.map((item) => [item.id, item]));
	const name = (item) => item.group ? `${item.label} (${item.group})` : item.label;
	for (const item of after.items) {
		const prev = oldItems.get(item.id);
		if (!prev) lines.push(`Item incluído: ${name(item)}`);
		else if (prev.label !== item.label || prev.material !== item.material || prev.group !== item.group) lines.push(`Item alterado: ${name(prev)} → ${name(item)}${prev.material !== item.material ? ` · material ${item.material}` : ""}`);
	}
	for (const item of before.items) if (!newItems.has(item.id)) lines.push(`Item excluído: ${name(item)}`);
	const plots = [...new Set([...Object.keys(before.values), ...Object.keys(after.values)])].sort();
	const valueLines = [];
	for (const plot of plots) {
		const a = before.values[plot] || {};
		const b = after.values[plot] || {};
		const changes = [];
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
var materialKey = (value) => plain(value);
var nucleusKey = (value) => clean(value, 20).toUpperCase().replace("NC-VER", "NC-AGV");
var cycleOf = (value) => /SAFRINHA|ALGOD|MILHO/.test(plain(value)) ? "Safrinha" : "Safra";
function isoDate(value) {
	if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
	const text = clean(value, 30);
	const br = text.match(/^(\d{2})[./](\d{2})[./](\d{4})/);
	if (br) return `${br[3]}-${br[2]}-${br[1]}`;
	return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : "";
}
function normalizeControl(input) {
	const raw = input && typeof input === "object" ? input : {};
	const materials = {};
	for (const [from, to] of Object.entries(raw.materials && typeof raw.materials === "object" ? raw.materials : {})) {
		const key = materialKey(from);
		const target = clean(to, 80);
		if (key && target && materialKey(target) !== key) materials[key] = target;
	}
	const centers = {};
	for (const [code, nucleus] of Object.entries(raw.centers && typeof raw.centers === "object" ? raw.centers : {})) {
		const key = clean(code, 10).toUpperCase();
		const value = nucleusKey(nucleus);
		if (key && value) centers[key] = value;
	}
	let n = 0;
	const id = (value, prefix) => clean(value, 40) || `${prefix}-${n += 1}`;
	const stock = (Array.isArray(raw.stock) ? raw.stock : []).map((entry) => {
		const row = entry || {};
		return {
			id: id(row.id, "p"),
			nucleus: nucleusKey(row.nucleus),
			material: clean(row.material, 80),
			cycle: cycleOf(row.cycle),
			quantity: number(row.quantity) ?? 0,
			note: clean(row.note, 200)
		};
	}).filter((row) => row.material && row.nucleus && row.quantity > 0);
	const movements = (Array.isArray(raw.movements) ? raw.movements : []).map((entry) => {
		const row = entry || {};
		return {
			id: id(row.id, "m"),
			date: isoDate(row.date),
			material: clean(row.material, 80),
			document: clean(row.document, 40),
			from: nucleusKey(row.from),
			to: nucleusKey(row.to),
			quantity: number(row.quantity) ?? 0,
			cycle: cycleOf(row.cycle),
			note: clean(row.note, 200)
		};
	}).filter((row) => row.material && row.quantity > 0 && (row.from || row.to));
	const ids = /* @__PURE__ */ new Set();
	for (const row of [...stock, ...movements]) {
		while (ids.has(row.id)) row.id = `${row.id}-x`;
		ids.add(row.id);
	}
	const excluded = [...new Set((Array.isArray(raw.excluded) ? raw.excluded : []).map((value) => clean(value, 40)).filter(Boolean))].sort();
	return {
		module: "controle",
		season: clean(raw.season, 20) || "2026/2027",
		materials,
		centers,
		stock,
		movements,
		purchasesFrom: isoDate(raw.purchasesFrom),
		excluded
	};
}
var purchaseKey = (line) => `${line.doc}/${line.item}`;
function purchaseStatus(control, line) {
	if (control.excluded.includes(purchaseKey(line))) return "excluído";
	if (control.purchasesFrom && line.date && line.date < control.purchasesFrom) return "antes do corte";
	return "controle";
}
var sapNumber = (value) => {
	if (typeof value === "number") return value;
	const text = String(value ?? "").trim();
	if (!text) return 0;
	const n = Number(text.includes(",") ? text.replace(/\./g, "").replace(",", ".") : /^\d{1,3}(\.\d{3})+$/.test(text) ? text.replace(/\./g, "") : text);
	return Number.isFinite(n) ? n : 0;
};
var field = (row, ...names) => {
	const wanted = names.map((name) => plain(name));
	for (const [key, value] of Object.entries(row)) if (wanted.includes(plain(key))) return value;
};
function purchaseLines(rows, season) {
	const out = [];
	for (const row of rows || []) {
		if (!row || typeof row !== "object") continue;
		const group = plain(field(row, "Grp.merc.", "Grupo de mercadorias", "Grp. mercadorias"));
		if (!/FERTIL|CORRETIV/.test(group)) continue;
		const rowSeason = clean(field(row, "Safra"), 20);
		if (rowSeason && rowSeason !== season) continue;
		if (clean(field(row, "Eliminado?", "Eliminado"), 5)) continue;
		const unit = plain(field(row, "UMP", "UM", "Unidade"));
		const factor = unit === "TO" || unit === "TON" || unit === "T" ? 1e3 : 1;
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
			unit: factor === 1e3 ? "TO" : unit || "KG",
			status: clean(field(row, "Código de", "Código de liberação", "Status"), 20)
		});
	}
	return out;
}
function plotCulture(system, cycle) {
	const parts = String(system || "").split("+").map((part) => clean(part).toLocaleUpperCase("pt-BR")).filter(Boolean);
	if (plain(cycle) === "SAFRINHA") return parts.length > 1 ? parts.slice(1).join(" + ") : "";
	return parts[0] || "";
}
function systemCultures(plots) {
	return [...new Set(plots.flatMap((plot) => [plotCulture(plot.system, "Safra"), plotCulture(plot.system, "Safrinha")]).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
}
function buildBalance(input) {
	const { control } = input;
	const cycleFilter = plain(input.cycle || "");
	const cultureFilter = plain(input.culture || "");
	const itemCycle = (item) => plain(item.group) === "SAFRINHA" ? "Safrinha" : "Safra";
	const canonical = /* @__PURE__ */ new Map();
	const kinds = /* @__PURE__ */ new Map();
	for (const plan of [input.corretivos, input.adubacao]) for (const item of plan?.items || []) {
		const name = item.material || item.label;
		const key = materialKey(control.materials[materialKey(name)] || name);
		if (!canonical.has(key)) canonical.set(key, control.materials[materialKey(name)] || name);
		if (!kinds.has(key)) kinds.set(key, plan?.module === "corretivos" ? "Corretivos" : "Adubação");
	}
	const resolve = (name) => {
		const target = control.materials[materialKey(name)];
		const key = materialKey(target || name);
		if (!canonical.has(key)) canonical.set(key, target || name);
		return key;
	};
	const centers = {
		...input.centers,
		...control.centers
	};
	const rows = /* @__PURE__ */ new Map();
	const at = (nucleus, key) => {
		const id = `${nucleus}|${key}`;
		let row = rows.get(id);
		if (!row) {
			row = {
				nucleus,
				material: canonical.get(key) || key,
				kind: kinds.get(key) || "Sem planejamento",
				planned: 0,
				plannedSafra: 0,
				plannedSafrinha: 0,
				stock: 0,
				moveIn: 0,
				moveOut: 0,
				ordered: 0,
				delivered: 0,
				toDeliver: 0,
				available: 0,
				gap: 0,
				demand: 0,
				coverage: null
			};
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
	const inCycle = (cycle) => !cycleFilter || plain(cycle || "Safra") === cycleFilter;
	for (const stock of control.stock) if (inCycle(stock.cycle)) at(stock.nucleus, resolve(stock.material)).stock += stock.quantity;
	for (const move of control.movements) {
		if (!inCycle(move.cycle)) continue;
		const key = resolve(move.material);
		if (move.from) at(move.from, key).moveOut += move.quantity;
		if (move.to) at(move.to, key).moveIn += move.quantity;
	}
	const unlinkedCenters = /* @__PURE__ */ new Map();
	const unplannedMaterials = /* @__PURE__ */ new Map();
	const skipped = {
		beforeCutoff: 0,
		excluded: 0
	};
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
	const round = (value) => Math.round(value * 100) / 100;
	const list = [...rows.values()].map((row) => {
		const available = row.stock + row.moveIn - row.moveOut + row.ordered;
		const gap = row.planned - available;
		return {
			...row,
			planned: round(row.planned),
			plannedSafra: round(row.plannedSafra),
			plannedSafrinha: round(row.plannedSafrinha),
			stock: round(row.stock),
			moveIn: round(row.moveIn),
			moveOut: round(row.moveOut),
			ordered: round(row.ordered),
			delivered: round(row.delivered),
			toDeliver: round(row.toDeliver),
			available: round(available),
			gap: round(gap),
			demand: round(Math.max(0, gap)),
			coverage: row.planned ? Math.round(available / row.planned * 1e3) / 10 : null
		};
	});
	list.sort((a, b) => a.material.localeCompare(b.material, "pt-BR") || a.nucleus.localeCompare(b.nucleus, "pt-BR"));
	return {
		rows: list,
		skipped,
		unlinkedCenters: [...unlinkedCenters.entries()].map(([center, quantity]) => ({
			center,
			quantity: round(quantity)
		})),
		unplannedMaterials: [...unplannedMaterials.entries()].map(([material, quantity]) => ({
			material,
			quantity: round(quantity)
		})).sort((a, b) => b.quantity - a.quantity),
		plannedMaterials: [...kinds.keys()].map((key) => canonical.get(key) || key).sort((a, b) => a.localeCompare(b, "pt-BR"))
	};
}
function diffControl(before, after) {
	if (!before) return [`Controle criado com ${after.stock.length} linha(s) de passagem e ${after.movements.length} movimentação(ões)`];
	const lines = [];
	const kg = (value) => `${fmt(value)} kg`;
	const stockLabel = (row) => `${row.nucleus} · ${row.material} (${row.cycle})`;
	const moveLabel = (row) => `${row.material} ${row.from || "—"} → ${row.to || "—"}${row.document ? ` nota ${row.document}` : ""}`;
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
	for (const key of new Set([...Object.keys(before.materials), ...Object.keys(after.materials)])) if (before.materials[key] !== after.materials[key]) lines.push(after.materials[key] ? `De-para: ${key} → ${after.materials[key]}` : `De-para removido: ${key}`);
	for (const key of new Set([...Object.keys(before.centers), ...Object.keys(after.centers)])) if (before.centers[key] !== after.centers[key]) lines.push(after.centers[key] ? `Centro ${key} → ${after.centers[key]}` : `Centro removido: ${key}`);
	if (before.purchasesFrom !== after.purchasesFrom) lines.push(`Data de corte dos pedidos: ${before.purchasesFrom || "—"} → ${after.purchasesFrom || "—"}`);
	for (const key of after.excluded) if (!before.excluded.includes(key)) lines.push(`Pedido ${key} tirado do controle`);
	for (const key of before.excluded) if (!after.excluded.includes(key)) lines.push(`Pedido ${key} voltou ao controle`);
	return lines.length ? lines : ["Sem mudanças de conteúdo"];
}
//#endregion
export { PlanningDocValidationError, activeKey, buildBalance, caldaText, catalogExportRows, compareComposts, comparePrograms, cultures, diffPlanningDoc, findAerial, groupByActive, isPlanningModule, itemTotal, materialKey, moduleInfo, normalizeCatalog, normalizeControl, normalizePlanningDoc, normalizePlotPlan, normalizeProduct, nutrientKeys, nutrientsPerHa, planExportRows, planRows, planningModules, plotCulture, plotKey, plotModules, purchaseKey, purchaseLines, purchaseStatus, summarizePlan, systemCultures };
