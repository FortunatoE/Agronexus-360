// Automação do SAP: configuração (pausa e agenda), fila de extrações e
// histórico de tudo que o Power Automate pediu ou enviou.
import { randomBytes, timingSafeEqual } from "node:crypto";
import { ensureSchema, sql } from "./_core.js";
import { automationTimeZone, defaultSettings, dueSlots, localClock, normalizeSettings, staleRunMinutes } from "./_automation-schedule.js";
import { importSources } from "./_generated/import-parse.mjs";

export const sourceKeys = importSources.map((source) => source.key);
const pendingKey = "pendente";
let schemaReady;

// Mesmo token para enviar arquivos e para consultar a fila.
export function tokenAuthorized(request) {
  const token = process.env.IMPORT_TOKEN || "";
  const header = String(request.headers?.authorization || "");
  const expected = `Bearer ${token}`;
  return token.length >= 24 && header.length === expected.length && timingSafeEqual(Buffer.from(header), Buffer.from(expected));
}

async function ensureAutomationSchema() {
  await ensureSchema();
  if (!schemaReady) schemaReady = (async () => {
    const db = sql();
    await db`CREATE TABLE IF NOT EXISTS agronexus_automation_settings (
      id TEXT PRIMARY KEY,
      payload JSONB NOT NULL,
      updated_by TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_poll_at TIMESTAMPTZ
    )`;
    await db`CREATE TABLE IF NOT EXISTS agronexus_automation_events (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      run_key TEXT,
      origin TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT '',
      file_name TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL,
      row_count INT NOT NULL DEFAULT 0,
      detail TEXT NOT NULL DEFAULT '',
      actor TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      started_at TIMESTAMPTZ,
      finished_at TIMESTAMPTZ
    )`;
    // Um horário da agenda roda uma vez só; "pendente" garante uma só solicitação na fila.
    await db`CREATE UNIQUE INDEX IF NOT EXISTS agronexus_automation_events_run_key ON agronexus_automation_events (run_key)`;
    await db`CREATE INDEX IF NOT EXISTS agronexus_automation_events_created ON agronexus_automation_events (created_at DESC)`;
  })().catch((error) => {
    schemaReady = undefined;
    throw error;
  });
  return schemaReady;
}

const newId = () => `auto-${Date.now()}-${randomBytes(4).toString("hex")}`;
const text = (value, max = 500) => String(value ?? "").slice(0, max);

export async function readSettings() {
  await ensureAutomationSchema();
  const rows = await sql()`SELECT payload, updated_by, updated_at::text AS updated_at, last_poll_at::text AS last_poll_at
    FROM agronexus_automation_settings WHERE id = 'default' LIMIT 1`;
  const row = rows[0];
  return {
    ...normalizeSettings(row?.payload || defaultSettings, sourceKeys),
    updatedBy: row?.updated_by || "",
    updatedAt: row?.updated_at || null,
    lastPollAt: row?.last_poll_at || null,
  };
}

export async function saveSettings(input, actor) {
  await ensureAutomationSchema();
  const settings = normalizeSettings(input, sourceKeys);
  if (settings.schedule.enabled && (!settings.schedule.weekdays.length || !settings.schedule.times.length)) {
    throw Object.assign(new Error("Escolha ao menos um dia e um horário para a agenda."), { status: 400 });
  }
  await sql()`INSERT INTO agronexus_automation_settings (id, payload, updated_by, updated_at)
    VALUES ('default', ${JSON.stringify(settings)}::jsonb, ${text(actor, 120)}, NOW())
    ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload, updated_by = EXCLUDED.updated_by, updated_at = NOW()`;
  return readSettings();
}

export async function sourcePaused(key) {
  const settings = await readSettings();
  return settings.paused || settings.pausedSources.includes(key);
}

export async function recordEvent({ kind, origin = "", source = "", fileName = "", status, rows = 0, detail = "", actor = "" }) {
  await ensureAutomationSchema();
  await sql()`INSERT INTO agronexus_automation_events (id, kind, origin, source, file_name, status, row_count, detail, actor)
    VALUES (${newId()}, ${kind}, ${text(origin, 40)}, ${text(source, 60)}, ${text(fileName, 200)}, ${status}, ${Number(rows) || 0}, ${text(detail)}, ${text(actor, 120)})`;
}

export async function listEvents(limit = 80) {
  await ensureAutomationSchema();
  return sql()`SELECT id, kind, origin, source, file_name AS "fileName", status, row_count AS rows, detail, actor,
      created_at::text AS "createdAt", started_at::text AS "startedAt", finished_at::text AS "finishedAt"
    FROM agronexus_automation_events ORDER BY created_at DESC LIMIT ${limit}`;
}

// Extração que nunca informou o fim deixa de bloquear a fila.
async function expireStaleRuns(db) {
  await db`UPDATE agronexus_automation_events
    SET status = 'sem retorno', finished_at = NOW(), detail = 'O Power Automate não informou o fim da extração.'
    WHERE kind = 'extracao' AND status = 'executando' AND started_at < NOW() - make_interval(mins => ${staleRunMinutes})`;
}

// Pedido de "Atualizar agora": entra na fila até o Power Automate buscar.
export async function requestRun(actor) {
  await ensureAutomationSchema();
  const db = sql();
  await expireStaleRuns(db);
  const busy = await db`SELECT status FROM agronexus_automation_events
    WHERE kind = 'extracao' AND status IN ('solicitada', 'executando') LIMIT 1`;
  if (busy[0]) {
    throw Object.assign(new Error(busy[0].status === "executando" ? "Uma extração já está em andamento." : "Já existe uma atualização na fila."), { status: 409 });
  }
  const inserted = await db`INSERT INTO agronexus_automation_events (id, kind, run_key, origin, status, actor)
    VALUES (${newId()}, 'extracao', ${pendingKey}, 'manual', 'solicitada', ${text(actor, 120)})
    ON CONFLICT (run_key) DO NOTHING RETURNING id`;
  if (!inserted[0]) throw Object.assign(new Error("Já existe uma atualização na fila."), { status: 409 });
  return inserted[0].id;
}

export async function cancelRun(id, actor) {
  await ensureAutomationSchema();
  const rows = await sql()`UPDATE agronexus_automation_events
    SET status = 'cancelada', run_key = 'manual:' || id, finished_at = NOW(), detail = ${`Cancelada por ${text(actor, 120)}.`}
    WHERE id = ${String(id)} AND status = 'solicitada' RETURNING id`;
  if (!rows[0]) throw Object.assign(new Error("A solicitação já foi iniciada ou não existe mais."), { status: 409 });
}

// Consulta do Power Automate: devolve se deve rodar a extração agora.
export async function claimNext(now = new Date()) {
  await ensureAutomationSchema();
  const db = sql();
  await db`INSERT INTO agronexus_automation_settings (id, payload, last_poll_at)
    VALUES ('default', ${JSON.stringify(defaultSettings)}::jsonb, NOW())
    ON CONFLICT (id) DO UPDATE SET last_poll_at = NOW()`;
  await expireStaleRuns(db);
  const running = await db`SELECT id FROM agronexus_automation_events WHERE kind = 'extracao' AND status = 'executando' LIMIT 1`;
  if (running[0]) return { run: false, reason: "Uma extração já está em andamento." };
  const settings = await readSettings();
  if (settings.paused) return { run: false, reason: "Automação pausada no AgroNexus." };

  const manual = await db`UPDATE agronexus_automation_events
    SET status = 'executando', started_at = NOW(), run_key = 'manual:' || id
    WHERE run_key = ${pendingKey} AND status = 'solicitada'
    RETURNING id, actor`;
  if (manual[0]) return { run: true, runId: manual[0].id, origin: "manual", requestedBy: manual[0].actor };

  for (const slot of dueSlots(settings, localClock(automationTimeZone, now))) {
    const claimed = await db`INSERT INTO agronexus_automation_events (id, kind, run_key, origin, status, started_at, detail)
      VALUES (${newId()}, 'extracao', ${slot}, 'agenda', 'executando', NOW(), ${`Horário ${slot.slice(-5)}.`})
      ON CONFLICT (run_key) DO NOTHING RETURNING id`;
    if (claimed[0]) return { run: true, runId: claimed[0].id, origin: "agenda" };
  }
  return { run: false, reason: "Nada agendado para agora." };
}

export async function finishRun(id, ok, detail) {
  await ensureAutomationSchema();
  const status = ok ? "concluida" : "erro";
  const rows = await sql()`UPDATE agronexus_automation_events
    SET status = ${status}, finished_at = NOW(), detail = ${text(detail) || (ok ? "Extração concluída." : "O fluxo informou erro.")}
    WHERE id = ${String(id)} AND kind = 'extracao' AND status IN ('executando', 'sem retorno') RETURNING id`;
  if (!rows[0]) throw Object.assign(new Error("Execução não encontrada ou já encerrada."), { status: 404 });
  return status;
}
