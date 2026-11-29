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
/**
* Mantém apenas os campos que alimentam os visuais e os guarda com chaves
* curtas. Arquivos SAP possuem dezenas de colunas repetidas por linha; essa
* projeção reduz de forma importante a carga enviada ao navegador sem alterar
* a conciliação operacional.
*/
function compactOperationalRow(row, source) {
	if (row._c === 1) return row;
	const compact = { _c: 1 };
	const values = new Map(Object.entries(row).map(([header, value]) => [headerKey(header), value]));
	const valueFor = (...aliases) => {
		for (const alias of aliases) {
			const candidate = headerKey(alias);
			const exact = values.get(candidate);
			if (exact !== void 0 && exact !== null && (typeof exact === "number" || String(exact).trim())) return exact;
			if (candidate.length > 7) {
				for (const [header, value] of values) if (header.startsWith(candidate) && value !== void 0 && value !== null && (typeof value === "number" || String(value).trim())) return value;
			}
		}
	};
	const assign = (key, ...aliases) => {
		const value = valueFor(...aliases);
		if (value !== void 0 && value !== null && (typeof value === "number" || String(value).trim())) compact[key] = value;
	};
	const productSource = source === "execution" ? "planning" : source;
	const quantitySource = source === "execution" ? "planning" : source;
	assign("s", "Status", "Situação", "Situacao");
	assign("cl", "Classificação", "Classificacao", "Classificac�o", "Tipo");
	assign("p", ...productFields[productSource]);
	if (source === "planning") {
		const raw = valueFor("Qtde. talhão", "Qtde talhão") ?? values.get("QUANTIDADE");
		if (raw !== void 0 && raw !== null && (typeof raw === "number" || String(raw).trim())) {
			compact.q = raw;
			compact.qr = 1;
		}
	} else assign("q", ...quantityFields[quantitySource]);
	assign("aq", "Volume ajustado (produto) padrão", "Volume ajustado (produto) padrao");
	if (source === "planning") {
		const exact = (...aliases) => {
			for (const alias of aliases) {
				const value = values.get(headerKey(alias));
				if (value !== void 0 && value !== null && (typeof value === "number" || String(value).trim())) return value;
			}
		};
		const dose = exact("Dose planejada", "Dose", "Dose por ha", "Dose/ha");
		const dap = exact("DAP planejado", "DAP", "Dias após plantio", "Dias apos plantio", "Dias");
		const farm = exact("Fazenda", "Nome Fazenda");
		if (dose !== void 0) compact.dp = dose;
		if (dap !== void 0) compact.dap = dap;
		if (farm !== void 0) compact.fa = farm;
		assign("um", ...sapUnitHeaders);
	}
	assign("c", "Material", "Código material", "Codigo material", "MAT");
	assign("w", "WBS element", "WBS", "Elemento PEP", "Elemento WBS", "Def.proj.", "Def proj", "Projeto");
	assign("ce", "Cen.", "Centro", "CEN", "Fazenda", "Nome Fazenda");
	assign("t", "Talhao", "Talhão");
	assign("cu", "Cultura", "Cultura 1");
	assign("cy", "Ciclo Plantio", "Ciclo");
	assign("n", "Nucleo", "Núcleo");
	assign("d", "Dep.", "Depósito", "Deposito", "DEP");
	assign("op", "Nome Est.Esp.", "Nome Est Esp", "Armazém", "Armazem");
	assign("ct", "Local Est.Esp.", "Local Est Esp", "Cidade");
	assign("dg", "DiagRede", "Diagrama");
	assign("ta", "Tar.", "Operação", "Operacao", "Operações", "Operacoes", "Descr. Operação", "Descr Operação");
	assign("ac", "Atividade");
	assign("pa", "Área executar (HA)", "Area executar (HA)", "HA_plantio", "HA plantio", "HA_talhao", "HA talhão");
	assign("aa", "Área Executada", "Area Executada", "Qtde. executada");
	assign("pd", "Data de plantio", "Data Plantio", "Dt. Plantio", "Dt Plantio", "DT_Plantio", "DATA_PLANTIO", "Plantio");
	assign("nq", "Qtd.necess.", "Qtd necess.", "Quantidade necessária", "Quantidade necessaria");
	assign("ad", "DT_Aplicacao", "Data prevista", "Data planejada", "Data aplicação", "Data");
	assign("rd", "DtRemPed", "Dt. Rem. Ped", "Data remessa", "Previsão de utilização", "Previsao de utilizacao");
	assign("or", "Pedido", "Nº pedido", "No pedido", "Documento", "Doc. compra", "Solicitação", "Solicitacao");
	assign("ex", "Dt. Validade", "Dt Validade", "Data de validade", "Data Validade", "Validade");
	assign("va", "Valor total", "Valor Total", "Valor", "Val. total", "Valor estoque");
	assign("el", "Eliminado?", "Eliminado", "Cancelado");
	if (source === "stock" || source === "transit" || source === "pending") assign("um", ...sapUnitHeaders);
	if (source === "stock") assign("lot", ...sapLotHeaders);
	if (source === "transit") {
		assign("or", ...sapOrderHeaders);
		assign("oi", ...sapItemHeaders);
		assign("tc", ...sapTransitDestinationHeaders);
		assign("sc", ...sapTransitSupplierHeaders);
	}
	if (source === "pending") {
		assign("or", ...sapOrderHeaders);
		for (const { key, aliases } of Object.values(pendingOrderDetailFields)) assign(key, ...aliases);
	}
	return compact;
}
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
export { normalizeMaterial as _, numberFrom as a, readPendingOrderDetails as c, sapItemHeaders as d, sapOrderHeaders as f, pendingOrderDetailFields as g, sapUnitHeaders as h, nucleusFor as i, readText as l, sapTransitSupplierHeaders as m, compactOperationalRow as n, productFor as o, sapTransitDestinationHeaders as p, headerKey as r, quantityFor as s, buildFarmToNucleus as t, standardQuantity as u };
