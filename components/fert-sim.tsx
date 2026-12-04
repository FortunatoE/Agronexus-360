"use client";

import { useMemo, useState } from "react";
import { ExportBar } from "@/components/export-bar";
import { fertSimSeed } from "@/lib/fert-sim-seed";
import {
  compareComposts,
  comparePrograms,
  compostPrefix,
  cycleLabel,
  cycleResult,
  cycles,
  mainNutrients,
  productTon,
  scopeLabel,
  simNutrients,
  type Compost,
  type CompostResult,
  type Cycle,
  type FertSim,
  type Guarantee,
  type Program,
  type ProgramComparison,
  type Scope,
  type SimNutrient,
} from "@/lib/fert-sim";
import type { SummarySheet } from "@/lib/plot-summary";

// Simulação de custo da adubação: responde "qual manejo de adubo fica mais barato sem faltar
// nutriente?" (sistema, só safra ou só safrinha) e "qual formulação de composto compensa mais?".
type View = "manejos" | "composto" | "precos";
const views: [View, string][] = [["manejos", "Manejos (qual fica mais barato)"], ["composto", "Composto (qual compensa mais)"], ["precos", "Preços e garantias"]];
const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 2 });
const moneyRound = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const dec = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const dec1 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const th = "px-2 py-2 text-left font-semibold";
const thr = "px-2 py-2 text-right font-semibold";
const td = "px-2 py-1";
const tdr = "px-2 py-1 text-right tabular-nums";
const box = "rounded-2xl border border-slate-200 bg-white p-4 shadow-sm";
const inputCls = "w-full min-w-0 rounded-md border border-slate-300 px-1.5 py-1 text-sm";
const pct = (value: number | null) => (value === null ? "—" : `${value > 0 ? "+" : ""}${dec1.format(value)}%`);
const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const parseNum = (text: string) => {
  const raw = text.trim();
  const value = raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : raw;
  const n = Number(value);
  return raw === "" ? 0 : Number.isFinite(n) && n >= 0 ? n : null;
};

// Campo numérico que grava ao sair do campo (aceita vírgula).
function Num({ label, value, onChange, percent = false }: { label: string; value: number; onChange: (value: number) => void; percent?: boolean }) {
  const shown = percent ? Math.round(value * 1e6) / 1e4 : value;
  const text = shown ? String(shown).replace(".", ",") : "";
  return (
    <input
      aria-label={label}
      className={`${inputCls} min-w-[64px] text-right tabular-nums`}
      defaultValue={text}
      inputMode="decimal"
      key={`${label}-${shown}`}
      onBlur={(event) => {
        const n = parseNum(event.target.value);
        if (n === null) { event.target.value = text; return; }
        const next = percent ? n / 100 : n;
        if (next !== value) onChange(next);
      }}
    />
  );
}

function NutrientCell({ value, deficit, surplus }: { value: number; deficit?: number; surplus?: number }) {
  return (
    <td className={`${tdr} ${deficit ? "bg-rose-50" : ""}`}>
      {dec.format(value)}
      {deficit ? <span className="block text-[11px] font-semibold text-rose-700">falta {dec.format(deficit)}</span> : surplus ? <span className="block text-[11px] text-emerald-700">+{dec.format(surplus)}</span> : null}
    </td>
  );
}

export function FertSimView({ simulation, editing, onChange, season }: { simulation?: FertSim; editing: boolean; onChange: (sim: FertSim) => void; season: string }) {
  const sim = simulation ?? fertSimSeed;
  const [view, setView] = useState<View>("manejos");
  const [scope, setScope] = useState<Scope>("sistema");
  const [reference, setReference] = useState("");
  const effective = useMemo(() => (reference && !editing && sim.programs.some((p) => p.id === reference) ? { ...sim, reference } : sim), [sim, reference, editing]);
  const update = (patch: Partial<FertSim>) => onChange({ ...sim, ...patch });
  return (
    <section className="space-y-4">
      <div className={box}>
        <p className="text-sm text-slate-600">
          Compara manejos completos de adubação e formulações de composto pelo custo por hectare <strong>e</strong> pelos pontos de nutriente (kg/ha).
          Quando um manejo entrega menos nutriente que a referência, o déficit é coberto com a fonte mineral (ex.: ureia para N) e esse custo entra no <strong>custo ajustado</strong> — assim nenhum manejo parece mais barato só por faltar nutriente.
        </p>
        {!simulation ? <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-950">Valores iniciais da planilha “Simulação ajuste produção – composto orgânico”. {editing ? "Ao salvar, passam a valer os valores editados." : "Clique em Editar para ajustar preços, compostos e manejos."}</p> : null}
        <div aria-label="Simulação" className="mt-3 flex w-fit flex-wrap gap-1 rounded-xl bg-slate-100 p-1" role="tablist">
          {views.map(([key, label]) => (
            <button aria-selected={view === key} className={`min-h-9 rounded-lg px-3 text-sm font-semibold ${view === key ? "bg-white text-emerald-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`} key={key} onClick={() => setView(key)} role="tab" type="button">{label}</button>
          ))}
        </div>
      </div>
      {view === "manejos" ? <ProgramsView editing={editing} scope={scope} season={season} setReference={(id) => (editing ? update({ reference: id }) : setReference(id))} setScope={setScope} sim={effective} update={update} /> : null}
      {view === "composto" ? <CompostView editing={editing} season={season} sim={sim} update={update} /> : null}
      {view === "precos" ? <PricesView editing={editing} sim={sim} update={update} /> : null}
    </section>
  );
}

// ---------- Manejos ----------

function productOptions(sim: FertSim) {
  return [...sim.products.map((p) => p.name), ...sim.composts.map((c) => `${compostPrefix}${c.name}`)];
}

function comparisonSheet(rows: ProgramComparison[], scope: Scope): SummarySheet {
  return {
    title: `Manejos · ${scopeLabel[scope]}`,
    note: "Custo ajustado = custo + custo para cobrir o déficit de nutriente frente à referência.",
    columns: ["#", "Manejo", "Custo (R$/ha)", "N (kg/ha)", "P (kg/ha)", "K (kg/ha)", "Falta", "Cobrir falta (R$/ha)", "Custo ajustado (R$/ha)", "vs referência"],
    kinds: ["int", "text", "num", "num", "num", "num", "text", "num", "num", "text"],
    rows: rows.map((row) => [row.rank, `${row.program.name}${row.isReference ? " (referência)" : ""}`, row.costHa, row.nutrients.N, row.nutrients.P, row.nutrients.K, Object.entries(row.deficit).map(([k, v]) => `${k} ${dec.format(v)}`).join(", ") || "—", row.deficitCost, row.adjustedCost, row.isReference ? "referência" : pct(row.vsReferencePct)]),
  };
}

function programSheet(sim: FertSim, program: Program, scope: Scope): SummarySheet {
  const rows: (string | number)[][] = [];
  for (const cycle of scope === "sistema" ? cycles : [scope]) {
    const result = cycleResult(sim, program, cycle);
    for (const line of result.lines) rows.push([cycleLabel[cycle], line.line.product, line.line.dose, line.tonBRL, line.costHa, line.nutrients.N, line.nutrients.P, line.nutrients.K]);
    if (result.extra) rows.push([cycleLabel[cycle], "Custo extra (operação)", 0, 0, result.extra, 0, 0, 0]);
  }
  return { title: program.name, columns: ["Ciclo", "Produto", "Dose (kg/ha)", "R$/t", "R$/ha", "N (kg/ha)", "P (kg/ha)", "K (kg/ha)"], kinds: ["text", "text", "num", "num", "num", "num", "num", "num"], rows };
}

function ProgramsView({ editing, scope, season, setReference, setScope, sim, update }: { editing: boolean; scope: Scope; season: string; setReference: (id: string) => void; setScope: (scope: Scope) => void; sim: FertSim; update: (patch: Partial<FertSim>) => void }) {
  const rows = useMemo(() => comparePrograms(sim, scope), [sim, scope]);
  const [open, setOpen] = useState<string[]>([]);
  const ref = rows.find((row) => row.isReference);
  const best = rows[0];
  const bestClean = rows.find((row) => !Object.keys(row.deficit).length);
  const shown = simNutrients.filter((key) => rows.some((row) => row.nutrients[key]));
  const setProgram = (program: Program) => update({ programs: sim.programs.map((p) => (p.id === program.id ? program : p)) });
  const sheets = useMemo(() => [comparisonSheet(rows, scope), ...rows.map((row) => programSheet(sim, row.program, scope))], [rows, scope, sim]);
  return (
    <div className="space-y-4">
      <div className={`${box} flex flex-wrap items-end gap-3`}>
        <div aria-label="O que somar" className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1" role="radiogroup">
          {(Object.keys(scopeLabel) as Scope[]).map((key) => (
            <button aria-checked={scope === key} className={`min-h-9 rounded-lg px-3 text-sm font-semibold ${scope === key ? "bg-white text-emerald-900 shadow-sm" : "text-slate-600"}`} key={key} onClick={() => setScope(key)} role="radio" type="button">{scopeLabel[key]}</button>
          ))}
        </div>
        <label className="grid gap-1 text-xs font-semibold text-slate-600">
          Referência de nutrientes
          <select className="min-h-9 rounded-lg border border-slate-300 px-2 text-sm font-normal" onChange={(event) => setReference(event.target.value)} value={sim.reference}>
            {sim.programs.map((program) => <option key={program.id} value={program.id}>{program.name}</option>)}
          </select>
        </label>
        <div className="ml-auto"><ExportBar label="Baixar" sheets={sheets} title={`Simulação de adubação · ${season} · ${scopeLabel[scope]}`} /></div>
      </div>

      {best ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-emerald-800">Mais barato · {scopeLabel[scope].toLowerCase()}</p>
          <p className="mt-1 text-lg font-bold text-emerald-950">{best.program.name} <span className="font-semibold">· {money.format(best.adjustedCost)}/ha</span></p>
          <p className="mt-0.5 text-sm text-emerald-900">
            {best.isReference ? "É o próprio manejo de referência." : ref && best.vsReference !== null ? `${best.vsReference <= 0 ? `${moneyRound.format(-best.vsReference)}/ha mais barato` : `${moneyRound.format(best.vsReference)}/ha mais caro`} que a referência (${ref.program.name}, ${money.format(ref.costHa)}/ha).` : ""}
            {Object.keys(best.deficit).length ? ` Inclui ${money.format(best.deficitCost)}/ha para cobrir falta de ${Object.entries(best.deficit).map(([k, v]) => `${dec.format(v)} kg de ${k}`).join(", ")}.` : " Sem falta de nutriente frente à referência."}
          </p>
          {bestClean && bestClean !== best ? <p className="mt-1 text-sm text-emerald-900">Mais barato <strong>sem precisar cobrir falta</strong>: {bestClean.program.name}, {money.format(bestClean.costHa)}/ha.</p> : null}
          {best.uncovered.length ? <p className="mt-1 text-sm font-semibold text-amber-800">Atenção: falta de {best.uncovered.join(", ")} sem fonte mineral configurada — o custo ajustado não cobre esse nutriente.</p> : null}
        </div>
      ) : <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Nenhum manejo cadastrado.</p>}

      {rows.length ? (
        <div className="overflow-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[960px] text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr>
                <th className={th}>#</th>
                <th className={th}>Manejo</th>
                <th className={thr}>Custo<span className="block font-normal normal-case">R$/ha</span></th>
                {shown.map((key) => <th className={thr} key={key}>{key}<span className="block font-normal normal-case">kg/ha</span></th>)}
                <th className={thr}>Cobrir falta<span className="block font-normal normal-case">R$/ha</span></th>
                <th className={thr}>Custo ajustado<span className="block font-normal normal-case">R$/ha</span></th>
                <th className={thr}>vs referência</th>
                <th className={thr}>R$ por kg<span className="block font-normal normal-case">de N+P+K</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => (
                <tr className={row.rank === 1 ? "bg-emerald-50/50" : undefined} key={row.program.id}>
                  <td className={`${td} font-bold tabular-nums`}>{row.rank}</td>
                  <td className={td}>
                    <span className="font-semibold">{row.program.name}</span>
                    {row.isReference ? <span className="ml-1 rounded bg-slate-200 px-1 text-[10px] font-bold uppercase text-slate-700">referência</span> : null}
                    {row.missing.length ? <span className="block text-[11px] font-semibold text-amber-700">Sem preço: {row.missing.join(", ")}</span> : null}
                  </td>
                  <td className={tdr}>{money.format(row.costHa)}</td>
                  {shown.map((key) => <NutrientCell deficit={row.deficit[key]} key={key} surplus={row.surplus[key]} value={row.nutrients[key]} />)}
                  <td className={tdr}>{row.deficitCost ? money.format(row.deficitCost) : "—"}{row.uncovered.length ? <span className="block text-[11px] text-amber-700">sem fonte: {row.uncovered.join(", ")}</span> : null}</td>
                  <td className={`${tdr} font-bold`}>{money.format(row.adjustedCost)}</td>
                  <td className={tdr}>{row.isReference || row.vsReference === null ? "—" : <><span className={row.vsReference <= 0 ? "font-semibold text-emerald-800" : "text-slate-700"}>{pct(row.vsReferencePct)}</span><span className="block text-[11px] text-slate-500">{row.vsReference > 0 ? "+" : ""}{moneyRound.format(row.vsReference)}/ha</span></>}</td>
                  <td className={tdr}>{row.costPerPoint === null ? "—" : money.format(row.costPerPoint)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <p className="text-xs text-slate-500">Ordem pelo custo ajustado. “Falta” = kg/ha abaixo da referência no que está sendo somado; “+” = acima. R$ por kg de N+P+K mostra a eficiência: quanto se paga por ponto de nutriente.</p>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold">Manejos detalhados</h3>
          {editing ? <button className="min-h-9 rounded-lg border border-slate-300 px-3 text-sm font-semibold" onClick={() => { const id = uid("m"); update({ programs: [...sim.programs, { id, name: `Novo manejo ${sim.programs.length + 1}`, note: "", lines: { safra: [], safrinha: [] }, extra: { safra: 0, safrinha: 0 } }] }); setOpen([...open, id]); }} type="button">+ Manejo</button> : null}
        </div>
        {sim.programs.map((program) => (
          <ProgramCard
            editing={editing}
            key={program.id}
            onChange={setProgram}
            onRemove={() => { if (window.confirm(`Excluir o manejo ${program.name}?`)) update({ programs: sim.programs.filter((p) => p.id !== program.id), reference: sim.reference === program.id ? sim.programs.find((p) => p.id !== program.id)?.id || "" : sim.reference }); }}
            onToggle={() => setOpen(open.includes(program.id) ? open.filter((id) => id !== program.id) : [...open, program.id])}
            open={open.includes(program.id) || editing}
            program={program}
            sim={sim}
          />
        ))}
      </div>
    </div>
  );
}

function ProgramCard({ editing, onChange, onRemove, onToggle, open, program, sim }: { editing: boolean; onChange: (program: Program) => void; onRemove: () => void; onToggle: () => void; open: boolean; program: Program; sim: FertSim }) {
  const options = productOptions(sim);
  const setLines = (cycle: Cycle, lines: Program["lines"][Cycle]) => onChange({ ...program, lines: { ...program.lines, [cycle]: lines } });
  return (
    <section className={box}>
      <div className="flex flex-wrap items-center gap-2">
        {editing ? <input aria-label="Nome do manejo" className={`${inputCls} max-w-md font-semibold`} onChange={(event) => onChange({ ...program, name: event.target.value })} value={program.name} /> : <button aria-expanded={open} className="min-h-9 text-left text-sm font-bold text-slate-900" onClick={onToggle} type="button">{open ? "▾" : "▸"} {program.name}</button>}
        {!editing ? <span className="text-xs text-slate-500">{cycles.map((cycle) => `${cycleLabel[cycle]} ${money.format(cycleResult(sim, program, cycle).costHa)}/ha`).join(" · ")}</span> : null}
        {editing ? <button className="ml-auto min-h-9 rounded-lg border border-rose-200 px-2 text-xs font-semibold text-rose-700" onClick={onRemove} type="button">Excluir manejo</button> : null}
      </div>
      {editing ? <input aria-label="Observação do manejo" className={`${inputCls} mt-2`} onChange={(event) => onChange({ ...program, note: event.target.value })} placeholder="Observação" value={program.note} /> : program.note && open ? <p className="mt-1 text-xs text-slate-500">{program.note}</p> : null}
      {open ? (
        <div className="mt-3 grid gap-4 xl:grid-cols-2">
          {cycles.map((cycle) => {
            const result = cycleResult(sim, program, cycle);
            return (
              <div className="overflow-auto" key={cycle}>
                <p className="mb-1 text-xs font-bold uppercase text-slate-500">{cycleLabel[cycle]} · {money.format(result.costHa)}/ha</p>
                <table className="w-full min-w-[520px] text-sm">
                  <thead className="text-xs uppercase text-slate-500"><tr><th className={th}>Produto</th><th className={thr}>Dose kg/ha</th><th className={thr}>R$/t</th><th className={thr}>R$/ha</th>{mainNutrients.map((k) => <th className={thr} key={k}>{k} kg/ha</th>)}{editing ? <th /> : null}</tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {result.lines.map((line, index) => (
                      <tr key={line.line.id}>
                        <td className={td}>
                          {editing ? (
                            <select aria-label="Produto" className={inputCls} onChange={(event) => setLines(cycle, program.lines[cycle].map((l, i) => (i === index ? { ...l, product: event.target.value } : l)))} value={line.line.product}>
                              {options.includes(line.line.product) ? null : <option value={line.line.product}>{line.line.product} (sem preço)</option>}
                              {options.map((name) => <option key={name}>{name}</option>)}
                            </select>
                          ) : <>{line.line.product}{!line.found ? <span className="block text-[11px] font-semibold text-amber-700">sem preço na tabela</span> : null}</>}
                        </td>
                        <td className={tdr}>{editing ? <Num label={`Dose ${line.line.product}`} onChange={(dose) => setLines(cycle, program.lines[cycle].map((l, i) => (i === index ? { ...l, dose } : l)))} value={line.line.dose} /> : dec.format(line.line.dose)}</td>
                        <td className={tdr}>{line.tonBRL ? money.format(line.tonBRL) : "—"}</td>
                        <td className={tdr}>{money.format(line.costHa)}</td>
                        {mainNutrients.map((k) => <td className={tdr} key={k}>{line.nutrients[k] ? dec.format(line.nutrients[k]) : "—"}</td>)}
                        {editing ? <td className={td}><button aria-label={`Tirar ${line.line.product}`} className="min-h-8 rounded border border-slate-300 px-2 text-xs" onClick={() => setLines(cycle, program.lines[cycle].filter((_, i) => i !== index))} type="button">×</button></td> : null}
                      </tr>
                    ))}
                    {!result.lines.length && !editing ? <tr><td className={`${td} text-slate-400`} colSpan={7}>Sem adubação neste ciclo.</td></tr> : null}
                    {result.extra || editing ? (
                      <tr>
                        <td className={`${td} text-slate-600`}>Custo extra (operação)</td>
                        <td /><td />
                        <td className={tdr}>{editing ? <Num label={`Custo extra ${cycleLabel[cycle]}`} onChange={(value) => onChange({ ...program, extra: { ...program.extra, [cycle]: value } })} value={program.extra[cycle]} /> : money.format(result.extra)}</td>
                        <td colSpan={editing ? 4 : 3} />
                      </tr>
                    ) : null}
                  </tbody>
                  <tfoot className="border-t-2 border-slate-200 font-semibold">
                    <tr><td className={td}>Total</td><td /><td /><td className={tdr}>{money.format(result.costHa)}</td>{mainNutrients.map((k) => <td className={tdr} key={k}>{dec.format(result.nutrients[k])}</td>)}{editing ? <td /> : null}</tr>
                  </tfoot>
                </table>
                {editing ? <button className="mt-1 min-h-8 rounded-lg border border-slate-300 px-2 text-xs font-semibold" onClick={() => setLines(cycle, [...program.lines[cycle], { id: uid(cycle), product: options[0] || "", dose: 0 }])} type="button">+ Produto na {cycleLabel[cycle].toLowerCase()}</button> : null}
              </div>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}

// ---------- Composto ----------

function compostSheet(rows: CompostResult[]): SummarySheet {
  return {
    title: "Formulações de composto",
    note: "Valor mineral = custo de comprar o mesmo N, P e K em adubo mineral (fontes da aba Preços).",
    columns: ["#", "Formulação", "Custo (R$/t)", "Dose (kg/ha)", "Custo (R$/ha)", "N (kg/ha)", "P (kg/ha)", "K (kg/ha)", "Valor mineral (R$/ha)", "Economia (R$/ha)", "Economia (%)", "R$ por kg NPK"],
    kinds: ["int", "text", "num", "num", "num", "num", "num", "num", "num", "num", "pct", "num"],
    rows: rows.map((row) => [row.rank, row.compost.name, row.costTon, row.compost.dose, row.costHa, row.perHa.N, row.perHa.P, row.perHa.K, row.mineralHa ?? "—", row.savingHa ?? "—", row.savingPct ?? 0, row.costPerPoint ?? "—"]),
  };
}

function CompostView({ editing, season, sim, update }: { editing: boolean; season: string; sim: FertSim; update: (patch: Partial<FertSim>) => void }) {
  const rows = useMemo(() => compareComposts(sim), [sim]);
  const best = rows[0];
  const cheapestHa = [...rows].sort((a, b) => a.costHa - b.costHa)[0];
  const setCompost = (compost: Compost) => update({ composts: sim.composts.map((c) => (c.id === compost.id ? compost : c)) });
  const sheets = useMemo(() => [compostSheet(rows)], [rows]);
  return (
    <div className="space-y-4">
      {best ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-emerald-800">Compensa mais</p>
          <p className="mt-1 text-lg font-bold text-emerald-950">{best.compost.name} <span className="font-semibold">· {money.format(best.costTon)}/t</span></p>
          <p className="mt-0.5 text-sm text-emerald-900">
            Na dose de {dec.format(best.compost.dose / 1000)} t/ha custa {money.format(best.costHa)}/ha e entrega {dec.format(best.perHa.N)} kg de N, {dec.format(best.perHa.P)} de P e {dec.format(best.perHa.K)} de K por ha
            {best.savingPct !== null && best.mineralHa !== null ? ` — ${dec1.format(best.savingPct)}% abaixo do mesmo nutriente em adubo mineral (${money.format(best.mineralHa)}/ha).` : "."}
          </p>
          {cheapestHa && cheapestHa !== best ? <p className="mt-1 text-sm text-emerald-900">Menor custo por hectare: {cheapestHa.compost.name}, {money.format(cheapestHa.costHa)}/ha.</p> : null}
        </div>
      ) : <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Nenhuma formulação cadastrada.</p>}
      {rows.length ? (
        <>
          <div className="flex justify-end"><ExportBar label="Baixar" sheets={sheets} title={`Composto orgânico · ${season}`} /></div>
          <div className="overflow-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full min-w-[1000px] text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-600">
                <tr>
                  <th className={th}>#</th><th className={th}>Formulação</th>
                  <th className={thr}>Custo<span className="block font-normal normal-case">R$/t</span></th>
                  <th className={thr}>Custo<span className="block font-normal normal-case">R$/ha</span></th>
                  {mainNutrients.map((k) => <th className={thr} key={k}>{k}<span className="block font-normal normal-case">kg/ha</span></th>)}
                  <th className={thr}>Valor mineral<span className="block font-normal normal-case">R$/ha</span></th>
                  <th className={thr}>Economia</th>
                  <th className={thr}>R$ por kg<span className="block font-normal normal-case">de N+P+K</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr className={row.rank === 1 ? "bg-emerald-50/50" : undefined} key={row.compost.id}>
                    <td className={`${td} font-bold`}>{row.rank}</td>
                    <td className={td}>
                      <span className="font-semibold">{row.compost.name}</span>
                      <span className="block text-[11px] text-slate-500">dose {dec.format(row.compost.dose / 1000)} t/ha</span>
                      {Math.abs(row.share - 1) > 0.001 ? <span className="block text-[11px] font-semibold text-amber-700">Matérias-primas somam {dec1.format(row.share * 100)}% (deveria ser 100%)</span> : null}
                    </td>
                    <td className={tdr}>{money.format(row.costTon)}</td>
                    <td className={tdr}>{money.format(row.costHa)}</td>
                    {mainNutrients.map((k) => <td className={tdr} key={k}>{dec.format(row.perHa[k])}</td>)}
                    <td className={tdr}>{row.mineralHa === null ? <span className="text-amber-700">sem fonte {row.missingSources.join(", ")}</span> : money.format(row.mineralHa)}</td>
                    <td className={tdr}>{row.savingHa === null ? "—" : <><span className={row.savingHa >= 0 ? "font-semibold text-emerald-800" : "font-semibold text-rose-700"}>{dec1.format(row.savingPct ?? 0)}%</span><span className="block text-[11px] text-slate-500">{moneyRound.format(row.savingHa)}/ha</span></>}</td>
                    <td className={tdr}>{row.costPerPoint === null ? "—" : money.format(row.costPerPoint)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500">Ordem pela economia (%) frente a comprar o mesmo N, P e K em adubo mineral — não depende da dose. O valor mineral considera só N, P e K; matéria orgânica, Ca e S do composto não entram na conta.</p>
        </>
      ) : null}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold">Formulações</h3>
          {editing ? <button className="min-h-9 rounded-lg border border-slate-300 px-3 text-sm font-semibold" onClick={() => update({ composts: [...sim.composts, { id: uid("c"), name: `Nova formulação ${sim.composts.length + 1}`, items: [], operational: sim.composts[0]?.operational || 0, biological: sim.composts[0]?.biological || 0, dose: 5000 }] })} type="button">+ Formulação</button> : null}
        </div>
        {rows.map((row) => <CompostCard editing={editing} key={row.compost.id} onChange={setCompost} onRemove={() => { if (window.confirm(`Excluir a formulação ${row.compost.name}?`)) update({ composts: sim.composts.filter((c) => c.id !== row.compost.id) }); }} result={row} />)}
      </div>
    </div>
  );
}

function CompostCard({ editing, onChange, onRemove, result }: { editing: boolean; onChange: (compost: Compost) => void; onRemove: () => void; result: CompostResult }) {
  const { compost } = result;
  const [open, setOpen] = useState(false);
  const setItem = (index: number, patch: Partial<Compost["items"][number]>) => onChange({ ...compost, items: compost.items.map((item, i) => (i === index ? { ...item, ...patch } : item)) });
  const setG = (index: number, key: SimNutrient, value: number) => setItem(index, { guarantee: { ...compost.items[index].guarantee, [key]: value } });
  const show = open || editing;
  return (
    <section className={box}>
      <div className="flex flex-wrap items-center gap-2">
        {editing ? <input aria-label="Nome da formulação" className={`${inputCls} max-w-md font-semibold`} onChange={(event) => onChange({ ...compost, name: event.target.value })} value={compost.name} /> : <button aria-expanded={open} className="min-h-9 text-left text-sm font-bold" onClick={() => setOpen(!open)} type="button">{open ? "▾" : "▸"} {compost.name}</button>}
        <span className="text-xs text-slate-500">{money.format(result.costTon)}/t · {money.format(result.costHa)}/ha</span>
        {editing ? <button className="ml-auto min-h-9 rounded-lg border border-rose-200 px-2 text-xs font-semibold text-rose-700" onClick={onRemove} type="button">Excluir formulação</button> : null}
      </div>
      {show ? (
        <div className="mt-3 overflow-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-xs uppercase text-slate-500"><tr><th className={th}>Matéria-prima</th><th className={thr}>% na mistura</th><th className={thr}>R$/t</th><th className={thr}>R$ na t</th>{mainNutrients.map((k) => <th className={thr} key={k}>{k} %</th>)}{editing ? <th /> : null}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {compost.items.map((item, index) => (
                <tr key={item.id}>
                  <td className={td}>{editing ? <input aria-label="Matéria-prima" className={inputCls} onChange={(event) => setItem(index, { material: event.target.value })} value={item.material} /> : item.material}</td>
                  <td className={tdr}>{editing ? <Num label={`% ${item.material}`} onChange={(share) => setItem(index, { share })} percent value={item.share} /> : `${dec1.format(item.share * 100)}%`}</td>
                  <td className={tdr}>{editing ? <Num label={`Preço ${item.material}`} onChange={(price) => setItem(index, { price })} value={item.price} /> : money.format(item.price)}</td>
                  <td className={tdr}>{money.format(item.share * item.price)}</td>
                  {mainNutrients.map((k) => <td className={tdr} key={k}>{editing ? <Num label={`${k} ${item.material}`} onChange={(value) => setG(index, k, value)} percent value={item.guarantee[k] || 0} /> : item.guarantee[k] ? dec.format((item.guarantee[k] || 0) * 100) : "—"}</td>)}
                  {editing ? <td className={td}><button aria-label={`Tirar ${item.material}`} className="min-h-8 rounded border border-slate-300 px-2 text-xs" onClick={() => onChange({ ...compost, items: compost.items.filter((_, i) => i !== index) })} type="button">×</button></td> : null}
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-slate-200 text-sm">
              <tr className="font-semibold"><td className={td}>Matérias-primas</td><td className={tdr}>{dec1.format(result.share * 100)}%</td><td /><td className={tdr}>{money.format(result.materialsTon)}</td>{mainNutrients.map((k) => <td className={tdr} key={k}>{dec.format(result.content[k] * 100)}</td>)}{editing ? <td /> : null}</tr>
              <tr><td className={td}>+ Custo operacional (R$/t)</td><td /><td /><td className={tdr}>{editing ? <Num label="Custo operacional" onChange={(operational) => onChange({ ...compost, operational })} value={compost.operational} /> : money.format(compost.operational)}</td></tr>
              <tr><td className={td}>+ Biológicos (R$/t)</td><td /><td /><td className={tdr}>{editing ? <Num label="Biológicos" onChange={(biological) => onChange({ ...compost, biological })} value={compost.biological} /> : money.format(compost.biological)}</td></tr>
              <tr className="font-bold"><td className={td}>Custo da tonelada</td><td /><td /><td className={tdr}>{money.format(result.costTon)}</td></tr>
              <tr><td className={td}>Dose (kg/ha)</td><td /><td /><td className={tdr}>{editing ? <Num label="Dose do composto" onChange={(dose) => onChange({ ...compost, dose })} value={compost.dose} /> : dec.format(compost.dose)}</td></tr>
            </tfoot>
          </table>
          {editing ? <button className="mt-1 min-h-8 rounded-lg border border-slate-300 px-2 text-xs font-semibold" onClick={() => onChange({ ...compost, items: [...compost.items, { id: uid("i"), material: "Nova matéria-prima", price: 0, share: 0, guarantee: {} }] })} type="button">+ Matéria-prima</button> : null}
        </div>
      ) : null}
    </section>
  );
}

// ---------- Preços e garantias ----------

function PricesView({ editing, sim, update }: { editing: boolean; sim: FertSim; update: (patch: Partial<FertSim>) => void }) {
  const setProduct = (index: number, patch: Partial<FertSim["products"][number]>) => update({ products: sim.products.map((p, i) => (i === index ? { ...p, ...patch } : p)) });
  const setG = (index: number, key: SimNutrient, value: number) => setProduct(index, { guarantee: { ...sim.products[index].guarantee, [key]: value } as Guarantee });
  return (
    <div className="space-y-4">
      <div className={`${box} flex flex-wrap items-end gap-4`}>
        <label className="grid gap-1 text-xs font-semibold text-slate-600">Dólar (R$)<span className="w-28">{editing ? <Num label="Dólar" onChange={(dollar) => update({ dollar })} value={sim.dollar} /> : <span className="text-base font-bold text-slate-900">{dec.format(sim.dollar)}</span>}</span></label>
        <fieldset className="flex flex-wrap items-end gap-3">
          <legend className="mb-1 text-xs font-semibold text-slate-600">Fonte mineral de cada nutriente (cobre falta e calcula o valor mineral do composto)</legend>
          {(["N", "P", "K", "S", "B"] as SimNutrient[]).map((key) => (
            <label className="grid gap-1 text-xs font-semibold" key={key}>{key}
              {editing ? (
                <select className="min-h-9 rounded-lg border border-slate-300 px-2 text-sm font-normal" onChange={(event) => update({ sources: { ...sim.sources, [key]: event.target.value } })} value={sim.sources[key] || ""}>
                  <option value="">—</option>
                  {sim.products.filter((p) => p.guarantee[key]).map((p) => <option key={p.id}>{p.name}</option>)}
                </select>
              ) : <span className="text-sm font-normal">{sim.sources[key] || "—"}</span>}
            </label>
          ))}
        </fieldset>
      </div>
      <div className="overflow-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[1000px] text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-600">
            <tr><th className={th}>Produto</th><th className={th}>Moeda</th><th className={thr}>Preço/t</th><th className={thr}>Frete R$/t</th><th className={thr}>Final R$/t</th>{simNutrients.map((k) => <th className={thr} key={k}>{k} %</th>)}{editing ? <th /> : null}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {sim.products.map((product, index) => {
              const noGuarantee = !Object.values(product.guarantee).some(Boolean);
              return (
                <tr key={product.id}>
                  <td className={td}>{editing ? <input aria-label="Produto" className={inputCls} onChange={(event) => setProduct(index, { name: event.target.value })} value={product.name} /> : <>{product.name}{noGuarantee ? <span className="block text-[11px] font-semibold text-amber-700">sem garantia cadastrada</span> : null}</>}</td>
                  <td className={td}>{editing ? <select aria-label="Moeda" className={inputCls} onChange={(event) => setProduct(index, { currency: event.target.value as "BRL" | "USD" })} value={product.currency}><option value="BRL">R$</option><option value="USD">US$</option></select> : product.currency === "USD" ? "US$" : "R$"}</td>
                  <td className={tdr}>{editing ? <Num label={`Preço ${product.name}`} onChange={(price) => setProduct(index, { price })} value={product.price} /> : dec.format(product.price)}</td>
                  <td className={tdr}>{editing ? <Num label={`Frete ${product.name}`} onChange={(freight) => setProduct(index, { freight })} value={product.freight} /> : product.freight ? dec.format(product.freight) : "—"}</td>
                  <td className={`${tdr} font-semibold`}>{money.format(productTon(product, sim.dollar))}</td>
                  {simNutrients.map((k) => <td className={tdr} key={k}>{editing ? <Num label={`${k} ${product.name}`} onChange={(value) => setG(index, k, value)} percent value={product.guarantee[k] || 0} /> : product.guarantee[k] ? dec.format((product.guarantee[k] || 0) * 100) : "—"}</td>)}
                  {editing ? <td className={td}><button aria-label={`Excluir ${product.name}`} className="min-h-8 rounded border border-slate-300 px-2 text-xs" onClick={() => update({ products: sim.products.filter((_, i) => i !== index) })} type="button">×</button></td> : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {editing ? <button className="min-h-9 rounded-lg border border-slate-300 px-3 text-sm font-semibold" onClick={() => update({ products: [...sim.products, { id: uid("p"), name: `NOVO PRODUTO ${sim.products.length + 1}`, currency: "BRL", price: 0, freight: 0, guarantee: {} }] })} type="button">+ Produto</button> : null}
      <p className="text-xs text-slate-500">Preço em dólar é convertido pelo dólar acima; o frete é em reais. Garantias em % do produto (ex.: ureia N 45). O N da cama de frango está com 50% de aproveitamento, como no planejamento.</p>
    </div>
  );
}
