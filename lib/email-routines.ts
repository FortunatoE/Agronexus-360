// Monta os e-mails das rotinas de pendências a partir da base central.
// Roda no servidor (agendamento) e na prévia da tela de Configurações.
import { matchPendingTransitRows } from "@/lib/logistics-sap";
import { normalizeMaterial, type DimensionBundle } from "@/lib/material-dimension";
import {
  buildPendingSignals,
  dateFromPlan,
  daysFromToday,
  mergePremises,
  planningProduct,
  type DimensionPremise,
} from "@/lib/pending-signals";
import { buildFarmToNucleus, type OperationalRow } from "@/lib/reconciliation";
import {
  buildTaskNotification,
  buildTransitNotification,
  listTransitNotificationOrders,
  parseNotificationRecipients,
  resolveTaskNotificationOrders,
} from "@/lib/task-notification";

export type RoutineKind = "pedidos" | "transito" | "tarefas";

export type EmailRoutine = {
  id: string;
  name: string;
  kind: RoutineKind;
  active: boolean;
  // 0 = domingo ... 6 = sábado
  weekdays: number[];
  // Pedidos: dias mínimos de atraso. Tarefas: incluir as que vencem em até N dias.
  minimumDays: number;
  // Vazio = todas as unidades com destinatário cadastrado.
  nuclei: string[];
};

export type RoutineWorkspace = {
  datasets?: Record<string, OperationalRow[]>;
  bundle?: DimensionBundle;
  dimensionPremises?: DimensionPremise[];
  premises?: { excludedStatus?: string };
  tasks?: Array<{ id: string; title: string; nucleus?: string; material?: string; owner?: string; dueDate?: string; status?: string }>;
  emailSettings?: { defaultCopy?: string; nucleusRecipients?: Record<string, string> };
};

export type RoutineMessage = {
  unit: string;
  to: string[];
  cc: string[];
  subject: string;
  html: string;
  text: string;
  count: number;
};

export type RoutinePlan = {
  messages: RoutineMessage[];
  // Unidades com pendências, mas sem destinatário cadastrado.
  missingRecipients: { unit: string; count: number }[];
  // Unidades sem pendências: nada é enviado.
  emptyUnits: string[];
};

export const routineKindLabels: Record<RoutineKind, string> = {
  pedidos: "Pedidos atrasados",
  transito: "Materiais em trânsito",
  tarefas: "Tarefas abertas",
};

const emptyBundle: DimensionBundle = { materials: {}, centerToNucleus: {}, cultureToCycle: {}, conversions: {} };

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ?? character);
}

export function buildOpenTasksNotification(unit: string, tasks: { title: string; material?: string; owner?: string; dueDate?: string; status?: string; daysUntil: number | null }[]) {
  const subject = `Tarefas abertas - ${unit}`;
  const format = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
  const headers = ["PRAZO", "SITUAÇÃO", "TAREFA", "MATERIAL", "RESPONSÁVEL"];
  const cells = tasks.map((task) => {
    const due = task.dueDate ? dateFromPlan(`${task.dueDate}T00:00:00`) : null;
    const label = task.daysUntil === null ? "Sem prazo" : task.daysUntil < 0 ? `Vencida há ${-task.daysUntil} dia(s)` : task.daysUntil === 0 ? "Vence hoje" : `Vence em ${task.daysUntil} dia(s)`;
    return [due ? format.format(due) : "—", `${task.status || "Aberta"} · ${label}`, task.title, task.material || "—", task.owner || "—"];
  });
  const cell = "padding:4px 6px;border-bottom:1px solid #e7ebdf;text-align:left";
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"></head><body style="font-family:Calibri,Arial,sans-serif;font-size:14px;color:#1a1a1a">
    <p>Olá,</p>
    <p>Seguem as tarefas abertas da unidade <strong>${escapeHtml(unit)}</strong> registradas no AgroNexus.</p>
    <table style="border-collapse:collapse;font-size:13px"><thead><tr>${headers.map((h) => `<th bgcolor="#438d21" style="color:#fff;background:#438d21;${cell}">${h}</th>`).join("")}</tr></thead>
    <tbody>${cells.map((row) => `<tr>${row.map((value) => `<td style="${cell}">${escapeHtml(value)}</td>`).join("")}</tr>`).join("")}</tbody></table>
    <p><br></p></body></html>`;
  const text = ["Olá,", `Seguem as tarefas abertas da unidade ${unit} registradas no AgroNexus.`, [headers, ...cells].map((row) => row.join("\t")).join("\r\n")].join("\r\n\r\n") + "\r\n";
  return { subject, html, text, count: tasks.length };
}

function selectedUnit(routine: EmailRoutine, unit: string) {
  return !routine.nuclei.length || routine.nuclei.includes(unit);
}

// Prepara os e-mails de uma rotina, sem enviar nada.
export function planRoutine(routine: EmailRoutine, workspace: RoutineWorkspace, today: Date): RoutinePlan {
  const datasets = workspace.datasets || {};
  const dimensions = mergePremises(workspace.bundle || emptyBundle, workspace.dimensionPremises || []);
  const plans = (datasets.planejamento || []).filter((row) => planningProduct(row, workspace.premises?.excludedStatus || "EXCL"));
  const farmToNucleus = buildFarmToNucleus([...plans, ...(datasets.execucao || [])], dimensions, plans);
  const recipients = workspace.emailSettings?.nucleusRecipients || {};
  const copy = parseNotificationRecipients(workspace.emailSettings?.defaultCopy || "") || [];
  const groups = new Map<string, () => Omit<RoutineMessage, "unit" | "to" | "cc">>();

  if (routine.kind === "pedidos") {
    const pendingOrders = datasets.pedidos || [];
    const transitByPendingRow = matchPendingTransitRows(pendingOrders, datasets.transito || [], dimensions);
    const signals = buildPendingSignals({ pendingOrders, dimensions, farmToNucleus, transitByPendingRow, now: today });
    const byUnit = new Map<string, typeof signals>();
    for (const signal of signals) {
      if (signal.daysUntil === null || signal.daysUntil > -routine.minimumDays) continue;
      byUnit.set(signal.nucleus, [...(byUnit.get(signal.nucleus) || []), signal]);
    }
    for (const [unit, candidates] of byUnit) {
      const rows = resolveTaskNotificationOrders(candidates, signals, datasets.pedidosCompra || []);
      if (rows.length) groups.set(unit, () => ({ ...buildTaskNotification(unit, routine.minimumDays, rows), count: rows.length }));
    }
  } else if (routine.kind === "transito") {
    // O destinatário vem do núcleo do centro de destino; o e-mail sai por centro.
    const byCenter = new Map<string, ReturnType<typeof listTransitNotificationOrders>>();
    for (const order of listTransitNotificationOrders(datasets.transito || [])) {
      byCenter.set(order.center, [...(byCenter.get(order.center) || []), order]);
    }
    for (const [center, rows] of byCenter) {
      const unit = farmToNucleus[normalizeMaterial(center)] || center;
      const key = `${unit}\u0000${center}`;
      groups.set(key, () => buildTransitNotification(center, rows));
    }
  } else {
    const byUnit = new Map<string, Parameters<typeof buildOpenTasksNotification>[1]>();
    for (const task of workspace.tasks || []) {
      if (!task.nucleus || task.status === "Concluída") continue;
      const due = task.dueDate ? dateFromPlan(`${task.dueDate}T00:00:00`) : null;
      const daysUntil = due ? daysFromToday(due, today) : null;
      // Sem prazo ou vencendo dentro do horizonte escolhido.
      if (daysUntil !== null && daysUntil > routine.minimumDays) continue;
      byUnit.set(task.nucleus, [...(byUnit.get(task.nucleus) || []), { ...task, daysUntil }]);
    }
    for (const [unit, tasks] of byUnit) {
      tasks.sort((a, b) => (a.daysUntil ?? 1e9) - (b.daysUntil ?? 1e9));
      groups.set(unit, () => buildOpenTasksNotification(unit, tasks));
    }
  }

  const plan: RoutinePlan = { messages: [], missingRecipients: [], emptyUnits: [] };
  const units = new Set<string>();
  for (const [key, build] of groups) {
    const unit = key.split("\u0000")[0];
    if (!selectedUnit(routine, unit)) continue;
    units.add(unit);
    const message = build();
    const to = parseNotificationRecipients(recipients[unit] || "") || [];
    if (!to.length) {
      plan.missingRecipients.push({ unit: key.includes("\u0000") ? `${unit} (${key.split("\u0000")[1]})` : unit, count: message.count });
      continue;
    }
    plan.messages.push({ unit: key.includes("\u0000") ? key.split("\u0000")[1] : unit, to, cc: copy.filter((address) => !to.includes(address)), subject: message.subject, html: message.html, text: message.text, count: message.count });
  }
  const configured = routine.nuclei.length ? routine.nuclei : Object.keys(recipients).filter((unit) => recipients[unit]?.trim());
  plan.emptyUnits = configured.filter((unit) => !units.has(unit)).sort();
  return plan;
}

// Restringe destinatários aos domínios permitidos (proteção contra envio externo).
export function allowedRecipients(addresses: string[], domains: string[]) {
  const allowed = domains.map((domain) => domain.trim().toLowerCase()).filter(Boolean);
  const accepted: string[] = [];
  const rejected: string[] = [];
  for (const address of addresses) {
    const domain = address.split("@").pop()?.toLowerCase() || "";
    (allowed.includes(domain) ? accepted : rejected).push(address);
  }
  return { accepted, rejected };
}

export function routineRunsToday(routine: EmailRoutine, weekday: number) {
  return routine.active && routine.weekdays.includes(weekday);
}
