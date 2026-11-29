// Arquivo gerado por `npm run build:server`. Não edite à mão.
//#region lib/material-dimension.ts
function normalizeMaterial(value) {
	return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}
//#endregion
//#region lib/merchandise-group.ts
var noMerchandiseGroup = "Sem grupo";
function canonicalGroup(value) {
	const text = String(value ?? "").trim().replace(/\s+/g, " ").toLocaleUpperCase("pt-BR");
	return !text || text === "Sem grupo".toLocaleUpperCase("pt-BR") ? noMerchandiseGroup : text;
}
var noSubgroup = "Sem subgrupo";
function canonicalSubgroup(value) {
	const text = canonicalGroup(value);
	return text === "Sem grupo" || text === "Sem subgrupo".toLocaleUpperCase("pt-BR") ? noSubgroup : text;
}
//#endregion
//#region lib/pending-order-fields.mjs
var pendingOrderDetailFields = {
	orderDate: {
		key: "od",
		aliases: [
			"Data Ped",
			"Dt. Ped",
			"Data pedido",
			"Dt. pedido",
			"Data do pedido",
			"Data de emissão",
			"Data do documento",
			"Data documento",
			"Data doc.",
			"Dt. doc.",
			"Data doc.compra",
			"Data do documento de compras",
			"Data de criação do pedido"
		]
	},
	item: {
		key: "oi",
		aliases: [
			"Item",
			"Item Ped",
			"Item do pedido",
			"Item do documento de compras"
		]
	},
	ordered: {
		key: "oq",
		aliases: [
			"Qtd.pedido",
			"Qtd. ped.",
			"Qtde. pedido",
			"Qtde. ped.",
			"Qtd. do pedido",
			"Quantidade do pedido",
			"Quantidade pedida",
			"Quantidade pedido"
		]
	},
	delivered: {
		key: "dq",
		aliases: [
			"Qtde. Forn",
			"Qtd. Forn",
			"Qtd. entregue",
			"Qtde. entregue",
			"Quantidade entregue",
			"Qtd. fornecida",
			"Qtde. fornecida",
			"Quantidade fornecida",
			"Qtd. recebida",
			"Quantidade recebida"
		]
	},
	remaining: {
		key: "rq",
		aliases: [
			"Saldo Forn",
			"Saldo fornecedor",
			"Saldo fornecer",
			"Saldo a fornecer",
			"Falta entregar",
			"Saldo pendente",
			"Qtd. em aberto",
			"Quantidade em aberto"
		]
	}
};
var pendingOrderQuantityAliases = [
	...pendingOrderDetailFields.remaining.aliases,
	...pendingOrderDetailFields.ordered.aliases,
	"Volume solicitado",
	"Quantidade"
];
//#endregion
//#region lib/sap-logistics-fields.mjs
var sapOrderHeaders = [
	"Pedido",
	"Nº pedido",
	"No pedido",
	"Doc.compra",
	"Doc.compras",
	"Documento de compra",
	"Documento de compras",
	"Nº doc.compras",
	"EBELN"
];
var sapItemHeaders = [
	"Item",
	"Item Ped",
	"Item do pedido",
	"Item do documento de compras",
	"Item do doc.compras",
	"EBELP"
];
var sapUnitHeaders = [
	"UMB",
	"UMP",
	"UM",
	"U",
	"Unidade",
	"Und",
	"Unidade de medida",
	"Unidade de medida base"
];
var sapLotHeaders = [
	"Lote SAP",
	"Lote",
	"Batch",
	"CHARG"
];
var sapTransitQuantityHeaders = [
	"Estoque em trânsito",
	"Estoque em trâns.",
	"Estoque em trânsit.",
	"Qtd. em trânsito",
	"Qtd.trânsito",
	"Saldo em trânsito",
	"Quantidade em trânsito",
	"Qtd. trâns.",
	"Quantidade",
	"Qtd.pedido",
	"Saldo ajustado"
];
var sapTransitDestinationHeaders = [
	"Centro receptor",
	"Centro recebedor",
	"Centro destino",
	"Centro de destino",
	"Planta receptora"
];
var sapTransitSupplierHeaders = [
	"CFor",
	"Centro fornecedor",
	"Centro fornec.",
	"Centro de fornecimento",
	"Centro expedidor"
];
//#endregion
//#region lib/reconciliation.ts
var productFields = {
	planning: [
		"Produto",
		"Material planejado",
		"Produto planejado",
		"Texto material",
		"Descrição material",
		"Descricao material"
	],
	stock: [
		"Texto breve material",
		"INSUMO",
		"Descrição material",
		"Descricao material",
		"Produto"
	],
	transit: [
		"Texto breve material",
		"INSUMO",
		"Descrição material",
		"Descricao material",
		"Produto"
	],
	consumption: [
		"Texto material",
		"Texto breve material",
		"INSUMO",
		"Descrição material",
		"Descricao material",
		"Produto"
	],
	pending: [
		"Descrição Material",
		"Descricao Material",
		"Produto solicitado",
		"Material solicitado",
		"Texto material",
		"Texto breve material"
	]
};
var quantityFields = {
	planning: [
		"Qtde. talhão",
		"Qtde talhão",
		"Volume ajustado (produto) padrão",
		"Quantidade"
	],
	stock: [
		"Util.livre",
		"Utilização livre",
		"Utiliza��o livre",
		"Utilizacao livre",
		"Saldo ajustado",
		"Estoque"
	],
	transit: sapTransitQuantityHeaders,
	consumption: [
		"Qtd.retirada",
		"Qtd retirada",
		"Quantidade",
		"Saldo ajustado"
	],
	pending: pendingOrderQuantityAliases
};
function headerKey(value) {
	return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\uFFFD/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}
var compactAliasMap = {
	...Object.fromEntries(sapOrderHeaders.map((alias) => [headerKey(alias), "or"])),
	...Object.fromEntries(sapUnitHeaders.map((alias) => [headerKey(alias), "um"])),
	...Object.fromEntries(sapLotHeaders.map((alias) => [headerKey(alias), "lot"])),
	...Object.fromEntries(sapTransitQuantityHeaders.map((alias) => [headerKey(alias), "q"])),
	...Object.fromEntries(sapTransitDestinationHeaders.map((alias) => [headerKey(alias), "tc"])),
	...Object.fromEntries(sapTransitSupplierHeaders.map((alias) => [headerKey(alias), "sc"])),
	STATUS: "s",
	SITUACAO: "s",
	CLASSIFICACAO: "cl",
	TIPO: "cl",
	PRODUTO: "p",
	MATERIALPLANEJADO: "p",
	PRODUTOPLANEJADO: "p",
	TEXTOMATERIAL: "p",
	DESCRICAOMATERIAL: "p",
	TEXTOBREVEMATERIAL: "p",
	INSUMO: "p",
	PRODUTOSOLICITADO: "p",
	MATERIALSOLICITADO: "p",
	QTDETALHAO: "q",
	QUANTIDADE: "q",
	UTILLIVRE: "q",
	UTILIZACAOLIVRE: "q",
	SALDOAJUSTADO: "q",
	ESTOQUE: "q",
	QTDRETIRADA: "q",
	SALDOFORN: "q",
	SALDOFORNECEDOR: "q",
	QTDPEDIDO: "q",
	VOLUMESOLICITADO: "q",
	VOLUMEAJUSTADOPRODUTOPADRAO: "aq",
	MATERIAL: "c",
	CODIGOMATERIAL: "c",
	MAT: "c",
	WBSELEMENT: "w",
	WBS: "w",
	ELEMENTOPEP: "w",
	ELEMENTOWBS: "w",
	DEFPROJ: "w",
	PROJETO: "w",
	CEN: "ce",
	CENTRO: "ce",
	FAZENDA: "ce",
	NOMEFAZENDA: "ce",
	TALHAO: "t",
	CULTURA: "cu",
	CULTURA1: "cu",
	CICLOPLANTIO: "cy",
	CICLO: "cy",
	NUCLEO: "n",
	DEP: "d",
	DEPOSITO: "d",
	NOMEESTESP: "op",
	ARMAZEM: "op",
	LOCALESTESP: "ct",
	CIDADE: "ct",
	DIAGREDE: "dg",
	DIAGRAMA: "dg",
	TAR: "ta",
	OPERACAO: "ta",
	OPERACOES: "ta",
	DESCROPERACAO: "ta",
	ATIVIDADE: "ac",
	AREAEXECUTARHA: "pa",
	HAPLANTIO: "pa",
	HATALHAO: "pa",
	AREAEXECUTADA: "aa",
	QTDEEXECUTADA: "aa",
	DATADEPLANTIO: "pd",
	DATAPLANTIO: "pd",
	DTPLANTIO: "pd",
	PLANTIO: "pd",
	QTDNECESS: "nq",
	QUANTIDADENECESSARIA: "nq",
	DTAPLICACAO: "ad",
	DATAPREVISTA: "ad",
	DATAPLANEJADA: "ad",
	DATAAPLICACAO: "ad",
	DATA: "ad",
	DTREMPED: "rd",
	DATAREMESSA: "rd",
	PREVISAODEUTILIZACAO: "rd",
	PEDIDO: "or",
	NOPEDIDO: "or",
	DOCUMENTO: "or",
	DOCCOMPRA: "or",
	SOLICITACAO: "or",
	DTVALIDADE: "ex",
	DATADEVALIDADE: "ex",
	DATAVALIDADE: "ex",
	VALIDADE: "ex",
	VALORTOTAL: "va",
	VALTOTAL: "va",
	VALOR: "va",
	VALESTOQUE: "va",
	VALORESTOQUE: "va",
	ELIMINADO: "el",
	CANCELADO: "el"
};
var compactAliasCache = /* @__PURE__ */ new Map();
function compactKeyForAlias(alias) {
	if (compactAliasCache.has(alias)) return compactAliasCache.get(alias);
	const key = compactAliasMap[headerKey(alias)];
	compactAliasCache.set(alias, key);
	return key;
}
function readValue(row, ...aliases) {
	if (row._c === 1) {
		for (const alias of aliases) {
			const compactKey = compactKeyForAlias(alias);
			const value = compactKey ? row[compactKey] : void 0;
			if (value !== void 0 && value !== null && (typeof value === "number" || String(value).trim())) return value;
		}
		return;
	}
	for (const alias of aliases) {
		const candidate = headerKey(alias);
		const header = Object.keys(row).find((key) => {
			const current = headerKey(key);
			return current === candidate || candidate.length > 7 && current.startsWith(candidate);
		});
		const value = header ? row[header] : void 0;
		if (value !== void 0 && value !== null && (typeof value === "number" || String(value).trim())) return value;
	}
}
function readText(row, ...aliases) {
	const value = readValue(row, ...aliases);
	if (value !== void 0) return String(value).trim();
	return "";
}
function numberFrom(value) {
	if (typeof value === "number") return Number.isFinite(value) ? value : 0;
	const raw = String(value ?? "").trim().replace(/\s/g, "").replace(/[^0-9,.-]/g, "");
	if (!raw) return 0;
	const normalized = raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : /^-?\d{1,3}(\.\d{3})+$/.test(raw) ? raw.replace(/\./g, "") : raw;
	const result = Number(normalized);
	return Number.isFinite(result) ? result : 0;
}
function readPendingOrderDetails(row) {
	const field = (name) => {
		const { key, aliases } = pendingOrderDetailFields[name];
		return row._c === 1 ? row[key] : readValue(row, ...aliases);
	};
	const quantity = (value) => (typeof value === "number" ? Number.isFinite(value) : /\d/.test(String(value ?? ""))) ? numberFrom(value) : null;
	const ordered = quantity(field("ordered"));
	const delivered = quantity(field("delivered"));
	const remaining = quantity(field("remaining"));
	return {
		item: String(field("item") ?? "").trim(),
		ordered: ordered ?? (delivered !== null && remaining !== null ? delivered + remaining : null),
		delivered: delivered ?? (ordered !== null && remaining !== null && ordered >= remaining ? ordered - remaining : null),
		remaining: remaining ?? (ordered !== null && delivered !== null ? Math.max(0, ordered - delivered) : null),
		recordedQuantity: row._c === 1 && ordered === null && delivered === null && remaining === null ? quantity(row.q) : null
	};
}
function readNumber(row, ...aliases) {
	return numberFrom(readValue(row, ...aliases));
}
function wbsFrom(row) {
	return readText(row, "WBS element", "WBS", "Elemento PEP", "Elemento WBS", "Def.proj.", "Def proj", "Projeto");
}
function wbsSegment(row, position) {
	return wbsFrom(row).split(".").map((segment) => segment.trim()).filter(Boolean)[position] ?? "";
}
function centerFor(row) {
	const direct = readText(row, "Cen.", "Centro", "CEN");
	if (direct) return direct;
	const wbs = wbsFrom(row);
	return wbsSegment(row, 1) || (wbs.length >= 8 ? wbs.slice(4, 8) : "");
}
function talhaoFor(row) {
	const direct = readText(row, "Talhao", "Talhão");
	if (direct) return headerKey(direct);
	const fromHyphen = wbsFrom(row).split("-").map((segment) => segment.trim()).filter(Boolean)[1] ?? "";
	const fromWbsPattern = wbsSegment(row, 3);
	return headerKey(fromHyphen || fromWbsPattern);
}
function buildFarmToNucleus(rows, bundle, planningRows = []) {
	const result = {};
	rows.forEach((row) => {
		const nucleus = readText(row, "Nucleo", "Núcleo");
		const farm = wbsSegment(row, 1);
		if (nucleus && farm) result[normalizeMaterial(farm)] = nucleus;
		const center = centerFor(row);
		if (nucleus && center) result[normalizeMaterial(center)] = nucleus;
	});
	Object.entries(bundle.centerToNucleus).forEach(([center, nucleus]) => {
		if (nucleus) result[center] = nucleus;
	});
	planningRows.forEach((row) => {
		const farm = wbsSegment(row, 1);
		const nucleus = planningNucleusFor(row, bundle, result);
		if (farm && nucleus !== "Sem núcleo") result[normalizeMaterial(farm)] = nucleus;
	});
	return result;
}
function nucleusFor(row, bundle, farmToNucleus) {
	const direct = readText(row, "Nucleo", "Núcleo");
	if (direct) return direct;
	const center = centerFor(row);
	const farm = wbsSegment(row, 1);
	return bundle.centerToNucleus[normalizeMaterial(center)] || farmToNucleus[normalizeMaterial(center)] || bundle.centerToNucleus[normalizeMaterial(farm)] || farmToNucleus[normalizeMaterial(farm)] || "Sem núcleo";
}
/** Applies the Talhão-based nucleus rule only to planning rows. */
function planningNucleusFor(row, bundle, farmToNucleus) {
	const talhao = talhaoFor(row);
	if (talhao.startsWith("TL")) return "NC-TP";
	if (talhao.startsWith("FM")) return "NC-STM";
	if (talhao.startsWith("BM")) return "NC-BBJ";
	return nucleusFor(row, bundle, farmToNucleus).replace(/NC-VER/g, "NC-AGV");
}
function productFor(row, source, bundle) {
	const code = readText(row, "Material", "Código material", "Codigo material", "MAT");
	const rawName = readText(row, ...productFields[source]);
	const dimension = rawName ? bundle.materials[normalizeMaterial(rawName)] : void 0;
	const canonicalName = dimension?.aggregateMaterial || rawName || "Sem descrição";
	const canonicalKey = rawName ? normalizeMaterial(canonicalName) : "SEM_DESCRICAO";
	return {
		active: dimension?.principleActive || "Não conciliado",
		canonicalKey,
		canonicalName,
		code,
		merchandiseGroup: canonicalGroup(dimension?.merchandiseGroup),
		rawName: rawName || "Sem descrição",
		subgroup: canonicalSubgroup(dimension?.subgroup),
		resolvedByDimension: Boolean(dimension)
	};
}
function quantityFor(row, source) {
	return readNumber(row, ...quantityFields[source]);
}
function registeredConversionFactor(product, bundle) {
	const factor = bundle.conversions[`${normalizeMaterial(product.canonicalName)}|${normalizeMaterial(product.rawName)}`];
	return Number.isFinite(factor) && factor > 0 ? factor : void 0;
}
/**
* Expresses a physical quantity in the standard material's unit.
* Excel Premissas stores the divisor as material padrão|apresentação física:
* fator = dose do substituto / dose do produto padrão.
* E.g. 24.8 physical / 3 = 8.2666... standard.
*/
function conversionFactor(product, bundle) {
	const explicit = registeredConversionFactor(product, bundle);
	if (explicit !== void 0) return explicit;
	const physicalKey = normalizeMaterial(product.rawName);
	const referenceKey = normalizeMaterial(product.canonicalName);
	if (physicalKey === referenceKey) return 1;
	const physical = bundle.materials[physicalKey];
	const reference = bundle.materials[referenceKey];
	const physicalDose = physical?.standardDose ?? 0;
	const referenceDose = reference?.standardDose ?? 0;
	if (physicalDose > 0 && referenceDose > 0 && normalizeMaterial(reference?.material) === referenceKey) {
		const factor = physicalDose / referenceDose;
		if (Number.isFinite(factor) && factor > 0) return factor;
	}
	return 1;
}
function standardAmount(amount, product, bundle) {
	return amount / conversionFactor(product, bundle);
}
function standardQuantity(row, source, product, bundle) {
	const adjusted = readValue(row, "Volume ajustado (produto) padrão", "Volume ajustado (produto) padrao");
	if (typeof adjusted === "number" ? Number.isFinite(adjusted) : /\d/.test(String(adjusted ?? ""))) return numberFrom(adjusted);
	return standardAmount(quantityFor(row, source), product, bundle);
}
//#endregion
//#region lib/logistics-sap.ts
function sapIdentifier(value) {
	const key = normalizeMaterial(value);
	return /^\d+$/.test(key) ? key.replace(/^0+(?=\d)/, "") : key;
}
function logisticsUnit(value) {
	const unit = normalizeMaterial(value);
	return {
		LT: "L",
		LTR: "L",
		KGM: "KG",
		UND: "UN",
		UNID: "UN"
	}[unit] || unit;
}
function pendingSapQuantity(row) {
	return readPendingOrderDetails(row).remaining ?? quantityFor(row, "pending");
}
/**
* Concilia cada linha de pedido pendente com a MB5T antes dos visuais.
* O saldo em trânsito só é descontado da própria linha SAP compatível,
* nunca apenas pelo nome do material.
*/
function matchPendingTransitRows(pendingRows, inTransit, bundle) {
	return matchPendingTransit(pendingRows.map((row) => ({
		reference: readText(row, ...sapOrderHeaders, "Documento", "Doc. compra"),
		physicalMaterial: readText(row, "Descrição Material", "Descricao Material", "Produto solicitado", "Material solicitado", "Texto material", "Texto breve material", "Produto"),
		row
	})), inTransit, bundle ? {
		pendingQuantity: (row) => {
			return standardQuantity(row, "pending", productFor(row, "pending", bundle), bundle);
		},
		transitQuantity: (row) => {
			return standardQuantity(row, "transit", productFor(row, "transit", bundle), bundle);
		}
	} : void 0);
}
function matchPendingTransit(pending, inTransit, quantities) {
	const orders = /* @__PURE__ */ new Map();
	for (const { reference, physicalMaterial, row } of pending) {
		const order = sapIdentifier(reference);
		const quantity = quantities?.pendingQuantity?.(row) ?? pendingSapQuantity(row);
		if (!order || quantity <= 0) continue;
		const lines = orders.get(order) || [];
		lines.push({
			row,
			quantity,
			item: sapIdentifier(readPendingOrderDetails(row).item || readText(row, ...sapItemHeaders)),
			material: normalizeMaterial(physicalMaterial),
			code: sapIdentifier(readText(row, "Material", "Código material", "MAT")),
			destination: sapIdentifier(readText(row, "Centro", "CEN")),
			unit: logisticsUnit(readText(row, ...sapUnitHeaders))
		});
		orders.set(order, lines);
	}
	const transitByRow = /* @__PURE__ */ new Map();
	for (const row of inTransit) {
		const lines = orders.get(sapIdentifier(readText(row, ...sapOrderHeaders, "Documento")));
		let amount = quantities?.transitQuantity?.(row) ?? quantityFor(row, "transit");
		if (!lines || amount <= 0 || [
			"X",
			"S",
			"SIM",
			"TRUE"
		].includes(headerKey(readText(row, "Eliminado?", "Cancelado")))) continue;
		const item = sapIdentifier(readPendingOrderDetails(row).item || readText(row, ...sapItemHeaders));
		const code = sapIdentifier(readText(row, "Material", "Código material", "MAT"));
		const material = normalizeMaterial(readText(row, "Texto breve material", "Descrição material", "Insumo", "Produto"));
		const destination = sapIdentifier(readText(row, ...sapTransitDestinationHeaders));
		const unit = logisticsUnit(readText(row, ...sapUnitHeaders));
		const matches = lines.filter((line) => {
			if (item && line.item && item !== line.item) return false;
			if (unit && line.unit && unit !== line.unit) return false;
			if (destination && line.destination && destination !== line.destination) return false;
			if (code && line.code) return code === line.code;
			return !material || !line.material || material === line.material;
		});
		const exact = item ? matches.filter((line) => line.item === item) : [];
		const candidates = exact.length ? exact : matches;
		if (candidates.length !== 1 && !exact.length) continue;
		for (const line of candidates) {
			const alreadyMatched = transitByRow.get(line.row) || 0;
			const allocated = Math.min(amount, line.quantity - alreadyMatched);
			transitByRow.set(line.row, alreadyMatched + allocated);
			amount -= allocated;
			if (amount <= 0) break;
		}
	}
	return transitByRow;
}
//#endregion
//#region lib/pending-signals.ts
function dateKey(date) {
	return [
		date.getFullYear(),
		String(date.getMonth() + 1).padStart(2, "0"),
		String(date.getDate()).padStart(2, "0")
	].join("-");
}
function startOfDay(value) {
	return new Date(value.getFullYear(), value.getMonth(), value.getDate());
}
function daysFromToday(value, now = /* @__PURE__ */ new Date()) {
	return Math.round((startOfDay(value).getTime() - startOfDay(now).getTime()) / 864e5);
}
function dateFromPlan(value) {
	if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
	const raw = String(value ?? "").trim();
	const serial = Number(raw.replace(",", "."));
	if (Number.isFinite(serial) && serial > 2e4 && serial < 8e4) {
		const date = new Date(1899, 11, 30);
		date.setDate(date.getDate() + Math.floor(serial));
		return date;
	}
	const match = /^(\d{1,2})[/.\\-](\d{1,2})[/.\\-](\d{2,4})$/.exec(raw);
	if (match) {
		const year = Number(match[3].length === 2 ? "20" + match[3] : match[3]);
		return new Date(year, Number(match[2]) - 1, Number(match[1]));
	}
	const date = new Date(raw);
	return Number.isNaN(date.getTime()) ? null : date;
}
function pendingSignalStatus(daysUntil) {
	if (daysUntil === null) return {
		status: "Sem data",
		tone: "slate"
	};
	if (daysUntil <= -6) return {
		status: "Alerta",
		tone: "rose"
	};
	if (daysUntil <= -1) return {
		status: "Ponto de atenção",
		tone: "amber"
	};
	if (daysUntil <= 1) return {
		status: "Possível atraso",
		tone: "amber"
	};
	if (daysUntil <= 3) return {
		status: "Demanda próxima",
		tone: "sky"
	};
	return {
		status: "Programado",
		tone: "emerald"
	};
}
function statusExcluded(row, status) {
	return headerKey(readText(row, "Status", "Situação", "Situacao")) === headerKey(status);
}
function planningProduct(row, excluded) {
	if (statusExcluded(row, excluded)) return false;
	const classification = readText(row, "Classificação", "Classificacao", "Classificac�o", "Tipo");
	return !classification || headerKey(classification).includes("PRODUTO");
}
function mergePremises(bundle, items) {
	const materials = { ...bundle.materials };
	const centerToNucleus = { ...bundle.centerToNucleus };
	const cultureToCycle = { ...bundle.cultureToCycle };
	const conversions = { ...bundle.conversions };
	items.forEach((item) => {
		const domain = headerKey(item.domain);
		const key = normalizeMaterial(item.key);
		const value = item.value.trim();
		if (!key || !value) return;
		if (domain === "MATERIAL") {
			const existing = materials[key];
			materials[key] = {
				material: item.key.trim(),
				aggregateMaterial: value,
				principleActive: existing?.principleActive || "Não informado",
				merchandiseGroup: existing?.merchandiseGroup || "Sem grupo",
				subgroup: existing?.subgroup || "Sem subgrupo",
				target: existing?.target || "",
				standardDose: existing?.standardDose || 0
			};
		} else if (domain === "PRINCIPIOATIVO") {
			const existing = materials[key];
			materials[key] = {
				material: existing?.material || item.key.trim(),
				aggregateMaterial: existing?.aggregateMaterial || item.key.trim(),
				principleActive: value,
				merchandiseGroup: existing?.merchandiseGroup || "Sem grupo",
				subgroup: existing?.subgroup || "Sem subgrupo",
				target: existing?.target || "",
				standardDose: existing?.standardDose || 0
			};
		} else if (domain === "CENTRO" || domain === "FAZENDA" || domain === "NUCLEO") centerToNucleus[key] = value;
		else if (domain === "CULTURA") cultureToCycle[key] = value;
		else if (domain === "CONVERSAO" || domain === "CONVERSAODEDOSE") {
			const pair = item.key.split("|").map(normalizeMaterial);
			const factor = numberFrom(value);
			if (pair[0] && pair[1] && factor > 0) conversions[pair[0] + "|" + pair[1]] = factor;
		}
	});
	return {
		materials,
		centerToNucleus,
		cultureToCycle,
		conversions
	};
}
function buildPendingSignals({ pendingOrders, dimensions, farmToNucleus, transitByPendingRow, now }) {
	return pendingOrders.map((row, index) => {
		const product = productFor(row, "pending", dimensions);
		const nucleus = nucleusFor(row, dimensions, farmToNucleus);
		const dueDateValue = readText(row, "DtRemPed", "Dt. Rem. Ped", "Data remessa", "Data prevista", "Previsão de utilização", "Previsao de utilizacao");
		const previousDueDate = dateFromPlan(dueDateValue);
		const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(dueDateValue) ? dateFromPlan(`${dueDateValue}T00:00:00`) : previousDueDate;
		const daysUntil = dueDate ? daysFromToday(dueDate, now) : null;
		const reference = readText(row, ...sapOrderHeaders, "Documento", "Doc. compra", "Solicitação", "Solicitacao") || "Pedido pendente";
		const grossQuantity = standardQuantity(row, "pending", product, dimensions);
		const inTransit = transitByPendingRow.get(row) || 0;
		return {
			id: normalizeMaterial([
				reference,
				product.rawName,
				nucleus,
				previousDueDate ? dateKey(previousDueDate) : String(index)
			].join("|")) || `pedido-${index}`,
			dueDate,
			daysUntil,
			material: product.canonicalName,
			physicalMaterial: product.rawName,
			nucleus,
			grossQuantity,
			inTransit,
			quantity: Math.max(0, grossQuantity - inTransit),
			reference,
			row,
			...pendingSignalStatus(daysUntil)
		};
	}).filter((signal) => signal.quantity > 1e-6).sort((left, right) => (left.daysUntil ?? Number.MAX_SAFE_INTEGER) - (right.daysUntil ?? Number.MAX_SAFE_INTEGER));
}
//#endregion
//#region lib/task-notification.ts
var headers = [
	"DATA PED",
	"PEDIDO",
	"ITEM PED",
	"INSUMO",
	"QTD PEDIDO",
	"QTD ENTREGUE",
	"FALTA ENTREGAR"
];
var dateFormat = new Intl.DateTimeFormat("pt-BR", {
	day: "2-digit",
	month: "2-digit",
	year: "numeric"
});
var volumeFormat = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });
var missingValue = "—";
new TextEncoder();
function orderMaterialCode(row) {
	return sapIdentifier(readText(row, "Código material", "Código do material", "MAT", "Material"));
}
function indexOrderLines(rows, candidateReferences) {
	const orders = /* @__PURE__ */ new Map();
	for (const row of rows) {
		if ([
			"SIM",
			"S",
			"X",
			"TRUE"
		].includes(headerKey(readText(row, "Eliminado?", "Eliminado", "Cancelado")))) continue;
		const reference = sapIdentifier(readText(row, "Doc.compra", "Documento de compra", "Documento de compras", "Pedido", "Nº pedido", "Documento"));
		if (!reference || !candidateReferences.has(reference)) continue;
		const lines = orders.get(reference) ?? [];
		lines.push({
			...readPendingOrderDetails(row),
			code: orderMaterialCode(row),
			material: normalizeMaterial(readText(row, "Descrição Material", "Texto breve material", "Texto material", "Produto", "Insumo"))
		});
		orders.set(reference, lines);
	}
	return orders;
}
function matchOrderLine(lines, sameOrder, item, { code, material }) {
	if (!lines.length) return void 0;
	const codeMatches = code && sameOrder.filter((line) => line.code === code).length === 1 ? lines.filter((line) => line.code === code) : [];
	const matches = item ? lines.filter((line) => sapIdentifier(line.item) === item) : codeMatches.length ? codeMatches : material && material !== "SEMDESCRICAO" && sameOrder.filter((line) => line.material === material).length === 1 ? lines.filter((line) => line.material === material && (!code || !line.code || line.code === code)) : [];
	return matches.length === 1 && (!code || !matches[0].code || matches[0].code === code) ? matches[0] : void 0;
}
function resolveTaskNotificationOrders(candidates, pending, purchases, supplementalRows = []) {
	const candidateReferences = new Set(candidates.map((signal) => sapIdentifier(signal.reference)));
	const orders = indexOrderLines(purchases, candidateReferences);
	const supplementalOrders = indexOrderLines(supplementalRows, candidateReferences);
	const pendingReferences = /* @__PURE__ */ new Map();
	for (const signal of pending) {
		const reference = sapIdentifier(signal.reference);
		if (!orders.has(reference) && !supplementalOrders.has(reference)) continue;
		const lines = pendingReferences.get(reference) ?? [];
		lines.push({
			code: orderMaterialCode(signal.row),
			material: normalizeMaterial(signal.physicalMaterial)
		});
		pendingReferences.set(reference, lines);
	}
	return candidates.flatMap((signal) => {
		const details = readPendingOrderDetails(signal.row);
		const reference = sapIdentifier(signal.reference);
		const sameOrder = pendingReferences.get(reference) ?? [];
		const product = {
			code: orderMaterialCode(signal.row),
			material: normalizeMaterial(signal.physicalMaterial)
		};
		const supplement = matchOrderLine(supplementalOrders.get(reference) ?? [], sameOrder, sapIdentifier(details.item), product);
		const supplementalQuantities = supplement && [
			"ordered",
			"delivered",
			"remaining"
		].every((field) => details[field] === null || supplement[field] === null || details[field] === supplement[field]) ? supplement : void 0;
		const item = details.item || supplement?.item || "";
		const matched = matchOrderLine(orders.get(reference) ?? [], sameOrder, sapIdentifier(item), product);
		const ordered = details.ordered ?? supplementalQuantities?.ordered ?? matched?.ordered ?? null;
		let delivered = details.delivered ?? supplementalQuantities?.delivered ?? matched?.delivered ?? null;
		let remaining = details.remaining ?? supplementalQuantities?.remaining ?? matched?.remaining ?? null;
		if (details.remaining !== null && details.delivered === null && ordered !== null) delivered = ordered >= details.remaining ? ordered - details.remaining : null;
		else if (details.ordered !== null && details.remaining === null && delivered !== null) remaining = Math.max(0, details.ordered - delivered);
		if (remaining !== null && remaining <= 0) return [];
		return [{
			dueDate: signal.dueDate,
			reference: signal.reference,
			item: item || matched?.item || "",
			material: signal.physicalMaterial,
			nucleus: signal.nucleus,
			ordered,
			delivered,
			remaining,
			recordedQuantity: ordered === null && remaining === null ? details.recordedQuantity : null
		}];
	});
}
function escapeHtml$1(value) {
	return value.replace(/[&<>"']/g, (character) => ({
		"&": "&amp;",
		"<": "&lt;",
		">": "&gt;",
		"\"": "&quot;",
		"'": "&#39;"
	})[character] ?? character);
}
function buildTaskNotification(nucleus, minimumDays, rows) {
	const subject = `Controle de pedidos de produtos - ${nucleus === "Todos" ? "Todos os núcleos" : nucleus}`;
	const days = minimumDays === 1 ? "1 dia" : `${minimumDays} dias`;
	const request = "Favor verificar os pedidos abaixo, pendentes no sistema";
	const instruction = "Se o produto já foi entregue por outro pedido (por exemplo, por transferência ou entrega direta) e não for necessário volume adicional, favor excluir a linha do pedido.";
	const partialDelivery = "Em caso de entrega parcial, ajuste a linha do pedido para a quantidade entregue se o volume restante não for necessário.";
	const showRecordedQuantity = rows.some((row) => row.recordedQuantity !== null);
	const columns = [
		...headers,
		...showRecordedQuantity ? ["QTD NA BASE"] : [],
		...nucleus === "Todos" ? ["NÚCLEO"] : []
	];
	const formatVolume = (value) => value === null ? missingValue : volumeFormat.format(value);
	const cells = rows.map((row) => {
		const fields = [
			row.dueDate ? dateFormat.format(row.dueDate) : missingValue,
			row.reference,
			row.item || missingValue,
			row.material,
			formatVolume(row.ordered),
			formatVolume(row.delivered),
			formatVolume(row.remaining)
		];
		if (showRecordedQuantity) fields.push(row.recordedQuantity === null ? "" : formatVolume(row.recordedQuantity));
		if (nucleus === "Todos") fields.push(row.nucleus);
		return fields;
	});
	const incompleteRows = cells.filter((row) => row.slice(0, headers.length).includes(missingValue)).length;
	const missingNote = incompleteRows ? "O traço (—) indica um campo indisponível na base." : "";
	const volumeNote = showRecordedQuantity ? "Qtd na base mostra o volume preservado na importação antiga, que pode ser a quantidade pedida ou o saldo a entregar." : "";
	const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"></head><body style="font-family:Calibri,Arial,sans-serif;font-size:14px;color:#1a1a1a">
    <p>Olá,</p>
    <p>${request}, com atraso de pelo menos <strong>${days}</strong> em relação à previsão de utilização.</p>
    <p>${instruction}</p>
    <p><strong>Observação:</strong> ${partialDelivery}</p>
    <table style="border-collapse:collapse;font-family:Calibri,Arial,sans-serif;font-size:13px"><thead><tr>${columns.map((label) => `<th scope="col" bgcolor="#438d21" style="color:#fff;background:#438d21;text-align:left;padding:4px 6px;white-space:nowrap">${label}</th>`).join("")}</tr></thead><tbody>${cells.map((row) => `<tr>${row.map((value, index) => {
		const align = index >= 4 && columns[index] !== "NÚCLEO" ? "right" : "left";
		return `<td${index === 0 ? " bgcolor=\"#e2f2d9\"" : ""} style="padding:4px 6px;border-bottom:1px solid #e7ebdf;text-align:${align};${index <= 1 ? "font-weight:bold;" : ""}">${escapeHtml$1(value)}</td>`;
	}).join("")}</tr>`).join("")}</tbody></table>
    ${missingNote ? `<p style="font-size:12px;color:#4b5563">${missingNote}</p>` : ""}
    ${volumeNote ? `<p style="font-size:12px;color:#4b5563">${volumeNote}</p>` : ""}
    <p><br></p>
  </body></html>`;
	const textTable = [columns, ...cells].map((row) => row.map((value) => value.replace(/[\t\r\n]+/g, " ")).join("	")).join("\r\n");
	return {
		subject,
		html,
		text: [
			"Olá,",
			`${request}, com atraso de pelo menos ${days} em relação à previsão de utilização.`,
			instruction,
			`Observação: ${partialDelivery}`,
			textTable,
			missingNote,
			volumeNote
		].filter(Boolean).join("\r\n\r\n") + "\r\n\r\n",
		incompleteRows
	};
}
function listTransitNotificationOrders(rows) {
	const orders = /* @__PURE__ */ new Map();
	for (const row of rows) {
		const quantity = quantityFor(row, "transit");
		if (quantity <= 0 || [
			"SIM",
			"S",
			"X",
			"TRUE"
		].includes(headerKey(readText(row, "Eliminado?", "Cancelado")))) continue;
		const center = readText(row, ...sapTransitDestinationHeaders, "Cen.", "Centro");
		const reference = readText(row, ...sapOrderHeaders, "Documento");
		if (!center || !reference) continue;
		const supplierCenter = readText(row, ...sapTransitSupplierHeaders);
		const material = readText(row, "Texto breve material", "Descrição material", "Insumo", "Produto");
		const code = sapIdentifier(readText(row, "Material", "Código material", "MAT"));
		const unit = readText(row, ...sapUnitHeaders);
		const materialKey = code ? `codigo:${code}` : `descricao:${headerKey(material)}`;
		const key = [
			headerKey(center),
			sapIdentifier(reference),
			headerKey(supplierCenter),
			materialKey,
			logisticsUnit(unit)
		].join("|");
		const existing = orders.get(key);
		if (existing) {
			existing.quantity += quantity;
			existing.material ||= material;
		} else orders.set(key, {
			center,
			reference,
			supplierCenter,
			material,
			quantity,
			unit
		});
	}
	return [...orders.values()].sort((left, right) => left.center.localeCompare(right.center, "pt-BR", { numeric: true }) || left.reference.localeCompare(right.reference, "pt-BR", { numeric: true }) || left.supplierCenter.localeCompare(right.supplierCenter, "pt-BR", { numeric: true }) || left.material.localeCompare(right.material, "pt-BR") || left.unit.localeCompare(right.unit, "pt-BR"));
}
var transitNotificationHeaders = [
	"Centro destino",
	"Pedido",
	"Centro fornecedor",
	"Material",
	"Quantidade"
];
function formatTransitNotificationCells(row) {
	return [
		row.center,
		row.reference,
		row.supplierCenter || missingValue,
		row.material || missingValue,
		row.unit ? `${volumeFormat.format(row.quantity)} ${row.unit}` : volumeFormat.format(row.quantity)
	];
}
function buildTransitNotification(center, rows) {
	const subject = `Pedidos em trânsito pendentes de aceite - ${center || "Todos os centros"}`;
	const intro = "Podem verificar o aceite no destino dos pedidos em trânsito listados abaixo?";
	const cells = rows.map(formatTransitNotificationCells);
	const incompleteRows = rows.filter((row) => !row.supplierCenter || !row.material).length;
	const missingNote = incompleteRows ? "O traço (—) indica um campo indisponível na MB5T importada." : "";
	const cellStyle = "border:1px solid #9cb8d0;padding:5px 10px;text-align:left;white-space:nowrap";
	return {
		subject,
		html: `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"></head><body style="font-family:Calibri,Arial,sans-serif;font-size:14px;color:#1a1a1a">
    <p>Bom dia,</p>
    <p>${intro}</p>
    <table style="border-collapse:collapse"><thead><tr>${transitNotificationHeaders.map((label) => `<th scope="col" bgcolor="#367bb8" style="${cellStyle};color:#fff">${label}</th>`).join("")}</tr></thead><tbody>${cells.map((row) => `<tr>${row.map((value) => `<td bgcolor="#e2f2fc" style="${cellStyle}">${escapeHtml$1(value)}</td>`).join("")}</tr>`).join("")}</tbody></table>
    ${missingNote ? `<p style="font-size:12px;color:#4b5563">${missingNote}</p>` : ""}
    <p>Atenciosamente,</p><p><br></p>
  </body></html>`,
		text: [
			"Bom dia,",
			intro,
			[transitNotificationHeaders, ...cells].map((row) => row.map((value) => value.replace(/[\t\r\n]+/g, " ")).join("	")).join("\r\n"),
			missingNote,
			"Atenciosamente,"
		].filter(Boolean).join("\r\n\r\n") + "\r\n\r\n",
		incompleteRows,
		count: rows.length
	};
}
function parseNotificationRecipients(value) {
	const addresses = [...new Set(value.split(/[;,\r\n]/).map((item) => item.trim()).filter(Boolean))];
	return addresses.every((address) => /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+$/i.test(address)) ? addresses : null;
}
//#endregion
//#region lib/email-routines.ts
var routineKindLabels = {
	pedidos: "Pedidos atrasados",
	transito: "Materiais em trânsito",
	tarefas: "Tarefas abertas"
};
var emptyBundle = {
	materials: {},
	centerToNucleus: {},
	cultureToCycle: {},
	conversions: {}
};
function escapeHtml(value) {
	return value.replace(/[&<>"']/g, (character) => ({
		"&": "&amp;",
		"<": "&lt;",
		">": "&gt;",
		"\"": "&quot;",
		"'": "&#39;"
	})[character] ?? character);
}
function buildOpenTasksNotification(unit, tasks) {
	const subject = `Tarefas abertas - ${unit}`;
	const format = new Intl.DateTimeFormat("pt-BR", {
		day: "2-digit",
		month: "2-digit",
		year: "numeric"
	});
	const headers = [
		"PRAZO",
		"SITUAÇÃO",
		"TAREFA",
		"MATERIAL",
		"RESPONSÁVEL"
	];
	const cells = tasks.map((task) => {
		const due = task.dueDate ? dateFromPlan(`${task.dueDate}T00:00:00`) : null;
		const label = task.daysUntil === null ? "Sem prazo" : task.daysUntil < 0 ? `Vencida há ${-task.daysUntil} dia(s)` : task.daysUntil === 0 ? "Vence hoje" : `Vence em ${task.daysUntil} dia(s)`;
		return [
			due ? format.format(due) : "—",
			`${task.status || "Aberta"} · ${label}`,
			task.title,
			task.material || "—",
			task.owner || "—"
		];
	});
	const cell = "padding:4px 6px;border-bottom:1px solid #e7ebdf;text-align:left";
	return {
		subject,
		html: `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"></head><body style="font-family:Calibri,Arial,sans-serif;font-size:14px;color:#1a1a1a">
    <p>Olá,</p>
    <p>Seguem as tarefas abertas da unidade <strong>${escapeHtml(unit)}</strong> registradas no AgroNexus.</p>
    <table style="border-collapse:collapse;font-size:13px"><thead><tr>${headers.map((h) => `<th bgcolor="#438d21" style="color:#fff;background:#438d21;${cell}">${h}</th>`).join("")}</tr></thead>
    <tbody>${cells.map((row) => `<tr>${row.map((value) => `<td style="${cell}">${escapeHtml(value)}</td>`).join("")}</tr>`).join("")}</tbody></table>
    <p><br></p></body></html>`,
		text: [
			"Olá,",
			`Seguem as tarefas abertas da unidade ${unit} registradas no AgroNexus.`,
			[headers, ...cells].map((row) => row.join("	")).join("\r\n")
		].join("\r\n\r\n") + "\r\n",
		count: tasks.length
	};
}
function selectedUnit(routine, unit) {
	return !routine.nuclei.length || routine.nuclei.includes(unit);
}
function planRoutine(routine, workspace, today) {
	const datasets = workspace.datasets || {};
	const dimensions = mergePremises(workspace.bundle || emptyBundle, workspace.dimensionPremises || []);
	const plans = (datasets.planejamento || []).filter((row) => planningProduct(row, workspace.premises?.excludedStatus || "EXCL"));
	const farmToNucleus = buildFarmToNucleus([...plans, ...datasets.execucao || []], dimensions, plans);
	const recipients = workspace.emailSettings?.nucleusRecipients || {};
	const copy = parseNotificationRecipients(workspace.emailSettings?.defaultCopy || "") || [];
	const groups = /* @__PURE__ */ new Map();
	if (routine.kind === "pedidos") {
		const pendingOrders = datasets.pedidos || [];
		const signals = buildPendingSignals({
			pendingOrders,
			dimensions,
			farmToNucleus,
			transitByPendingRow: matchPendingTransitRows(pendingOrders, datasets.transito || [], dimensions),
			now: today
		});
		const byUnit = /* @__PURE__ */ new Map();
		for (const signal of signals) {
			if (signal.daysUntil === null || signal.daysUntil > -routine.minimumDays) continue;
			byUnit.set(signal.nucleus, [...byUnit.get(signal.nucleus) || [], signal]);
		}
		for (const [unit, candidates] of byUnit) {
			const rows = resolveTaskNotificationOrders(candidates, signals, datasets.pedidosCompra || []);
			if (rows.length) groups.set(unit, () => ({
				...buildTaskNotification(unit, routine.minimumDays, rows),
				count: rows.length
			}));
		}
	} else if (routine.kind === "transito") {
		const byCenter = /* @__PURE__ */ new Map();
		for (const order of listTransitNotificationOrders(datasets.transito || [])) byCenter.set(order.center, [...byCenter.get(order.center) || [], order]);
		for (const [center, rows] of byCenter) {
			const key = `${farmToNucleus[normalizeMaterial(center)] || center}\u0000${center}`;
			groups.set(key, () => buildTransitNotification(center, rows));
		}
	} else {
		const byUnit = /* @__PURE__ */ new Map();
		for (const task of workspace.tasks || []) {
			if (!task.nucleus || task.status === "Concluída") continue;
			const due = task.dueDate ? dateFromPlan(`${task.dueDate}T00:00:00`) : null;
			const daysUntil = due ? daysFromToday(due, today) : null;
			if (daysUntil !== null && daysUntil > routine.minimumDays) continue;
			byUnit.set(task.nucleus, [...byUnit.get(task.nucleus) || [], {
				...task,
				daysUntil
			}]);
		}
		for (const [unit, tasks] of byUnit) {
			tasks.sort((a, b) => (a.daysUntil ?? 1e9) - (b.daysUntil ?? 1e9));
			groups.set(unit, () => buildOpenTasksNotification(unit, tasks));
		}
	}
	const plan = {
		messages: [],
		missingRecipients: [],
		emptyUnits: []
	};
	const units = /* @__PURE__ */ new Set();
	for (const [key, build] of groups) {
		const unit = key.split("\0")[0];
		if (!selectedUnit(routine, unit)) continue;
		units.add(unit);
		const message = build();
		const to = parseNotificationRecipients(recipients[unit] || "") || [];
		if (!to.length) {
			plan.missingRecipients.push({
				unit: key.includes("\0") ? `${unit} (${key.split("\0")[1]})` : unit,
				count: message.count
			});
			continue;
		}
		plan.messages.push({
			unit: key.includes("\0") ? key.split("\0")[1] : unit,
			to,
			cc: copy.filter((address) => !to.includes(address)),
			subject: message.subject,
			html: message.html,
			text: message.text,
			count: message.count
		});
	}
	plan.emptyUnits = (routine.nuclei.length ? routine.nuclei : Object.keys(recipients).filter((unit) => recipients[unit]?.trim())).filter((unit) => !units.has(unit)).sort();
	return plan;
}
function allowedRecipients(addresses, domains) {
	const allowed = domains.map((domain) => domain.trim().toLowerCase()).filter(Boolean);
	const accepted = [];
	const rejected = [];
	for (const address of addresses) {
		const domain = address.split("@").pop()?.toLowerCase() || "";
		(allowed.includes(domain) ? accepted : rejected).push(address);
	}
	return {
		accepted,
		rejected
	};
}
function routineRunsToday(routine, weekday) {
	return routine.active && routine.weekdays.includes(weekday);
}
//#endregion
export { allowedRecipients, buildOpenTasksNotification, planRoutine, routineKindLabels, routineRunsToday };
