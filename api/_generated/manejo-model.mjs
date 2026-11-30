// Arquivo gerado por `npm run build:server`. Não edite à mão.
import { normalizeCoverage } from "./manejo-coverage.mjs";
import { normalizePositioning } from "./herbicide-positioning.mjs";
//#region lib/manejo-model.ts
var formats = [
	"receita",
	"talhao",
	"variedade",
	"tratamento",
	"posicionamento"
];
var units = ["dose/ha", "dose/100 kg"];
var clean = (value, max = 120) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
var round = (value) => Math.round(value * 1e6) / 1e6;
function amount(value) {
	const n = typeof value === "number" ? value : Number(String(value ?? "").replace(",", "."));
	return Number.isFinite(n) && n > 0 ? round(n) : 0;
}
var ManejoValidationError = class extends Error {
	constructor(..._args) {
		super(..._args);
		this.name = "ManejoValidationError";
	}
};
function normalizeDesign(input) {
	const value = input && typeof input === "object" ? input : {};
	const name = clean(value.name, 120);
	const culture = clean(value.culture, 60);
	if (!name) throw new ManejoValidationError("Dê um nome ao manejo.");
	if (!culture) throw new ManejoValidationError("Informe a cultura.");
	const seen = /* @__PURE__ */ new Set();
	const applications = (Array.isArray(value.applications) ? value.applications : []).slice(0, 80).map((item, index) => {
		let key = clean(item?.key, 40) || `n${index}`;
		while (seen.has(key)) key = `${key}_`;
		seen.add(key);
		const dae = item?.dae === null || item?.dae === void 0 || String(item.dae).trim() === "" ? null : Number(item.dae);
		return {
			key,
			label: clean(item?.label, 80) || `Aplicação ${index + 1}`,
			timing: clean(item?.timing, 60),
			dae: dae !== null && Number.isFinite(dae) ? Math.round(dae) : null,
			unit: units.includes(String(item?.unit)) ? String(item?.unit) : "dose/ha"
		};
	});
	const keys = new Set(applications.map((application) => application.key));
	const productIds = /* @__PURE__ */ new Set();
	const products = [];
	for (const item of (Array.isArray(value.products) ? value.products : []).slice(0, 300)) {
		const product = clean(item?.product, 80).toLocaleUpperCase("pt-BR");
		if (!product) continue;
		const group = clean(item?.group, 40) || "Sem grupo";
		const id = `${group.toLocaleLowerCase("pt-BR")}|${product}`;
		if (productIds.has(id)) throw new ManejoValidationError(`${product} aparece duas vezes em ${group}.`);
		productIds.add(id);
		const doses = {};
		for (const [key, dose] of Object.entries(item?.doses || {})) if (keys.has(key) && amount(dose)) doses[key] = amount(dose);
		const values = Object.values(doses);
		products.push({
			group,
			product,
			doses,
			total: round(values.reduce((sum, dose) => sum + dose, 0)),
			applications: values.length
		});
	}
	const plots = (Array.isArray(value.plots) ? value.plots : []).slice(0, 2e3).map((plot) => ({
		nucleus: clean(plot?.nucleus, 40),
		farm: clean(plot?.farm, 80),
		plot: clean(plot?.plot, 40),
		area: amount(plot?.area),
		variety: clean(plot?.variety, 80),
		tech: clean(plot?.tech, 40)
	})).filter((plot) => plot.plot);
	const varieties = [...new Set((Array.isArray(value.varieties) ? value.varieties : []).map((item) => clean(item, 80)).filter(Boolean))].slice(0, 200);
	const format = formats.includes(value.format) ? value.format : "receita";
	if (format === "posicionamento") {
		const positioning = normalizePositioning(value.positioning);
		return {
			id: clean(value.id, 80),
			culture,
			family: clean(value.family, 40) || "Herbicida",
			name,
			format,
			sheet: clean(value.sheet, 120),
			applications: positioning.stages.map((stage) => ({
				key: stage.key,
				label: stage.label,
				timing: stage.timing,
				dae: stage.dae,
				unit: "dose/ha"
			})),
			products: [],
			plots: [],
			varieties: [],
			note: clean(value.note, 300),
			coverage: normalizeCoverage({
				mode: "cultura",
				crop: "soja",
				values: []
			}),
			positioning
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
		coverage: normalizeCoverage(value.coverage)
	};
}
var designArea = (design) => round(design.plots.reduce((sum, plot) => sum + plot.area, 0));
function designGrid(design) {
	const area = designArea(design);
	const header = [
		"Grupo",
		"Produto",
		...design.applications.map((application) => [
			application.label,
			application.timing,
			application.unit !== "dose/ha" ? application.unit : ""
		].filter(Boolean).join(" · ")),
		"Total/ha",
		"Nº aplicações"
	];
	if (area) header.push("Volume");
	const rows = design.products.map((product) => {
		const perHectare = round(design.applications.filter((application) => application.unit === "dose/ha").reduce((sum, application) => sum + (product.doses[application.key] || 0), 0));
		const row = [
			product.group,
			product.product,
			...design.applications.map((application) => product.doses[application.key] ?? null),
			perHectare || null,
			product.applications
		];
		if (area) row.push(perHectare ? round(perHectare * area) : null);
		return row;
	});
	return [
		[`${design.culture} · ${design.family} · ${design.name}`],
		[area ? `${design.plots.length} talhões · ${area} ha` : design.varieties.length ? `Variedades: ${design.varieties.join(", ")}` : ""],
		[],
		header,
		...rows
	];
}
function designRows(design) {
	const area = designArea(design);
	return design.products.flatMap((product) => design.applications.filter((application) => (product.doses[application.key] || 0) > 0).map((application) => ({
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
		Variedades: design.varieties.join(", ")
	})));
}
function designPlotRows(design) {
	return design.plots.map((plot) => ({
		Cultura: design.culture,
		Manejo: design.name,
		"Núcleo": plot.nucleus,
		Fazenda: plot.farm,
		"Talhão": plot.plot,
		"Área (ha)": plot.area,
		Variedade: plot.variety,
		Tecnologia: plot.tech
	}));
}
function sheetName(name, used) {
	const base = name.replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 28) || "Manejo";
	let candidate = base;
	for (let index = 2; used.has(candidate.toLocaleLowerCase("pt-BR")); index += 1) candidate = `${base.slice(0, 26)} ${index}`;
	used.add(candidate.toLocaleLowerCase("pt-BR"));
	return candidate;
}
//#endregion
export { ManejoValidationError, designGrid, designPlotRows, designRows, normalizeDesign, sheetName };
