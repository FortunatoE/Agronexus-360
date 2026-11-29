"use client";

import { useCallback, useEffect, useState } from "react";

type RoutineKind = "pedidos" | "transito" | "tarefas";
type Routine = {
  id?: string;
  name: string;
  kind: RoutineKind;
  active: boolean;
  weekdays: number[];
  minimumDays: number;
  nuclei: string[];
  updatedBy?: string;
  updatedAt?: string;
};
type Run = {
  id: string;
  routineName: string;
  runDate: string | null;
  unit: string;
  mode: string;
  status: string;
  recipients: string;
  itemCount: number;
  detail: string;
  actor: string;
  createdAt: string;
};
type Config = { ready: boolean; scheduleReady: boolean; from: string; domains: string[]; schedule: string; timeZone: string };
type Preview = {
  messages: { unit: string; to: string[]; cc: string[]; subject: string; count: number; blocked: string[]; willSend: boolean; html: string }[];
  missingRecipients: { unit: string; count: number }[];
  emptyUnits: string[];
};

const kindLabels: Record<RoutineKind, string> = {
  pedidos: "Pedidos atrasados",
  transito: "Materiais em trânsito",
  tarefas: "Tarefas abertas",
};
const weekdayLabels = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const emptyRoutine: Routine = { name: "", kind: "pedidos", active: false, weekdays: [1, 2, 3, 4, 5], minimumDays: 5, nuclei: [] };
const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

type RunResult = { sent: number; skipped: number; failed: number; blocked: number; missing: number; detail?: string };
type Overview = { routines: Routine[]; runs: Run[]; config: Config };

async function api<T>(body?: object): Promise<T> {
  const response = await fetch("/api/routines", body
    ? { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    : { credentials: "include" });
  const result = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(result.error || "Não foi possível acessar as rotinas.");
  return result;
}

function describeDays(days: number[]) {
  if (!days.length) return "Nenhum dia";
  if (days.join() === "1,2,3,4,5") return "Dias úteis";
  if (days.length === 7) return "Todos os dias";
  return days.map((day) => weekdayLabels[day]).join(", ");
}

function minimumLabel(kind: RoutineKind) {
  return kind === "pedidos" ? "Atraso mínimo (dias)" : kind === "tarefas" ? "Incluir tarefas que vencem em até (dias)" : "";
}

export function EmailRoutines({ units }: { units: string[] }) {
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [config, setConfig] = useState<Config | null>(null);
  const [draft, setDraft] = useState<Routine | null>(null);
  const [preview, setPreview] = useState<{ routine: Routine; data: Preview; selected: number } | null>(null);
  const [testRecipient, setTestRecipient] = useState("");
  const [confirmRun, setConfirmRun] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const apply = useCallback((result: Overview) => {
    setRoutines(result.routines);
    setRuns(result.runs);
    setConfig(result.config);
  }, []);
  const load = useCallback(async () => apply(await api<Overview>()), [apply]);

  useEffect(() => {
    let alive = true;
    api<Overview>()
      .then((result) => alive && apply(result))
      .catch((error) => alive && setMessage({ tone: "error", text: error instanceof Error ? error.message : "Falha ao carregar." }));
    return () => {
      alive = false;
    };
  }, [apply]);

  async function act(label: string, work: () => Promise<string | void>) {
    setBusy(label);
    setMessage(null);
    try {
      const text = await work();
      if (text) setMessage({ tone: "ok", text });
      await load();
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : "Falha na operação." });
    } finally {
      setBusy("");
    }
  }

  const save = (routine: Routine) => act("save", async () => {
    await api<{ routine: Routine }>({ action: "save", routine });
    setDraft(null);
    return "Rotina salva.";
  });

  const showPreview = (routine: Routine) => act(`preview-${routine.id || "novo"}`, async () => {
    const data = await api<Preview>({ action: "preview", routine });
    setPreview({ routine, data, selected: 0 });
  });

  const describeResult = (result: RunResult) =>
    result.detail || `Enviados: ${result.sent} · já enviados hoje: ${result.skipped} · falhas: ${result.failed} · bloqueados: ${result.blocked} · sem destinatário: ${result.missing}.`;

  const sendTest = (routine: Routine) => act(`test-${routine.id}`, async () => {
    const { result } = await api<{ result: RunResult }>({ action: "test", routine, testRecipient });
    return describeResult(result);
  });

  const runNow = (routine: Routine) => act(`run-${routine.id}`, async () => {
    setConfirmRun("");
    const { result } = await api<{ result: RunResult }>({ action: "run", routine });
    return describeResult(result);
  });

  const toggleDay = (day: number) => draft && setDraft({ ...draft, weekdays: draft.weekdays.includes(day) ? draft.weekdays.filter((item) => item !== day) : [...draft.weekdays, day].sort() });
  const toggleUnit = (unit: string) => draft && setDraft({ ...draft, nuclei: draft.nuclei.includes(unit) ? draft.nuclei.filter((item) => item !== unit) : [...draft.nuclei, unit] });
  const selectedMessage = preview?.data.messages[preview.selected];

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5" aria-labelledby="email-routines-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold" id="email-routines-title">Rotinas de e-mail</h2>
          <p className="mt-1 max-w-3xl text-sm text-slate-600">
            Envio automático das pendências para as unidades, {config?.schedule || "diariamente"}. Cada rotina escolhe os dias da semana e as unidades; os destinatários vêm de “E-mails por núcleo”.
          </p>
        </div>
        <button className="rounded-xl bg-emerald-800 px-4 py-2 text-sm font-bold text-white" onClick={() => setDraft({ ...emptyRoutine })} type="button">
          Nova rotina
        </button>
      </div>

      {config && (!config.ready || !config.scheduleReady) ? (
        <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" role="status">
          <strong>O envio ainda não está liberado.</strong>
          <ul className="mt-1 list-disc pl-5">
            {!config.ready ? <li>Defina na Vercel a variável <code>EMAIL_FROM</code> com um remetente de um domínio verificado no Resend.</li> : null}
            {!config.scheduleReady ? <li>Defina na Vercel a variável <code>CRON_SECRET</code> para o agendamento diário funcionar.</li> : null}
          </ul>
          Você já pode criar rotinas e ver a prévia.
        </div>
      ) : null}
      {config ? (
        <p className="mt-3 text-xs text-slate-600">
          Remetente: {config.from || "não configurado"} · destinatários aceitos apenas de: {config.domains.join(", ")}
        </p>
      ) : null}
      {message ? (
        <p className={`mt-3 rounded-xl border p-3 text-sm ${message.tone === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-rose-300 bg-rose-50 text-rose-800"}`} role={message.tone === "ok" ? "status" : "alert"}>
          {message.text}
        </p>
      ) : null}

      {draft ? (
        <form
          className="mt-4 grid gap-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save(draft);
          }}
        >
          <div className="grid gap-3 md:grid-cols-3">
            <label className="grid gap-1 text-sm font-semibold">
              Nome
              <input className="rounded-lg border border-slate-300 px-3 py-2 font-normal" maxLength={80} onChange={(event) => setDraft({ ...draft, name: event.target.value })} required value={draft.name} />
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              Tipo de pendência
              <select className="rounded-lg border border-slate-300 px-3 py-2 font-normal" onChange={(event) => setDraft({ ...draft, kind: event.target.value as RoutineKind })} value={draft.kind}>
                {Object.entries(kindLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            {minimumLabel(draft.kind) ? (
              <label className="grid gap-1 text-sm font-semibold">
                {minimumLabel(draft.kind)}
                <input className="rounded-lg border border-slate-300 px-3 py-2 font-normal" max={365} min={0} onChange={(event) => setDraft({ ...draft, minimumDays: Number(event.target.value) })} type="number" value={draft.minimumDays} />
              </label>
            ) : null}
          </div>
          <fieldset>
            <legend className="text-sm font-semibold">Dias da semana</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {weekdayLabels.map((label, day) => (
                <label className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm" key={label}>
                  <input checked={draft.weekdays.includes(day)} onChange={() => toggleDay(day)} type="checkbox" />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="text-sm font-semibold">Unidades</legend>
            <p className="text-xs text-slate-600">Sem seleção, a rotina vale para todas as unidades com destinatário cadastrado.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {units.map((unit) => (
                <label className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm" key={unit}>
                  <input checked={draft.nuclei.includes(unit)} onChange={() => toggleUnit(unit)} type="checkbox" />
                  {unit}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input checked={draft.active} onChange={(event) => setDraft({ ...draft, active: event.target.checked })} type="checkbox" />
            Rotina ativa (envia automaticamente nos dias escolhidos)
          </label>
          <div className="flex flex-wrap gap-2">
            <button className="rounded-xl bg-emerald-800 px-4 py-2 text-sm font-bold text-white disabled:opacity-60" disabled={busy === "save"} type="submit">
              {busy === "save" ? "Salvando…" : "Salvar rotina"}
            </button>
            <button className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold" onClick={() => void showPreview(draft)} type="button">
              Ver prévia
            </button>
            <button className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold" onClick={() => setDraft(null)} type="button">
              Cancelar
            </button>
          </div>
        </form>
      ) : null}

      <div className="mt-4 grid gap-3">
        {routines.length ? routines.map((routine) => (
          <article className="rounded-xl border border-slate-200 p-4" key={routine.id}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-semibold">
                  {routine.name}{" "}
                  <span className={`ml-1 rounded-full px-2 py-0.5 text-xs font-bold ${routine.active ? "bg-emerald-100 text-emerald-900" : "bg-slate-100 text-slate-700"}`}>
                    {routine.active ? "Ativa" : "Pausada"}
                  </span>
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  {kindLabels[routine.kind]}
                  {routine.kind === "pedidos" ? ` · atraso de ${routine.minimumDays} dia(s) ou mais` : routine.kind === "tarefas" ? ` · vencendo em até ${routine.minimumDays} dia(s)` : ""}
                  {" · "}{describeDays(routine.weekdays)}{" · "}{routine.nuclei.length ? routine.nuclei.join(", ") : "todas as unidades"}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold" onClick={() => void showPreview(routine)} type="button">
                  {busy === `preview-${routine.id}` ? "Calculando…" : "Prévia"}
                </button>
                <button className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold" onClick={() => setDraft({ ...routine })} type="button">Editar</button>
                <button className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold" onClick={() => void save({ ...routine, active: !routine.active })} type="button">
                  {routine.active ? "Pausar" : "Ativar"}
                </button>
                {confirmRun === routine.id ? (
                  <>
                    <button className="rounded-lg bg-rose-700 px-3 py-1.5 text-sm font-bold text-white" disabled={Boolean(busy)} onClick={() => void runNow(routine)} type="button">
                      {busy === `run-${routine.id}` ? "Enviando…" : "Confirmar envio às unidades"}
                    </button>
                    <button className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold" onClick={() => setConfirmRun("")} type="button">Cancelar</button>
                  </>
                ) : (
                  <button className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold disabled:opacity-60" disabled={!config?.ready} onClick={() => setConfirmRun(routine.id || "")} title={config?.ready ? "Envia agora para as unidades; não repete o que já foi enviado hoje" : "Envio não configurado"} type="button">
                    Enviar agora
                  </button>
                )}
                <button className="rounded-lg border border-rose-300 px-3 py-1.5 text-sm font-semibold text-rose-800" onClick={() => void act(`delete-${routine.id}`, async () => { await api<{ ok: boolean }>({ action: "delete", id: routine.id }); return "Rotina excluída."; })} type="button">
                  Excluir
                </button>
              </div>
            </div>
          </article>
        )) : <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-600">Nenhuma rotina cadastrada.</p>}
      </div>

      {preview ? (
        <section className="mt-5 rounded-xl border border-slate-200 p-4" aria-label="Prévia da rotina">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold">Prévia · {preview.routine.name || kindLabels[preview.routine.kind]}</h3>
              <p className="text-sm text-slate-600">
                {preview.data.messages.length} e-mail(s) seriam enviados hoje. Nada foi enviado.
              </p>
            </div>
            <button className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold" onClick={() => setPreview(null)} type="button">Fechar prévia</button>
          </div>
          {preview.data.missingRecipients.length ? (
            <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950">
              Sem destinatário cadastrado (não recebem): {preview.data.missingRecipients.map((item) => `${item.unit} (${item.count})`).join(", ")}.
            </p>
          ) : null}
          {preview.data.emptyUnits.length ? (
            <p className="mt-2 text-xs text-slate-600">Sem pendências hoje: {preview.data.emptyUnits.join(", ")}.</p>
          ) : null}
          {preview.data.messages.length ? (
            <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
              <ul className="grid content-start gap-2">
                {preview.data.messages.map((item, index) => (
                  <li key={`${item.unit}-${index}`}>
                    <button
                      aria-pressed={preview.selected === index}
                      className={`w-full rounded-lg border p-2 text-left text-sm ${preview.selected === index ? "border-emerald-700 bg-emerald-50" : "border-slate-200"}`}
                      onClick={() => setPreview({ ...preview, selected: index })}
                      type="button"
                    >
                      <strong>{item.unit}</strong> · {item.count} item(ns)
                      <span className="block truncate text-xs text-slate-600">Para: {item.to.join(", ")}</span>
                      {item.blocked.length ? <span className="block text-xs text-rose-800">Fora dos domínios permitidos: {item.blocked.join(", ")}</span> : null}
                    </button>
                  </li>
                ))}
              </ul>
              {selectedMessage ? (
                <div className="min-w-0">
                  <p className="text-sm"><strong>Assunto:</strong> {selectedMessage.subject}</p>
                  <p className="text-xs text-slate-600">Cópia: {selectedMessage.cc.join(", ") || "—"}</p>
                  <iframe className="mt-2 h-[420px] w-full rounded-lg border border-slate-200 bg-white" sandbox="" srcDoc={selectedMessage.html} title={`Prévia do e-mail para ${selectedMessage.unit}`} />
                  {preview.routine.id ? (
                    <div className="mt-3 flex flex-wrap items-end gap-2">
                      <label className="grid gap-1 text-sm font-semibold">
                        Enviar teste para
                        <input className="rounded-lg border border-slate-300 px-3 py-2 font-normal" onChange={(event) => setTestRecipient(event.target.value)} placeholder={`voce@${config?.domains[0] || "empresa.com.br"}`} type="email" value={testRecipient} />
                      </label>
                      <button className="rounded-lg border border-emerald-700 px-3 py-2 text-sm font-bold text-emerald-800 disabled:opacity-60" disabled={!config?.ready || !testRecipient || Boolean(busy)} onClick={() => void sendTest(preview.routine)} type="button">
                        {busy === `test-${preview.routine.id}` ? "Enviando…" : "Enviar teste"}
                      </button>
                      <span className="text-xs text-slate-600">O teste usa o primeiro e-mail da lista e vai só para esse endereço.</span>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="mt-5" aria-label="Histórico de envios">
        <h3 className="text-sm font-semibold">Histórico de envios</h3>
        <div className="mt-2 overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr>{["Quando", "Rotina", "Unidade", "Modo", "Situação", "Itens", "Destinatários", "Detalhe"].map((head) => <th className="px-3 py-2 font-semibold" key={head}>{head}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {runs.length ? runs.map((run) => (
                <tr key={run.id}>
                  <td className="px-3 py-2 whitespace-nowrap">{dateTime.format(new Date(run.createdAt))}</td>
                  <td className="px-3 py-2">{run.routineName}</td>
                  <td className="px-3 py-2">{run.unit}</td>
                  <td className="px-3 py-2">{run.mode}</td>
                  <td className={`px-3 py-2 font-semibold ${run.status === "enviado" ? "text-emerald-800" : run.status === "falhou" || run.status === "bloqueado" ? "text-rose-800" : "text-amber-900"}`}>{run.status}</td>
                  <td className="px-3 py-2 tabular-nums">{run.itemCount}</td>
                  <td className="px-3 py-2">{run.recipients || "—"}</td>
                  <td className="px-3 py-2 text-xs text-slate-600">{run.detail || "—"}</td>
                </tr>
              )) : (
                <tr><td className="px-3 py-3 text-slate-600" colSpan={8}>Nenhum envio registrado.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </section>
  );
}
