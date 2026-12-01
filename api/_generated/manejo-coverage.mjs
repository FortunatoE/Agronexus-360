// Arquivo gerado por `npm run build:server`. Não edite à mão.
import { divisionRoot } from "./plot-base.mjs";
//#region lib/manejo-coverage.ts
var coverageModes = [
	{
		mode: "manejoSoja",
		label: "Manejo da soja do talhão",
		help: "Talhões cujo campo “Manejo soja” na base é um dos escolhidos."
	},
	{
		mode: "tecnologia",
		label: "Tecnologia",
		help: "Talhões com a tecnologia escolhida (soja: TEC2; safrinha: TEC3)."
	},
	{
		mode: "variedade",
		label: "Variedade",
		help: "Talhões plantados com uma das variedades escolhidas."
	},
	{
		mode: "cultura",
		label: "Toda a cultura",
		help: "Todos os talhões da cultura (na safrinha, pelo sistema do talhão)."
	},
	{
		mode: "lista",
		label: "Lista de talhões",
		help: "Talhões escolhidos um a um."
	}
];
var soyManejos = [
	"Padrão",
	"Regenerativo",
	"Aphelenchoides"
];
var plain = (value) => String(value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[\s-]+/g, "").toUpperCase();
function normalizeCoverage(input) {
	const value = input && typeof input === "object" ? input : {};
	return {
		mode: coverageModes.some((item) => item.mode === value.mode) ? value.mode : "lista",
		crop: value.crop === "safrinha" ? "safrinha" : "soja",
		values: [...new Set((Array.isArray(value.values) ? value.values : []).map((item) => String(item ?? "").replace(/\s+/g, " ").trim().slice(0, 80)).filter(Boolean))].slice(0, 200)
	};
}
var plotSoyManejos = (plot) => String(plot.soyManejo || "").split("+").map((item) => item.trim()).filter(Boolean);
var cropVariety = (plot, crop) => crop === "soja" ? plot.soy : plot.safrinha;
var cropTech = (plot, crop) => crop === "soja" ? plot.soyTech : plot.safrinhaTech;
var hasCrop = (plot, crop) => Boolean(cropVariety(plot, crop)) && cropVariety(plot, crop) !== "0";
function matches(plot, coverage, varietyKeys, base) {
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
var toManejoPlot = (plot, crop) => ({
	nucleus: plot.nucleus,
	farm: plot.farm,
	plot: plot.plot,
	area: plot.area,
	variety: cropVariety(plot, crop),
	tech: cropTech(plot, crop)
});
function resolveCoverage(design, base, claimed = /* @__PURE__ */ new Set()) {
	const coverage = normalizeCoverage(design.coverage);
	if (!base) return {
		plots: design.plots,
		fromBase: false,
		missing: [],
		unusedValues: []
	};
	if (coverage.mode === "lista") {
		const plots = [];
		const missing = [];
		const taken = /* @__PURE__ */ new Set();
		const claimedKeys = new Set([...claimed].map(plain));
		for (const item of design.plots) {
			const code = plain(item.plot);
			const isRoot = plain(divisionRoot(item.plot)) === code;
			const found = base.plots.filter((plot) => plain(plot.plot) === code || isRoot && plain(divisionRoot(plot.plot)) === code && !claimedKeys.has(plain(plot.plot)));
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
		return {
			plots,
			fromBase: true,
			missing,
			unusedValues: []
		};
	}
	const varietyKeys = new Set(coverage.values.map(plain));
	return {
		plots: base.plots.filter((plot) => matches(plot, coverage, varietyKeys, base)).map((plot) => toManejoPlot(plot, coverage.crop)),
		fromBase: true,
		missing: [],
		unusedValues: coverage.mode === "cultura" && coverage.crop === "soja" ? [] : coverage.values.filter((value) => !base.plots.some((plot) => matches(plot, {
			...coverage,
			values: [value]
		}, new Set([plain(value)]), base)))
	};
}
function coverageOptions(base, coverage) {
	if (!base) return [];
	const sorted = (list) => [...new Set(list.filter((item) => item && item !== "0"))].sort((a, b) => a.localeCompare(b, "pt-BR"));
	if (coverage.mode === "manejoSoja") return soyManejos;
	if (coverage.mode === "tecnologia") return sorted(base.plots.filter((plot) => hasCrop(plot, coverage.crop)).map((plot) => cropTech(plot, coverage.crop)));
	if (coverage.mode === "variedade") return sorted(base.plots.map((plot) => cropVariety(plot, coverage.crop)));
	if (coverage.mode === "cultura" && coverage.crop === "safrinha") return [
		"ALGODÃO",
		"MILHO",
		"BRACHIARA",
		"MILHETO"
	];
	return [];
}
function describeCoverage(coverage) {
	const value = normalizeCoverage(coverage);
	const crop = value.crop === "soja" ? "soja" : "safrinha";
	if (value.mode === "manejoSoja") return `Manejo da soja: ${value.values.join(", ") || "—"}`;
	if (value.mode === "tecnologia") return `Tecnologia da ${crop}: ${value.values.join(", ") || "—"}`;
	if (value.mode === "variedade") return `Variedades da ${crop}: ${value.values.length}`;
	if (value.mode === "cultura") return value.crop === "soja" ? "Toda a soja" : `Toda a safrinha de ${value.values.join(", ").toLocaleLowerCase("pt-BR") || "—"}`;
	return "Lista de talhões";
}
function culturePlots(base, culture) {
	const key = plain(culture);
	if (key.startsWith("ALGOD")) return base.plots.filter((plot) => /ALGOD/.test(plain(plot.system)) && hasCrop(plot, "safrinha"));
	if (key.startsWith("MILHO")) return base.plots.filter((plot) => /MILHO/.test(plain(plot.system)) && !/MILHETO/.test(plain(plot.system)) && hasCrop(plot, "safrinha"));
	return base.plots.filter((plot) => hasCrop(plot, "soja") && plain(plot.soy) !== "OUTROS");
}
function coverageGaps(designs, base, culture) {
	const universe = culturePlots(base, culture);
	const crop = /^(ALGOD|MILHO)/.test(plain(culture)) ? "safrinha" : "soja";
	const families = [...new Set(designs.filter((design) => plain(design.culture) === plain(culture)).map((design) => design.family))];
	const round = (value) => Math.round(value * 100) / 100;
	return families.map((family) => {
		const covered = new Set(designs.filter((design) => plain(design.culture) === plain(culture) && design.family === family).flatMap((design) => design.plots.map((plot) => plain(plot.plot))));
		const inside = universe.filter((plot) => covered.has(plain(plot.plot)));
		const missing = universe.filter((plot) => !covered.has(plain(plot.plot)));
		const groups = /* @__PURE__ */ new Map();
		for (const plot of missing) {
			const variety = cropVariety(plot, crop) || "—";
			const tech = cropTech(plot, crop) || "—";
			const group = groups.get(`${variety}|${tech}`) || {
				variety,
				tech,
				plots: [],
				area: 0
			};
			group.plots.push(plot.plot);
			group.area = round(group.area + plot.area);
			groups.set(`${variety}|${tech}`, group);
		}
		return {
			family,
			total: {
				plots: universe.length,
				area: round(universe.reduce((sum, plot) => sum + plot.area, 0))
			},
			covered: {
				plots: inside.length,
				area: round(inside.reduce((sum, plot) => sum + plot.area, 0))
			},
			missing,
			byVariety: [...groups.values()].sort((a, b) => b.area - a.area)
		};
	});
}
//#endregion
export { coverageGaps, coverageModes, coverageOptions, culturePlots, describeCoverage, normalizeCoverage, plotSoyManejos, resolveCoverage, soyManejos };
