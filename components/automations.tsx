"use client";

import { useCallback, useEffect, useState } from "react";
import { importSources } from "@/lib/import-parse";

type Schedule = { enabled: boolean; weekdays: number[]; times: string[] };
type Settings = {
  paused: boolean;
  pausedSources: string[];
  schedule: Schedule;
  updatedBy: string;
  updatedAt: string | null;
  lastPollAt: string | null;
};
type AutomationEvent = {
  id: string;
  kind: "extracao" | "importacao";
  origin: string;
  source: string;
  fileName: string;
  status: string;
  rows: number;
  detail: string;
  actor: string;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
};
type ImportSummary = { fileName?: string; fileModifiedAt?: string; importedAt?: string; rows?: number; origin?: string };
type Overview = {
  settings: Settings;
  events: AutomationEvent[];
  imports: Record<string, ImportSummary | undefined>;
  config: { tokenReady: boolean; timeZone: string; nextSlot: { daysAhead: number; weekday: number; time: string } | null };
};

const weekdayLabels = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
const time = new Intl.DateTimeFormat("pt-BR", { timeStyle: "short" });
const pollMinutes = 5;

const statusLabels: Record<string, { label: string; tone: "ok" | "warn" | "error" | "neutral" }> = {
  solicitada: { label: "Na fila", tone: "warn" },
  executando: { label: "Em andamento", tone: "warn" },
  concluida: { label: "Concluída", tone: "ok" },
  erro: { label: "Erro", tone: "error" },
  "sem retorno": { label: "Sem retorno", tone: "error" },
  cancelada: { label: "Cancelada", tone: "neutral" },
  importado: { label: "Importado", tone: "ok" },
  igual: { label: "Sem mudança", tone: "neutral" },
  ignorado: { label: "Ignorado", tone: "neutral" },
  pausado: { label: "Pausado", tone: "warn" },
  recusado: { label: "Recusado", tone: "error" },
};
const toneClass = { ok: "text-emerald-800", warn: "text-amber-900", error: "text-rose-800", neutral: "text-slate-600" };
const originLabels: Record<string, string> = { manual: "Atualizar agora", agenda: "Agenda", "power-automate": "Power Automate" };

async function api<T>(body?: object): Promise<T> {
  const response = await fetch("/api/automations", body
    ? { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    : { credentials: "include" });
  const result = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(result.error || "Não foi possível acessar as automações.");
  return result;
}

function ago(value: string | null, now: number) {
  if (!value) return null;
  const minutes = Math.max(0, Math.round((now - new Date(value).getTime()) / 60000));
  if (minutes < 1) return "agora há pouco";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `há ${hours} h` : `em ${dateTime.format(new Date(value))}`;
}

function describeNext(next: Overview["config"]["nextSlot"]) {
  if (!next) return null;
  const day = next.daysAhead === 0 ? "hoje" : next.daysAhead === 1 ? "amanhã" : weekdayLabels[next.weekday].toLowerCase();
  return `${day} às ${next.time}`;
}

const sourceTitle = (key: string) => importSources.find((source) => source.key === key)?.title || key;

export function Automations() {
  const [data, setData] = useState<Overview | null>(null);
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [newTime, setNewTime] = useState("06:00");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const apply = useCallback((result: Overview, resetSchedule: boolean) => {
    setData(result);
    setNow(Date.now());
    if (resetSchedule) setSchedule(result.settings.schedule);
  }, []);

  const activeRun = data?.events.find((event) => event.kind === "extracao" && (event.status === "solicitada" || event.status === "executando"));

  useEffect(() => {
    let alive = true;
    api<Overview>()
      .then((result) => alive && apply(result, true))
      .catch((error) => alive && setMessage({ tone: "error", text: error instanceof Error ? error.message : "Falha ao carregar." }));
    return () => {
      alive = false;
    };
  }, [apply]);

  // Enquanto há extração na fila ou rodando, atualiza a tela sozinha.
  useEffect(() => {
    if (!activeRun) return;
    const timer = window.setInterval(() => {
      api<Overview>().then((result) => apply(result, false)).catch(() => undefined);
    }, 30000);
    return () => window.clearInterval(timer);
  }, [activeRun, apply]);

  async function act(label: string, work: () => Promise<string | void>, resetSchedule = false) {
    setBusy(label);
    setMessage(null);
    try {
      const text = await work();
      if (text) setMessage({ tone: "ok", text });
      apply(await api<Overview>(), resetSchedule);
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : "Falha na operação." });
    } finally {
      setBusy("");
    }
  }

  const saveSettings = (changes: Partial<Settings>, label: string, text: string, resetSchedule = false) =>
    act(label, async () => {
      if (!data) return;
      const { paused, pausedSources, schedule: current } = data.settings;
      await api({ action: "save", settings: { paused, pausedSources, schedule: current, ...changes } });
      return text;
    }, resetSchedule);

  if (!data || !schedule) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">Automação do SAP</h2>
        {message ? <p className="mt-3 text-sm text-rose-800" role="alert">{message.text}</p> : <p className="mt-2 text-sm text-slate-500">Carregando…</p>}
      </section>
    );
  }

  const { settings, config, events, imports } = data;
  const lastPoll = ago(settings.lastPollAt, now);
  const pollLate = !settings.lastPollAt || now - new Date(settings.lastPollAt).getTime() > 3 * pollMinutes * 60000;
  const scheduleChanged = JSON.stringify(schedule) !== JSON.stringify(settings.schedule);
  const lastEventBySource = new Map<string, AutomationEvent>();
  for (const event of events) if (event.kind === "importacao" && event.source && !lastEventBySource.has(event.source)) lastEventBySource.set(event.source, event);

  const toggleDay = (day: number) =>
    setSchedule({ ...schedule, weekdays: schedule.weekdays.includes(day) ? schedule.weekdays.filter((item) => item !== day) : [...schedule.weekdays, day].sort() });
  const toggleSource = (key: string) => {
    const paused = settings.pausedSources.includes(key);
    void saveSettings(
      { pausedSources: paused ? settings.pausedSources.filter((item) => item !== key) : [...settings.pausedSources, key] },
      `source-${key}`,
      paused ? `${sourceTitle(key)} voltou a receber arquivos.` : `${sourceTitle(key)} pausada: arquivos que chegarem ficam só no histórico.`,
    );
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5" aria-labelledby="automacao-sap">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold" id="automacao-sap">
            Automação do SAP{" "}
            <span className={`ml-1 rounded-full px-2 py-0.5 text-xs font-bold ${settings.paused ? "bg-amber-100 text-amber-950" : "bg-emerald-100 text-emerald-900"}`}>
              {settings.paused ? "Pausada" : "Ativa"}
            </span>
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            O Power Automate consulta o AgroNexus a cada {pollMinutes} minutos, roda a extração no computador com SAP quando for a hora e envia os arquivos da pasta do SharePoint.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className="rounded-xl bg-emerald-800 px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
            disabled={Boolean(activeRun) || Boolean(busy)}
            onClick={() => void act("run", async () => {
              await api({ action: "run" });
              return `Atualização solicitada. O Power Automate inicia em até ${pollMinutes} minutos.`;
            })}
            title={activeRun ? "Já existe uma extração na fila ou em andamento" : "Pede uma extração do SAP agora"}
            type="button"
          >
            {busy === "run" ? "Solicitando…" : "Atualizar agora"}
          </button>
          <button
            className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold disabled:opacity-60"
            disabled={Boolean(busy)}
            onClick={() => void saveSettings(
              { paused: !settings.paused },
              "pause",
              settings.paused ? "Automação retomada." : "Automação pausada: nenhuma extração começa e os arquivos que chegarem não alteram a base.",
            )}
            type="button"
          >
            {settings.paused ? "Retomar" : "Pausar tudo"}
          </button>
        </div>
      </div>

      {!config.tokenReady ? (
        <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" role="status">
          <strong>A automação ainda não está ligada.</strong> Cadastre na Vercel a variável <code>IMPORT_TOKEN</code> (texto aleatório com 24 caracteres ou mais), faça o Redeploy e use o mesmo valor nos fluxos do Power Automate.
        </div>
      ) : null}

      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
        <div className={`rounded-xl border p-3 ${pollLate ? "border-amber-300 bg-amber-50" : "border-slate-200"}`}>
          <dt className="text-xs font-semibold uppercase text-slate-500">Power Automate</dt>
          <dd className="mt-1">{lastPoll ? `Última consulta ${lastPoll}` : "Ainda não consultou"}</dd>
          {pollLate && settings.lastPollAt ? <dd className="text-xs text-amber-950">Sem contato recente: confira se o fluxo está ligado.</dd> : null}
        </div>
        <div className="rounded-xl border border-slate-200 p-3">
          <dt className="text-xs font-semibold uppercase text-slate-500">Próxima extração agendada</dt>
          <dd className="mt-1">{settings.paused ? "Pausada" : describeNext(config.nextSlot) || "Agenda desligada"}</dd>
        </div>
        <div className={`rounded-xl border p-3 ${activeRun ? "border-amber-300 bg-amber-50" : "border-slate-200"}`}>
          <dt className="text-xs font-semibold uppercase text-slate-500">Agora</dt>
          {activeRun ? (
            <dd className="mt-1">
              {activeRun.status === "solicitada"
                ? `Na fila desde ${time.format(new Date(activeRun.createdAt))}${activeRun.actor ? `, por ${activeRun.actor}` : ""}.`
                : `Extração em andamento desde ${time.format(new Date(activeRun.startedAt || activeRun.createdAt))}.`}
              {activeRun.status === "solicitada" && settings.paused ? <span className="block text-xs text-amber-950">Começa quando a automação for retomada.</span> : null}
              {activeRun.status === "solicitada" ? (
                <button
                  className="mt-2 rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold"
                  disabled={Boolean(busy)}
                  onClick={() => void act("cancel", async () => {
                    await api({ action: "cancel", id: activeRun.id });
                    return "Solicitação cancelada.";
                  })}
                  type="button"
                >
                  Cancelar solicitação
                </button>
              ) : null}
            </dd>
          ) : (
            <dd className="mt-1">Nenhuma extração em andamento.</dd>
          )}
        </div>
      </dl>

      {message ? (
        <p className={`mt-3 rounded-xl border p-3 text-sm ${message.tone === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-rose-300 bg-rose-50 text-rose-800"}`} role={message.tone === "ok" ? "status" : "alert"}>
          {message.text}
        </p>
      ) : null}

      <form
        className="mt-4 grid gap-3 rounded-xl border border-slate-200 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void saveSettings({ schedule }, "schedule", schedule.enabled ? "Agenda salva." : "Agenda salva (desligada).", true);
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Agenda da extração</h3>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input checked={schedule.enabled} onChange={(event) => setSchedule({ ...schedule, enabled: event.target.checked })} type="checkbox" />
            Rodar automaticamente
          </label>
        </div>
        <fieldset>
          <legend className="text-xs font-semibold text-slate-600">Dias</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {weekdayLabels.map((label, day) => (
              <label className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm" key={label}>
                <input checked={schedule.weekdays.includes(day)} onChange={() => toggleDay(day)} type="checkbox" />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="text-xs font-semibold text-slate-600">Horários (horário de Cuiabá)</legend>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {schedule.times.map((item) => (
              <span className="flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm tabular-nums" key={item}>
                {item}
                <button aria-label={`Remover ${item}`} className="ml-1 text-slate-500 hover:text-rose-800" onClick={() => setSchedule({ ...schedule, times: schedule.times.filter((value) => value !== item) })} type="button">×</button>
              </span>
            ))}
            <input aria-label="Novo horário" className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm" onChange={(event) => setNewTime(event.target.value)} step={300} type="time" value={newTime} />
            <button
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold disabled:opacity-60"
              disabled={!newTime || schedule.times.includes(newTime) || schedule.times.length >= 8}
              onClick={() => setSchedule({ ...schedule, times: [...schedule.times, newTime].sort() })}
              type="button"
            >
              Adicionar horário
            </button>
          </div>
          <p className="mt-1 text-xs text-slate-500">A extração começa até {pollMinutes} minutos depois do horário. O computador com SAP precisa estar ligado e desbloqueado.</p>
        </fieldset>
        <div className="flex flex-wrap items-center gap-2">
          <button className="rounded-xl bg-emerald-800 px-4 py-2 text-sm font-bold text-white disabled:opacity-60" disabled={!scheduleChanged || Boolean(busy)} type="submit">
            {busy === "schedule" ? "Salvando…" : "Salvar agenda"}
          </button>
          {scheduleChanged ? (
            <button className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold" onClick={() => setSchedule(settings.schedule)} type="button">Descartar</button>
          ) : null}
          {settings.updatedBy ? <span className="text-xs text-slate-500">Última alteração por {settings.updatedBy}{settings.updatedAt ? ` em ${dateTime.format(new Date(settings.updatedAt))}` : ""}.</span> : null}
        </div>
      </form>

      <section className="mt-5" aria-label="Fontes recebidas automaticamente">
        <h3 className="text-sm font-semibold">Fontes</h3>
        <div className="mt-2 overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr>{["Fonte", "Arquivo de", "Carregado em", "Linhas", "Último envio automático", "Recebimento"].map((head) => <th className="px-3 py-2 font-semibold" key={head}>{head}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {importSources.map((source) => {
                const summary = imports[source.key];
                const last = lastEventBySource.get(source.key);
                const status = last ? statusLabels[last.status] : null;
                const paused = settings.pausedSources.includes(source.key);
                return (
                  <tr key={source.key}>
                    <td className="px-3 py-2 font-medium">{source.title}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{summary?.fileModifiedAt ? dateTime.format(new Date(summary.fileModifiedAt)) : "—"}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {summary?.importedAt ? dateTime.format(new Date(summary.importedAt)) : "—"}
                      {summary?.origin ? <span className="block text-xs text-slate-500">{summary.origin}</span> : summary?.importedAt ? <span className="block text-xs text-slate-500">Tela de Importações</span> : null}
                    </td>
                    <td className="px-3 py-2 tabular-nums">{summary?.rows ?? "—"}</td>
                    <td className="px-3 py-2">
                      {last ? (
                        <>
                          <span className={`font-semibold ${toneClass[status?.tone || "neutral"]}`}>{status?.label || last.status}</span>
                          <span className="block text-xs text-slate-500">{ago(last.createdAt, now)}</span>
                        </>
                      ) : "—"}
                    </td>
                    <td className="px-3 py-2">
                      <button
                        aria-pressed={!paused}
                        className={`whitespace-nowrap rounded-lg border px-3 py-1 text-xs font-semibold disabled:opacity-60 ${paused ? "border-amber-300 bg-amber-50 text-amber-950" : "border-slate-300"}`}
                        disabled={Boolean(busy)}
                        onClick={() => toggleSource(source.key)}
                        type="button"
                      >
                        {paused ? "Pausada · retomar" : "Recebendo · pausar"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-1 text-xs text-slate-500">Enquanto uma fonte está pausada, os arquivos dela ficam só no histórico; ao retomar, a próxima extração atualiza a base.</p>
      </section>

      <section className="mt-5" aria-label="Histórico de automações">
        <h3 className="text-sm font-semibold">Histórico</h3>
        <div className="mt-2 max-h-[420px] overflow-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-600">
              <tr>{["Quando", "Tipo", "Origem", "Fonte / arquivo", "Situação", "Linhas", "Detalhe"].map((head) => <th className="px-3 py-2 font-semibold" key={head}>{head}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {events.length ? events.map((event) => {
                const status = statusLabels[event.status];
                return (
                  <tr key={event.id}>
                    <td className="px-3 py-2 whitespace-nowrap">{dateTime.format(new Date(event.createdAt))}</td>
                    <td className="px-3 py-2">{event.kind === "extracao" ? "Extração SAP" : "Arquivo"}</td>
                    <td className="px-3 py-2">{originLabels[event.origin] || event.origin || "—"}{event.actor && event.kind === "extracao" ? <span className="block text-xs text-slate-500">{event.actor}</span> : null}</td>
                    <td className="px-3 py-2">{event.kind === "extracao" ? "—" : <>{event.source ? sourceTitle(event.source) : "—"}<span className="block text-xs text-slate-500">{event.fileName}</span></>}</td>
                    <td className={`px-3 py-2 font-semibold ${toneClass[status?.tone || "neutral"]}`}>{status?.label || event.status}</td>
                    <td className="px-3 py-2 tabular-nums">{event.rows || "—"}</td>
                    <td className="px-3 py-2 text-xs text-slate-600">
                      {event.detail || "—"}
                      {event.kind === "extracao" && event.finishedAt && event.startedAt ? <span className="block">Duração: {Math.max(1, Math.round((new Date(event.finishedAt).getTime() - new Date(event.startedAt).getTime()) / 60000))} min</span> : null}
                    </td>
                  </tr>
                );
              }) : (
                <tr><td className="px-3 py-3 text-slate-600" colSpan={7}>Nenhuma automação registrada ainda.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </section>
  );
}
