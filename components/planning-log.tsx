"use client";

import { useEffect, useState } from "react";

// Log de alterações do planejamento (manejos e base de talhões): o que mudou, quem e quando.
type Source = "manejo" | "talhoes" | "planejamento";
type Entry = { source: Source; id: string; at: string; by: string; login?: string; target: string; revision: number; kind: string; changes: string[] };

const dayFormat = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" });
const timeFormat = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
// Dia local (não o dia em UTC) para agrupar as alterações.
const dayKey = (at: string) => {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? at.slice(0, 10) : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const sourceLabels: Record<Source, string> = { manejo: "Planejamento de manejo", talhoes: "Talhões e variedades", planejamento: "Solo, adubação e aéreos" };
const kindTone: Record<string, string> = { criado: "bg-emerald-100 text-emerald-900", alterado: "bg-sky-100 text-sky-900", excluído: "bg-rose-100 text-rose-900", restaurado: "bg-amber-100 text-amber-900" };

async function load(kind: Source) {
  const response = await fetch(`/api/imports?kind=${kind}&log=1`, { credentials: "include" });
  if (!response.ok) return [] as Entry[];
  return ((await response.json()) as { entries?: Entry[] }).entries || [];
}

export function PlanningLog({ initialSource = "", onClose }: { initialSource?: "" | Source; onClose: () => void }) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState("");
  const [source, setSource] = useState<string>(initialSource);
  const [person, setPerson] = useState("");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());

  useEffect(() => {
    let alive = true;
    Promise.all([load("manejo"), load("talhoes"), load("planejamento")])
      .then(([manejo, talhoes, planejamento]) => alive && setEntries([...manejo, ...talhoes, ...planejamento].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())))
      .catch(() => alive && setError("Não foi possível carregar o histórico."));
    return () => {
      alive = false;
    };
  }, []);

  const term = search.trim().toLocaleLowerCase("pt-BR");
  const people = [...new Set((entries || []).map((entry) => entry.by))].sort();
  // Sem login: alteração feita por rotina (carga inicial, ajustes automáticos).
  const who = (entry: Entry) => (entry.login ? `usuário ${entry.login}` : "ajuste automático");
  const shown = (entries || []).filter((entry) =>
    (!source || entry.source === source) && (!person || entry.by === person) &&
    (!term || [entry.target, entry.by, entry.login || "", ...entry.changes].join(" ").toLocaleLowerCase("pt-BR").includes(term)));
  const days = [...new Set(shown.map((entry) => dayKey(entry.at)))];

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-label="Histórico de alterações do planejamento">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">Histórico de alterações do planejamento</h3>
          <p className="text-xs text-slate-500">O que mudou, quem alterou e quando — manejos, base de talhões, preparo de solo, corretivos, adubação e produtos aéreos. Cada linha compara a versão salva com a anterior.</p>
        </div>
        <button className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold" onClick={onClose} type="button">Fechar histórico</button>
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-xs font-semibold">Origem
          <select className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm font-normal" onChange={(event) => setSource(event.target.value)} value={source}>
            <option value="">Todas</option>
            <option value="manejo">{sourceLabels.manejo}</option>
            <option value="talhoes">{sourceLabels.talhoes}</option>
            <option value="planejamento">{sourceLabels.planejamento}</option>
          </select>
        </label>
        <label className="grid gap-1 text-xs font-semibold">Quem alterou
          <select className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm font-normal" onChange={(event) => setPerson(event.target.value)} value={person}>
            <option value="">Todos</option>
            {people.map((item) => {
              const login = (entries || []).find((entry) => entry.by === item && entry.login)?.login;
              return <option key={item} value={item}>{login ? `${item} (${login})` : item}</option>;
            })}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-semibold">Buscar
          <input className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm font-normal" onChange={(event) => setSearch(event.target.value)} placeholder="Manejo, produto, talhão…" value={search} />
        </label>
        <span className="ml-auto pb-1.5 text-xs text-slate-500">{shown.length} registro(s)</span>
      </div>
      {error ? <p className="mt-3 text-sm text-rose-800" role="alert">{error}</p> : null}
      {entries === null && !error ? <p className="mt-3 text-sm text-slate-500">Carregando…</p> : null}
      {entries && !shown.length ? <p className="mt-3 text-sm text-slate-500">Nenhuma alteração encontrada.</p> : null}
      <div className="mt-3 grid max-h-[620px] gap-4 overflow-y-auto pr-1">
        {days.map((day) => (
          <div key={day}>
            <p className="sticky top-0 bg-white py-1 text-xs font-bold uppercase tracking-wide text-slate-500">{dayFormat.format(new Date(`${day}T12:00:00`))}</p>
            <ol className="grid gap-2">
              {shown.filter((entry) => dayKey(entry.at) === day).map((entry) => {
                const expanded = open.has(entry.id);
                const visible = expanded ? entry.changes : entry.changes.slice(0, 6);
                return (
                  <li className="rounded-xl border border-slate-200 p-3 text-sm" key={entry.id}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-slate-500">{timeFormat.format(new Date(entry.at))}</span>
                      <strong>{entry.by || "—"}</strong>
                      <span className={`rounded px-1.5 py-0.5 text-[11px] ${entry.login ? "bg-slate-100 font-mono text-slate-700" : "italic text-slate-400"}`}>{who(entry)}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${kindTone[entry.kind] || "bg-slate-100 text-slate-700"}`}>{entry.kind}</span>
                      <span className="text-slate-700">{entry.target}</span>
                      <span className="text-xs text-slate-400">versão {entry.revision} · {sourceLabels[entry.source]}</span>
                    </div>
                    <ul className="mt-1.5 list-disc pl-5 text-xs text-slate-700">
                      {visible.map((change, index) => <li key={index}>{change}</li>)}
                    </ul>
                    {entry.changes.length > 6 ? (
                      <button className="mt-1 text-xs font-semibold text-emerald-800" onClick={() => { const next = new Set(open); if (expanded) next.delete(entry.id); else next.add(entry.id); setOpen(next); }} type="button">
                        {expanded ? "Mostrar menos" : `Ver todas as ${entry.changes.length} alterações`}
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </div>
        ))}
      </div>
    </section>
  );
}
