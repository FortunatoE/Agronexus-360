// Arquivo gerado por `npm run build:server`. Não edite à mão.
//#region lib/planning-sheets.ts
var planningModules = [
	"preparo",
	"corretivos",
	"adubacao",
	"aereos"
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
	return {
		module,
		season: clean(raw.season, 20) || "2026/2027",
		items,
		values,
		nutrients
	};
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
	if (!before || before.module === "aereos") return [`Planilha criada com ${after.items.length} item(ns) e ${Object.keys(after.values).length} talhão(ões) com valores`];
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
	return lines.length ? lines : ["Sem mudanças de conteúdo"];
}
//#endregion
export { PlanningDocValidationError, activeKey, caldaText, catalogExportRows, cultures, diffPlanningDoc, findAerial, groupByActive, isPlanningModule, itemTotal, moduleInfo, normalizeCatalog, normalizePlanningDoc, normalizePlotPlan, normalizeProduct, nutrientKeys, nutrientsPerHa, planExportRows, planRows, planningModules, plotKey, plotModules, summarizePlan };
