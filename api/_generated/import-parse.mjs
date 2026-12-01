// Arquivo gerado por `npm run build:server`. Não edite à mão.
import { g as pendingOrderDetailFields, l as readText, n as compactOperationalRow, r as headerKey } from "./shared.mjs";
//#region lib/import-parse.ts
var importSources = [
	{
		key: "planejamento",
		title: "Planejamento",
		header: 0,
		fileNames: ["PLANEJAMENTO"]
	},
	{
		key: "execucao",
		title: "Execução SAP",
		header: 1,
		fileNames: ["ZPS007"]
	},
	{
		key: "consumo",
		title: "Consumo SAP",
		header: 3,
		fileNames: ["CN52"]
	},
	{
		key: "estoque",
		title: "Estoque por lote",
		header: 0,
		fileNames: ["ZMM_BATCH", "ZMMBATCH"]
	},
	{
		key: "estoqueMb52",
		title: "Estoque complementar",
		header: 1,
		fileNames: ["MB52"]
	},
	{
		key: "transito",
		title: "Materiais em trânsito",
		header: 1,
		fileNames: ["MB5T"]
	},
	{
		key: "pedidos",
		title: "Pedidos pendentes",
		header: 0,
		fileNames: ["PEDIDOS PENDENTES"]
	},
	{
		key: "estoqueWeb",
		title: "Estoque webAgil",
		header: 0,
		fileNames: ["ESTOQUE WEBAGIL"]
	},
	{
		key: "solicitacoesWeb",
		title: "Solicitações webAgil",
		header: 0,
		fileNames: ["RELACAO DE SOLICITACAO WEBAGIL"]
	},
	{
		key: "pedidosCompra",
		title: "Pedidos de compra",
		header: 1,
		fileNames: ["PEDIDOS COMPRA"]
	}
];
var compactSource = {
	planejamento: "planning",
	execucao: "execution",
	consumo: "consumption",
	estoque: "stock",
	estoqueMb52: "stock",
	transito: "transit",
	pedidos: "pending"
};
var generatedFileNames = {
	planejamento: [/^PLANEJAMENTO ?CONSOLIDADO( [0-9 ]+)?$/],
	estoqueWeb: [/^U [0-9]+ T CONSULTA ?ESTOQUE D [0-9]+$/]
};
function sourceFromFileName(fileName) {
	const key = String(fileName).replace(/^.*[\\/]/, "").replace(/(\.(xlsx|xlsm|xls))+$/i, "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
	const matchesName = (name) => {
		const standard = name.replace(/[^A-Z0-9]+/g, " ");
		if (key === standard) return true;
		if (!key.startsWith(`${standard} `)) return false;
		const suffix = key.slice(standard.length + 1);
		return /^[0-9 ]+$/.test(suffix) && suffix.replace(/ /g, "").length >= 6;
	};
	return importSources.find((source) => source.fileNames.some(matchesName) || (generatedFileNames[source.key] || []).some((pattern) => pattern.test(key))) ?? null;
}
function stockHeaderRow(XLSX, sheet) {
	const index = XLSX.utils.sheet_to_json(sheet, {
		header: 1,
		defval: ""
	}).slice(0, 8).findIndex((row) => {
		const headers = row.map(headerKey);
		const hasAvailableBalance = headers.includes(headerKey("Utilização livre")) || headers.includes(headerKey("Util.livre"));
		return (headers.includes("CENTRO") || headers.includes("CEN")) && headers.includes(headerKey("Texto breve material")) && hasAvailableBalance;
	});
	return index >= 0 ? index : 0;
}
function pendingRowsFrom(XLSX, workbook) {
	const quantityHeaders = new Set([...pendingOrderDetailFields.ordered.aliases, ...pendingOrderDetailFields.remaining.aliases].map(headerKey));
	for (const name of workbook.SheetNames) {
		const sheet = workbook.Sheets[name];
		const header = XLSX.utils.sheet_to_json(sheet, {
			header: 1,
			defval: ""
		}).slice(0, 15).findIndex((row) => {
			const headers = row.map(headerKey);
			return headers.includes(headerKey("Descrição Material")) && headers.some((value) => quantityHeaders.has(value));
		});
		if (header < 0) continue;
		return XLSX.utils.sheet_to_json(sheet, {
			range: header,
			defval: ""
		}).filter((row) => Boolean(readText(row, "Descrição Material", "Descricao Material", "Produto solicitado"))).filter((row) => ![
			"SIM",
			"S",
			"X",
			"TRUE"
		].includes(headerKey(readText(row, "Eliminado?", "Eliminado", "Cancelado"))));
	}
	throw new Error("Não localizei Descrição Material e Saldo Forn no arquivo de pedidos pendentes.");
}
function sheetRows(XLSX, workbook, key, header) {
	if (key === "pedidos") return pendingRowsFrom(XLSX, workbook);
	const sheet = workbook.Sheets[workbook.SheetNames[0]];
	const range = key === "estoque" || key === "estoqueMb52" ? stockHeaderRow(XLSX, sheet) : header;
	return XLSX.utils.sheet_to_json(sheet, {
		range,
		defval: ""
	});
}
function parseImportWorkbook(XLSX, data, key, header) {
	const workbook = XLSX.read(data, { type: "array" });
	const sourceRows = sheetRows(XLSX, workbook, key, header);
	const source = compactSource[key];
	return {
		rows: source ? sourceRows.map((row) => compactOperationalRow(row, source)) : sourceRows,
		rowCount: sourceRows.length,
		sheets: workbook.SheetNames
	};
}
function importWarnings(rows, source) {
	const materialRequired = source !== "planejamento" && source !== "execucao";
	let missingMaterial = 0;
	let missingQuantity = 0;
	rows.forEach((row) => {
		const material = readText(row, "Produto", "Texto breve material", "Descrição Material", "Descricao Material", "Descrição Produto", "Descricao Produto", "Texto material");
		const quantity = readText(row, "Quantidade", "Qt. Solicitada", "Qt Solicitada", "Saldo", "Util.livre", "Saldo Forn", "Qtd.pedido", "Qtde. talhão", "Qtd.retirada");
		if (materialRequired && !material) missingMaterial += 1;
		if (material && !quantity) missingQuantity += 1;
	});
	return {
		missingMaterial,
		missingQuantity,
		total: missingMaterial + missingQuantity
	};
}
//#endregion
export { compactSource, importSources, importWarnings, parseImportWorkbook, sourceFromFileName };
