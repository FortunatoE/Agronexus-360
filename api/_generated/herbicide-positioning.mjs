// Arquivo gerado por `npm run build:server`. Não edite à mão.
//#region lib/herbicide-positioning.ts
var noOption = "nenhum";
var noPreviousCrop = "SEM SAFRINHA";
var conditionLabels = {
	prevCrop: "Cultura anterior",
	prevTech: "Tecnologia anterior",
	soyTech: "Tecnologia da soja"
};
var clean = (value, max = 80) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
var plain = (value) => clean(value).normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
var round = (value) => Math.round(value * 1e6) / 1e6;
var PositioningValidationError = class extends Error {
	constructor(..._args) {
		super(..._args);
		this.name = "PositioningValidationError";
	}
};
function previousCrop(plot) {
	const system = plain(plot.prevSystem);
	if (/ALGOD/.test(system)) return "ALGODÃO";
	if (/MILHETO/.test(system)) return "MILHETO";
	if (/MILHO/.test(system)) return "MILHO";
	if (/BRACH/.test(system)) return "BRACHIARIA";
	if (/CAPIM|MOMBA/.test(system)) return "CAPIM";
	return noPreviousCrop;
}
var plotContext = (plot) => ({
	prevCrop: previousCrop(plot),
	prevTech: clean(plot.prevTech, 20) || "—",
	soyTech: clean(plot.soyTech, 20) || "—"
});
var plotKey = (plot) => plain(plot.plot);
function matchesCondition(when, context) {
	return Object.keys(conditionLabels).every((key) => !when[key].length || when[key].some((value) => plain(value) === plain(context[key])));
}
function describeCondition(when) {
	if (when.soyTech.includes("(somente manual)")) return "Só por escolha manual";
	return Object.keys(conditionLabels).filter((key) => when[key].length).map((key) => `${conditionLabels[key]}: ${when[key].join(", ")}`).join(" · ") || "Padrão (todos os talhões)";
}
var describeRecipe = (option) => option.products.map((item) => `${item.product} ${String(item.dose).replace(".", ",")}`).join(" + ") || "—";
var positioningPlots = (base) => base.plots.filter((plot) => clean(plot.soy) && clean(plot.soy) !== "0");
function chooseStage(stage, plot, overrides) {
	const automatic = stage.options.find((option) => matchesCondition(option.when, plotContext(plot)))?.id ?? null;
	const manual = overrides[plotKey(plot)]?.[stage.key];
	if (manual === "nenhum") return {
		optionId: null,
		automaticId: automatic,
		manual: true
	};
	if (manual && stage.options.some((option) => option.id === manual)) return {
		optionId: manual,
		automaticId: automatic,
		manual: manual !== automatic
	};
	return {
		optionId: automatic,
		automaticId: automatic,
		manual: false
	};
}
function planPositioning(positioning, base) {
	return positioningPlots(base).map((plot) => ({
		plot,
		context: plotContext(plot),
		choices: Object.fromEntries(positioning.stages.map((stage) => [stage.key, chooseStage(stage, plot, positioning.overrides)]))
	}));
}
function positioningVolumes(positioning, base) {
	const plan = planPositioning(positioning, base);
	const totals = /* @__PURE__ */ new Map();
	for (const row of plan) for (const stage of positioning.stages) {
		const option = stage.options.find((item) => item.id === row.choices[stage.key]?.optionId);
		for (const item of option?.products || []) {
			const key = `${plain(item.group)}|${plain(item.product)}`;
			const current = totals.get(key) || {
				group: item.group,
				product: item.product,
				volume: 0,
				byStage: {},
				byNucleus: {}
			};
			const volume = item.dose * row.plot.area;
			current.volume = round(current.volume + volume);
			current.byStage[stage.key] = round((current.byStage[stage.key] || 0) + volume);
			current.byNucleus[row.plot.nucleus] = round((current.byNucleus[row.plot.nucleus] || 0) + volume);
			totals.set(key, current);
		}
	}
	return [...totals.values()].sort((a, b) => a.group.localeCompare(b.group) || b.volume - a.volume);
}
function optionUsage(positioning, base) {
	const usage = /* @__PURE__ */ new Map();
	for (const row of planPositioning(positioning, base)) for (const stage of positioning.stages) {
		const choice = row.choices[stage.key];
		const key = `${stage.key}|${choice.optionId ?? "nenhum"}`;
		const current = usage.get(key) || {
			plots: 0,
			area: 0,
			manual: 0
		};
		current.plots += 1;
		current.area = round(current.area + row.plot.area);
		if (choice.manual) current.manual += 1;
		usage.set(key, current);
	}
	return usage;
}
var list = (value) => [...new Set((Array.isArray(value) ? value : []).map((item) => clean(item, 40)).filter(Boolean))].slice(0, 100);
function normalizePositioning(input) {
	const value = input && typeof input === "object" ? input : {};
	const stageKeys = /* @__PURE__ */ new Set();
	const stages = (Array.isArray(value.stages) ? value.stages : []).slice(0, 30).map((stage, index) => {
		let key = clean(stage?.key, 40) || `e${index}`;
		while (stageKeys.has(key)) key = `${key}_`;
		stageKeys.add(key);
		const optionIds = /* @__PURE__ */ new Set();
		const options = (Array.isArray(stage?.options) ? stage.options : []).slice(0, 40).map((option, optionIndex) => {
			let id = clean(option?.id, 40) || `o${optionIndex}`;
			while (optionIds.has(id) || id === "nenhum") id = `${id}_`;
			optionIds.add(id);
			const seen = /* @__PURE__ */ new Set();
			const products = (Array.isArray(option?.products) ? option.products : []).slice(0, 40).map((item) => {
				const dose = Number(String(item?.dose ?? "").replace(",", "."));
				return {
					group: clean(item?.group, 40) || "Herbicida",
					product: clean(item?.product).toLocaleUpperCase("pt-BR"),
					dose: Number.isFinite(dose) && dose > 0 ? round(dose) : 0
				};
			}).filter((item) => {
				const productKey = plain(item.product);
				if (!item.product || !item.dose || seen.has(productKey)) return false;
				seen.add(productKey);
				return true;
			});
			const when = option?.when || {};
			return {
				id,
				name: clean(option?.name, 80) || `Opção ${optionIndex + 1}`,
				when: {
					prevCrop: list(when.prevCrop),
					prevTech: list(when.prevTech),
					soyTech: list(when.soyTech)
				},
				products
			};
		});
		const dae = stage?.dae === null || stage?.dae === void 0 || String(stage.dae).trim() === "" ? null : Number(stage.dae);
		return {
			key,
			label: clean(stage?.label, 80) || `Etapa ${index + 1}`,
			timing: clean(stage?.timing, 60),
			dae: dae !== null && Number.isFinite(dae) ? Math.round(dae) : null,
			options
		};
	});
	const overrides = {};
	for (const [plot, choices] of Object.entries(value.overrides || {}).slice(0, 5e3)) {
		const kept = {};
		for (const [stageKey, optionId] of Object.entries(choices || {})) {
			const stage = stages.find((item) => item.key === stageKey);
			if (stage && (optionId === "nenhum" || stage.options.some((option) => option.id === optionId))) kept[stageKey] = String(optionId);
		}
		if (Object.keys(kept).length) overrides[plain(plot)] = kept;
	}
	if (!stages.length) throw new PositioningValidationError("O posicionamento precisa de ao menos uma etapa.");
	return {
		stages,
		overrides
	};
}
function positioningExport(positioning, base) {
	const plan = planPositioning(positioning, base);
	const optionOf = (stage, id) => stage.options.find((option) => option.id === id);
	return {
		plots: plan.map((row) => {
			const line = {
				NUCLEO: row.plot.nucleus,
				FAZENDA: row.plot.farm,
				TL: row.plot.plot,
				AREA: row.plot.area,
				"CULTURA SAFRA ANTERIOR": row.plot.prevSystem,
				"VARIEDADE SAFRA ANTERIOR": row.plot.prevSafrinha,
				"TEC ANTERIOR": row.plot.prevTech,
				SOJA: row.plot.soy,
				TEC2: row.plot.soyTech
			};
			for (const stage of positioning.stages) {
				const option = optionOf(stage, row.choices[stage.key].optionId);
				line[stage.label] = option ? `${option.name}${row.choices[stage.key].manual ? " (ajustado)" : ""}` : "—";
			}
			return line;
		}),
		doses: plan.flatMap((row) => positioning.stages.flatMap((stage) => (optionOf(stage, row.choices[stage.key].optionId)?.products || []).map((item) => ({
			NUCLEO: row.plot.nucleus,
			TL: row.plot.plot,
			AREA: row.plot.area,
			Etapa: stage.label,
			Momento: stage.timing,
			Opção: optionOf(stage, row.choices[stage.key].optionId)?.name || "",
			Grupo: item.group,
			Produto: item.product,
			Dose: item.dose,
			Volume: round(item.dose * row.plot.area)
		})))),
		rules: positioning.stages.flatMap((stage) => stage.options.map((option, index) => ({
			Etapa: stage.label,
			Momento: stage.timing,
			Prioridade: index + 1,
			Opção: option.name,
			Condição: describeCondition(option.when),
			Receita: describeRecipe(option)
		}))),
		volumes: positioningVolumes(positioning, base).map((item) => ({
			Grupo: item.group,
			Produto: item.product,
			Volume: item.volume,
			...Object.fromEntries(Object.entries(item.byNucleus).sort())
		}))
	};
}
function stageProducts(stage) {
	const seen = /* @__PURE__ */ new Map();
	for (const option of stage.options) for (const item of option.products) if (!seen.has(plain(item.product))) seen.set(plain(item.product), item.product);
	return [...seen.values()];
}
function doseIn(stage, optionId, product) {
	return stage.options.find((item) => item.id === optionId)?.products.find((item) => plain(item.product) === plain(product))?.dose ?? null;
}
function positioningSheet(positioning, base) {
	const context = [
		"NUCLEO",
		"FAZENDA",
		"TL",
		"AREA",
		"CULTURA",
		"CULTURA SAFRA ANTERIOR",
		"VARIEDADE SAFRA ANTERIOR",
		"SOJA",
		"TEC2"
	];
	const columns = positioning.stages.flatMap((stage) => stageProducts(stage).map((product) => ({
		stage,
		product
	})));
	const blank = context.map(() => "");
	const header = [
		[
			...blank.slice(0, -1),
			"DAE",
			...columns.map(({ stage }) => (stage.dae ?? stage.timing) || "")
		],
		[
			...blank.slice(0, -1),
			"ETAPA",
			...columns.map(({ stage }) => stage.label)
		],
		[...context, ...columns.map(({ product }) => product)]
	];
	const rows = planPositioning(positioning, base).map((row) => [
		row.plot.nucleus,
		row.plot.farm,
		row.plot.plot,
		row.plot.area,
		row.plot.system,
		row.plot.prevSystem,
		row.plot.prevSafrinha,
		row.plot.soy,
		row.plot.soyTech,
		...columns.map(({ stage, product }) => doseIn(stage, row.choices[stage.key].optionId, product) ?? "")
	]);
	return [...header, ...rows];
}
var manualOnly = {
	prevCrop: [],
	prevTech: [],
	soyTech: ["(somente manual)"]
};
var recipeKey = (products) => products.map((item) => `${plain(item.product)}:${item.dose}`).sort().join("|");
function assign(positioning, plot, stage, optionId) {
	const key = plotKey(plot);
	const automatic = chooseStage(stage, plot, {}).optionId;
	const current = { ...positioning.overrides[key] || {} };
	if (optionId === automatic) delete current[stage.key];
	else current[stage.key] = optionId ?? "nenhum";
	if (Object.keys(current).length) positioning.overrides[key] = current;
	else delete positioning.overrides[key];
}
function copyPositioning(positioning, base, request) {
	const next = structuredClone(positioning);
	const plots = positioningPlots(base);
	const byKey = new Map(plots.map((plot) => [plotKey(plot), plot]));
	const source = byKey.get(plain(request.source));
	if (!source) return {
		positioning: next,
		changed: 0,
		created: 0
	};
	const targets = request.targets.map((code) => byKey.get(plain(code))).filter((plot) => Boolean(plot) && plotKey(plot) !== plotKey(source));
	const stages = request.mode === "linha" ? next.stages : next.stages.filter((stage) => stage.key === request.stageKey);
	let changed = 0;
	let created = 0;
	for (const stage of stages) {
		const sourceChoice = chooseStage(stage, source, next.overrides).optionId;
		for (const plot of targets) {
			const before = chooseStage(stage, plot, next.overrides).optionId;
			if (request.mode !== "coluna") {
				if (before === sourceChoice) continue;
				assign(next, plot, stage, sourceChoice);
				changed += 1;
				continue;
			}
			const product = request.product || "";
			const sourceItem = stage.options.find((option) => option.id === sourceChoice)?.products.find((item) => plain(item.product) === plain(product));
			const option = stage.options.find((item) => item.id === before);
			const products = (option?.products || []).filter((item) => plain(item.product) !== plain(product));
			if (sourceItem) products.push({ ...sourceItem });
			if (recipeKey(products) === recipeKey(option?.products || [])) continue;
			let target = products.length ? stage.options.find((item) => recipeKey(item.products) === recipeKey(products)) : void 0;
			if (products.length && !target) {
				target = {
					id: `aj${stage.options.length + 1}-${created + 1}`,
					name: `${option?.name ?? "Ajuste"} · ${sourceItem ? `${sourceItem.product} ${String(sourceItem.dose).replace(".", ",")}` : `sem ${product}`}`,
					when: structuredClone(manualOnly),
					products
				};
				stage.options.push(target);
				created += 1;
			}
			assign(next, plot, stage, target?.id ?? null);
			changed += 1;
		}
	}
	return {
		positioning: next,
		changed,
		created
	};
}
//#endregion
export { PositioningValidationError, chooseStage, conditionLabels, copyPositioning, describeCondition, describeRecipe, doseIn, manualOnly, matchesCondition, noOption, noPreviousCrop, normalizePositioning, optionUsage, planPositioning, plotContext, plotKey, positioningExport, positioningPlots, positioningSheet, positioningVolumes, previousCrop, stageProducts };
