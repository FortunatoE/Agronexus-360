// Cálculo dos pedidos pendentes, compartilhado pela tela e pelas rotinas de e-mail
// que rodam no servidor. Datas usam o horário local do ambiente: no servidor, o
// "hoje" deve ser criado com localToday().
import { normalizeMaterial, type DimensionBundle } from "@/lib/material-dimension";
import {
  headerKey,
  nucleusFor,
  numberFrom,
  productFor,
  readText,
  standardQuantity,
  type OperationalRow,
} from "@/lib/reconciliation";
import { sapOrderHeaders } from "@/lib/sap-logistics-fields.mjs";

export type DimensionPremise = { domain: string; key: string; value: string };

export type PendingSignal = {
  id: string;
  dueDate: Date | null;
  daysUntil: number | null;
  grossQuantity: number;
  inTransit: number;
  material: string;
  physicalMaterial: string;
  nucleus: string;
  quantity: number;
  reference: string;
  row: OperationalRow;
  status: "Demanda próxima" | "Possível atraso" | "Ponto de atenção" | "Alerta" | "Programado" | "Sem data";
  tone: "emerald" | "sky" | "amber" | "rose" | "slate";
};

export function dateKey(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

export function startOfDay(value: Date) {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate());
}

export function daysFromToday(value: Date, now = new Date()) {
  return Math.round((startOfDay(value).getTime() - startOfDay(now).getTime()) / 86_400_000);
}

export function dateFromPlan(value: unknown) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  const raw = String(value ?? "").trim();
  const serial = Number(raw.replace(",", "."));
  if (Number.isFinite(serial) && serial > 20000 && serial < 80000) {
    // Excel conta dias desde 30/12/1899. A conversão local evita carregar a
    // biblioteca de planilhas apenas para interpretar uma data de planejamento.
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

export function pendingSignalStatus(daysUntil: number | null): Pick<PendingSignal, "status" | "tone"> {
  if (daysUntil === null) return { status: "Sem data", tone: "slate" };
  if (daysUntil <= -6) return { status: "Alerta", tone: "rose" };
  if (daysUntil <= -1) return { status: "Ponto de atenção", tone: "amber" };
  if (daysUntil <= 1) return { status: "Possível atraso", tone: "amber" };
  if (daysUntil <= 3) return { status: "Demanda próxima", tone: "sky" };
  return { status: "Programado", tone: "emerald" };
}

export function statusExcluded(row: OperationalRow, status: string) {
  return headerKey(readText(row, "Status", "Situação", "Situacao")) === headerKey(status);
}

export function planningProduct(row: OperationalRow, excluded: string) {
  if (statusExcluded(row, excluded)) return false;
  const classification = readText(row, "Classificação", "Classificacao", "Classificac�o", "Tipo");
  return !classification || headerKey(classification).includes("PRODUTO");
}

export function mergePremises(bundle: DimensionBundle, items: DimensionPremise[]): DimensionBundle {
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
        standardDose: existing?.standardDose || 0,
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
        standardDose: existing?.standardDose || 0,
      };
    } else if (domain === "CENTRO" || domain === "FAZENDA" || domain === "NUCLEO") {
      centerToNucleus[key] = value;
    } else if (domain === "CULTURA") {
      cultureToCycle[key] = value;
    } else if (domain === "CONVERSAO" || domain === "CONVERSAODEDOSE") {
      const pair = item.key.split("|").map(normalizeMaterial);
      const factor = numberFrom(value);
      if (pair[0] && pair[1] && factor > 0) conversions[pair[0] + "|" + pair[1]] = factor;
    }
  });
  return { materials, centerToNucleus, cultureToCycle, conversions };
}

export function buildPendingSignals({
  pendingOrders,
  dimensions,
  farmToNucleus,
  transitByPendingRow,
  now,
}: {
  pendingOrders: OperationalRow[];
  dimensions: DimensionBundle;
  farmToNucleus: Record<string, string>;
  transitByPendingRow: Map<OperationalRow, number>;
  now: Date;
}): PendingSignal[] {
  return pendingOrders
    .map((row, index) => {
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
        // Mantém o vínculo das tarefas já registradas para datas ISO antes interpretadas em UTC.
        id: normalizeMaterial([reference, product.rawName, nucleus, previousDueDate ? dateKey(previousDueDate) : String(index)].join("|")) || `pedido-${index}`,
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
        ...pendingSignalStatus(daysUntil),
      };
    })
    .filter((signal) => signal.quantity > 0.000001)
    .sort((left, right) => (left.daysUntil ?? Number.MAX_SAFE_INTEGER) - (right.daysUntil ?? Number.MAX_SAFE_INTEGER));
}
