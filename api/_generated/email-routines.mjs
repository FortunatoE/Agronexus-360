// Arquivo gerado por `npm run build:server`. Não edite à mão.
import { _ as normalizeMaterial, a as numberFrom, c as readPendingOrderDetails, d as sapItemHeaders, f as sapOrderHeaders, h as sapUnitHeaders, i as nucleusFor, l as readText, m as sapTransitSupplierHeaders, o as productFor, p as sapTransitDestinationHeaders, r as headerKey, s as quantityFor, t as buildFarmToNucleus, u as standardQuantity } from "./shared.mjs";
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
