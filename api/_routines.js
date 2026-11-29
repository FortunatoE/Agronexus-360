// Rotinas de e-mail: armazenamento, histórico, montagem e envio.
import { randomBytes } from "node:crypto";
import { ensureSchema, readWorkspaceValues, sql } from "./_core.js";
import { allowedRecipients, planRoutine, routineKindLabels, routineRunsToday } from "./_generated/email-routines.mjs";

const kinds = Object.keys(routineKindLabels);
let routineSchemaReady;

export const routineTimeZone = process.env.ROUTINES_TIMEZONE || "America/Cuiaba";
// Horário do agendamento em vercel.json (10:00 UTC = 06:00 em Cuiabá).
export const scheduleLabel = "diariamente por volta das 06h (horário de Cuiabá)";

export function emailConfig() {
  const domains = (process.env.EMAIL_ALLOWED_DOMAINS || "agroboaesperanca.com.br").split(/[,;\s]+/).filter(Boolean);
  return {
    from: process.env.EMAIL_FROM || "",
    replyTo: process.env.EMAIL_REPLY_TO || "",
    domains,
    ready: Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM),
    scheduleReady: Boolean(process.env.CRON_SECRET),
  };
}

async function ensureRoutineSchema() {
  await ensureSchema();
  if (!routineSchemaReady) routineSchemaReady = (async () => {
    const db = sql();
    await db`CREATE TABLE IF NOT EXISTS agronexus_email_routines (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      kind TEXT NOT NULL,
      active BOOLEAN NOT NULL DEFAULT FALSE,
      weekdays INT[] NOT NULL DEFAULT '{}',
      minimum_days INT NOT NULL DEFAULT 0,
      nuclei TEXT[] NOT NULL DEFAULT '{}',
      updated_by TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
    await db`CREATE TABLE IF NOT EXISTS agronexus_email_runs (
      id TEXT PRIMARY KEY,
      routine_id TEXT NOT NULL,
      routine_name TEXT NOT NULL DEFAULT '',
      run_date DATE,
      unit TEXT NOT NULL DEFAULT '',
      mode TEXT NOT NULL,
      status TEXT NOT NULL,
      recipients TEXT NOT NULL DEFAULT '',
      item_count INT NOT NULL DEFAULT 0,
      detail TEXT NOT NULL DEFAULT '',
      actor TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
    // Garante um único envio por rotina, dia e unidade (agendado ou manual).
    await db`CREATE UNIQUE INDEX IF NOT EXISTS agronexus_email_runs_once
      ON agronexus_email_runs (routine_id, run_date, unit) WHERE mode <> 'teste'`;
    await db`CREATE INDEX IF NOT EXISTS agronexus_email_runs_created ON agronexus_email_runs (created_at DESC)`;
  })().catch((error) => {
    routineSchemaReady = undefined;
    throw error;
  });
  return routineSchemaReady;
}

const fromRow = (row) => ({
  id: row.id,
  name: row.name,
  kind: row.kind,
  active: row.active,
  weekdays: (row.weekdays || []).map(Number),
  minimumDays: Number(row.minimum_days) || 0,
  nuclei: row.nuclei || [],
  updatedBy: row.updated_by,
  updatedAt: row.updated_at,
});

export async function listRoutines() {
  await ensureRoutineSchema();
  return (await sql()`SELECT * FROM agronexus_email_routines ORDER BY created_at ASC`).map(fromRow);
}

export async function listRuns(limit = 60) {
  await ensureRoutineSchema();
  return sql()`SELECT id, routine_id AS "routineId", routine_name AS "routineName", to_char(run_date, 'YYYY-MM-DD') AS "runDate", unit, mode, status,
    recipients, item_count AS "itemCount", detail, actor, created_at AS "createdAt"
    FROM agronexus_email_runs ORDER BY created_at DESC LIMIT ${limit}`;
}

export function validateRoutine(input) {
  const name = String(input?.name || "").trim().slice(0, 80);
  const kind = String(input?.kind || "");
  const weekdays = [...new Set((Array.isArray(input?.weekdays) ? input.weekdays : []).map(Number))].filter((day) => Number.isInteger(day) && day >= 0 && day <= 6).sort();
  const minimumDays = Math.max(0, Math.min(365, Math.round(Number(input?.minimumDays) || 0)));
  const nuclei = [...new Set((Array.isArray(input?.nuclei) ? input.nuclei : []).map((item) => String(item).trim()).filter(Boolean))].slice(0, 60);
  if (!name) throw Object.assign(new Error("Informe o nome da rotina."), { status: 400 });
  if (!kinds.includes(kind)) throw Object.assign(new Error("Tipo de rotina inválido."), { status: 400 });
  if (input?.active && !weekdays.length) throw Object.assign(new Error("Escolha pelo menos um dia da semana para ativar a rotina."), { status: 400 });
  return { id: String(input?.id || ""), name, kind, active: Boolean(input?.active), weekdays, minimumDays, nuclei };
}

export async function saveRoutine(input, user) {
  await ensureRoutineSchema();
  const routine = validateRoutine(input);
  const actor = user.name || user.username;
  if (routine.id) {
    const rows = await sql()`UPDATE agronexus_email_routines SET name = ${routine.name}, kind = ${routine.kind}, active = ${routine.active},
      weekdays = ${routine.weekdays}, minimum_days = ${routine.minimumDays}, nuclei = ${routine.nuclei}, updated_by = ${actor}, updated_at = NOW()
      WHERE id = ${routine.id} RETURNING *`;
    if (!rows[0]) throw Object.assign(new Error("Rotina não encontrada."), { status: 404 });
    return fromRow(rows[0]);
  }
  const id = `rot_${randomBytes(8).toString("base64url")}`;
  const rows = await sql()`INSERT INTO agronexus_email_routines (id, name, kind, active, weekdays, minimum_days, nuclei, updated_by)
    VALUES (${id}, ${routine.name}, ${routine.kind}, ${routine.active}, ${routine.weekdays}, ${routine.minimumDays}, ${routine.nuclei}, ${actor}) RETURNING *`;
  return fromRow(rows[0]);
}

export async function deleteRoutine(id) {
  await ensureRoutineSchema();
  await sql()`DELETE FROM agronexus_email_routines WHERE id = ${String(id || "")}`;
}

async function routineWorkspace() {
  return readWorkspaceValues(["datasets", "bundle", "dimensionPremises", "premises", "tasks", "emailSettings"]);
}

export async function previewRoutine(input, today) {
  const routine = validateRoutine({ ...input, active: false });
  const plan = planRoutine(routine, await routineWorkspace(), today);
  const { domains } = emailConfig();
  return {
    messages: plan.messages.map((message) => {
      const { accepted, rejected } = allowedRecipients([...message.to, ...message.cc], domains);
      return { unit: message.unit, to: message.to, cc: message.cc, subject: message.subject, count: message.count, blocked: rejected, willSend: accepted.some((address) => message.to.includes(address)), html: message.html };
    }),
    missingRecipients: plan.missingRecipients,
    emptyUnits: plan.emptyUnits,
  };
}

async function sendEmail({ to, cc, subject, html, text, idempotencyKey }) {
  const config = emailConfig();
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey.slice(0, 256) } : {}),
    },
    body: JSON.stringify({ from: config.from, to, ...(cc.length ? { cc } : {}), ...(config.replyTo ? { reply_to: config.replyTo } : {}), subject, html, text }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(result?.message || result?.name || `O serviço de e-mail recusou o envio (${response.status}).`).slice(0, 300));
  return result?.id || "";
}

async function claimRun({ routine, runDate, unit, mode, recipients, count, actor }) {
  const rows = await sql()`INSERT INTO agronexus_email_runs (id, routine_id, routine_name, run_date, unit, mode, status, recipients, item_count, actor)
    VALUES (${`env_${randomBytes(8).toString("base64url")}`}, ${routine.id}, ${routine.name}, ${runDate}, ${unit}, ${mode}, 'enviando', ${recipients}, ${count}, ${actor})
    ON CONFLICT (routine_id, run_date, unit) WHERE mode <> 'teste'
    DO UPDATE SET status = 'enviando', mode = EXCLUDED.mode, recipients = EXCLUDED.recipients, item_count = EXCLUDED.item_count, actor = EXCLUDED.actor, detail = '', created_at = NOW()
    WHERE agronexus_email_runs.status = 'falhou'
    RETURNING id`;
  return rows[0]?.id || null;
}

async function logRun({ id, routine, unit, mode, status, recipients = "", count = 0, detail = "", actor = "" }) {
  if (id) {
    await sql()`UPDATE agronexus_email_runs SET status = ${status}, detail = ${detail.slice(0, 500)} WHERE id = ${id}`;
    return;
  }
  // Registros sem envio ficam sem data: assim não ocupam a vaga única do dia.
  await sql()`INSERT INTO agronexus_email_runs (id, routine_id, routine_name, run_date, unit, mode, status, recipients, item_count, detail, actor)
    VALUES (${`env_${randomBytes(8).toString("base64url")}`}, ${routine.id}, ${routine.name}, NULL, ${unit}, ${mode}, ${status}, ${recipients}, ${count}, ${detail.slice(0, 500)}, ${actor})`;
}

// Executa uma rotina. mode: "agendada" | "manual" | "teste".
export async function runRoutine(routine, { mode, today, actor = "agendamento", testRecipient = "", workspace }) {
  await ensureRoutineSchema();
  const config = emailConfig();
  if (!config.ready) throw Object.assign(new Error("O envio ainda não está configurado: defina EMAIL_FROM na Vercel com um remetente verificado no Resend."), { status: 503 });
  const plan = planRoutine(routine, workspace || (await routineWorkspace()), today.date);
  const summary = { sent: 0, skipped: 0, failed: 0, blocked: 0, missing: plan.missingRecipients.length };

  if (mode === "teste") {
    const { accepted } = allowedRecipients([testRecipient], config.domains);
    if (!accepted.length) throw Object.assign(new Error(`Use um endereço de teste dos domínios permitidos (${config.domains.join(", ")}).`), { status: 400 });
    const message = plan.messages[0];
    if (!message) return { ...summary, detail: "Nenhuma unidade com pendências e destinatário para testar." };
    const id = await sendEmail({ to: accepted, cc: [], subject: `[TESTE] ${message.subject}`, html: message.html, text: message.text });
    await sql()`INSERT INTO agronexus_email_runs (id, routine_id, routine_name, run_date, unit, mode, status, recipients, item_count, detail, actor)
      VALUES (${`env_${randomBytes(8).toString("base64url")}`}, ${routine.id}, ${routine.name}, NULL, ${message.unit}, 'teste', 'enviado', ${accepted.join(", ")}, ${message.count}, ${`Resend ${id}`}, ${actor})`;
    return { ...summary, sent: 1, detail: `Teste da unidade ${message.unit} enviado para ${accepted[0]}.` };
  }

  for (const message of plan.messages) {
    const { accepted, rejected } = allowedRecipients([...message.to, ...message.cc], config.domains);
    const to = accepted.filter((address) => message.to.includes(address));
    const cc = accepted.filter((address) => !message.to.includes(address));
    const recipients = [...to, ...cc].join(", ");
    if (!to.length) {
      summary.blocked += 1;
      await logRun({ routine, unit: message.unit, mode, status: "bloqueado", recipients: rejected.join(", "), count: message.count, detail: "Destinatários fora dos domínios permitidos.", actor });
      continue;
    }
    const runId = await claimRun({ routine, runDate: today.key, unit: message.unit, mode, recipients, count: message.count, actor });
    if (!runId) {
      summary.skipped += 1;
      continue;
    }
    try {
      const providerId = await sendEmail({ to, cc, subject: message.subject, html: message.html, text: message.text, idempotencyKey: `${routine.id}-${today.key}-${message.unit}` });
      summary.sent += 1;
      await logRun({ id: runId, status: "enviado", detail: [`Resend ${providerId}`, rejected.length ? `Ignorados: ${rejected.join(", ")}` : ""].filter(Boolean).join(" · ") });
    } catch (error) {
      summary.failed += 1;
      await logRun({ id: runId, status: "falhou", detail: error instanceof Error ? error.message : "Falha no envio." });
    }
  }
  for (const missing of plan.missingRecipients) {
    await logRun({ routine, unit: missing.unit, mode, status: "sem destinatário", count: missing.count, detail: "Cadastre o e-mail da unidade em Configurações → E-mails por núcleo.", actor });
  }
  return summary;
}

export async function runScheduledRoutines(today) {
  const routines = (await listRoutines()).filter((routine) => routineRunsToday(routine, today.weekday));
  if (!routines.length) return [];
  const workspace = await routineWorkspace();
  const results = [];
  for (const routine of routines) {
    try {
      results.push({ routine: routine.name, ...(await runRoutine(routine, { mode: "agendada", today, workspace })) });
    } catch (error) {
      results.push({ routine: routine.name, error: error instanceof Error ? error.message : "Falha" });
    }
  }
  return results;
}
