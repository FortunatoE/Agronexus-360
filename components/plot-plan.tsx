"use client";

import { useEffect, useMemo, useState } from "react";
import { useUnsavedEdits } from "@/lib/unsaved-edits";
import { PlanningLog } from "@/components/planning-log";
import { ExportBar } from "@/components/export-bar";
import { groupSheet, operationSheets, plotsSheet } from "@/lib/plan-share";
import { FertSimView } from "@/components/fert-sim";
import type { BasePlot, StoredPlotBase } from "@/lib/plot-base";
import {
  itemTotal,
  moduleInfo,
  nutrientKeys,
  nutrientsPerHa,
  planExportRows,
  planRows,
  plotKey,
  summarizePlan,
  type PlanItem,
  type PlanRow,
  type PlotModule,
  type PlotPlan,
  type StoredDoc,
} from "@/lib/planning-sheets";

// Grade talhão × item (preparo de solo, corretivos, adubação) ligada à base de
// Talhões e variedades: todo talhão da base aparece; divisões novas começam vazias.
type Version = { revision: number; size: number; updatedBy: string; updatedAt: string };
type Tab = "talhoes" | "resumo" | "itens" | "simulacao";

const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
const whole = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
// Volume com unidade: abaixo de 1 t mostra em kg.
const mass = (kg: number) => (Math.abs(kg) >= 1000 ? `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(kg / 1000)} t` : `${whole.format(kg)} kg`);
const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const groupTone: Record<string, string> = { Safra: "bg-emerald-100 text-emerald-950", Safrinha: "bg-amber-100 text-amber-950", "": "bg-slate-100 text-slate-700" };
const select = "rounded-lg border border-slate-300 px-2 py-1.5 text-sm font-normal";
const button = "rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold";

const descriptions: Record<PlotModule, string> = {
  preparo: "Atividades de preparo de solo por talhão, em hectares. Todo talhão da base de Talhões e variedades aparece; uma divisão nova começa sem atividades.",
  corretivos: "Doses de corretivos de solo (calcário, gesso…) por talhão, em kg/ha. O volume é a dose × a área do talhão na base de Talhões e variedades.",
  adubacao: "Doses de adubos por talhão e ciclo (safra e safrinha), em kg/ha, com o volume (dose × área) e os nutrientes aplicados pelas garantias de cada material.",
};

async function api<T>(query: string, body?: object): Promise<T> {
  const response = await fetch(`/api/imports?${query}`, body
    ? { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    : { credentials: "include" });
  const result = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(result.error || "Não foi possível acessar o planejamento.");
  return result;
}

const parse = (text: string): number | null | undefined => {
  // "1.500,5" → 1500,5; "0.5" (sem vírgula e sem milhar) → 0,5
  const raw = text.trim();
  const value = raw.includes(",") || /^\d{1,3}(\.\d{3})+$/.test(raw) ? raw.replace(/\./g, "").replace(",", ".") : raw;
  if (value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};
const show = (value: number | undefined | null) => (value ? String(value).replace(".", ",") : "");

// Campo numérico que aceita "0," enquanto se digita e só grava número válido.
function NumberCell({ label, value, onChange, max }: { label: string; value: number | undefined; onChange: (value: number | null) => void; max?: number }) {
  const [text, setText] = useState(show(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(show(value));
  }, [value, focused]);
  const over = max !== undefined && (value || 0) > max + 0.01;
  return (
    <input
      aria-label={label}
      className={`w-full min-w-[56px] rounded border px-1 py-0.5 text-right text-xs tabular-nums ${over ? "border-rose-400 bg-rose-50" : "border-slate-300"}`}
      inputMode="decimal"
      onBlur={() => { setFocused(false); setText(show(value)); }}
      onChange={(event) => {
        setText(event.target.value);
        const n = parse(event.target.value);
        if (n !== undefined) onChange(n);
      }}
      onFocus={() => setFocused(true)}
      title={over ? "Maior que a área do talhão" : undefined}
      value={text}
    />
  );
}

async function exportPlan(plan: PlotPlan, rows: PlanRow[]) {
  const XLSX = await import("xlsx");
  const book = XLSX.utils.book_new();
  const info = moduleInfo[plan.module];
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(planExportRows(plan, rows)), "Talhões");
  for (const by of ["farm", "nucleus"] as const) {
    const summary = summarizePlan(plan, rows, by).map((group) => {
      const out: Record<string, string | number> = { [by === "farm" ? "FAZENDA" : "NUCLEO"]: group.label, "ÁREA (ha)": group.area, TALHÕES: group.plots };
      for (const item of plan.items) {
        const name = item.group ? `${item.group} · ${item.label}` : item.label;
        out[info.mode === "area" ? `${name} (ha)` : `${name} (t)`] = info.mode === "area" ? group.totals[item.id].amount : Math.round(group.totals[item.id].amount / 10) / 100;
      }
      return out;
    });
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(summary), by === "farm" ? "Resumo fazendas" : "Resumo núcleos");
  }
  if (plan.module === "adubacao") {
    const guarantees = Object.entries(plan.nutrients).map(([material, table]) => ({ MATERIAL: material, ...Object.fromEntries(nutrientKeys.map((key) => [`${key} (%)`, table[key] ? Math.round((table[key] || 0) * 1e4) / 100 : ""])) }));
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(guarantees), "Garantias");
  }
  XLSX.writeFile(book, `${info.title.toLowerCase().replace(/\s+/g, "-")}-${plan.season.replace("/", "-")}.xlsx`);
}

type ShareView = "talhoes" | "operacoes" | "fazendas" | "nucleos";
const shareViews: [ShareView, string][] = [["talhoes", "Por talhão"], ["operacoes", "Uma tabela por operação"], ["fazendas", "Resumo por fazenda"], ["nucleos", "Resumo por núcleo"]];

// Exporta as operações (com os filtros da aba Talhões) em imagem, PDF ou Excel para repassar no WhatsApp.
function PlanShare({ filters, items, onFullExcel, plan, rows, title }: { filters: string; items: PlanItem[]; onFullExcel: () => void; plan: PlotPlan; rows: PlanRow[]; title: string }) {
  const [views, setViews] = useState<ShareView[]>(["operacoes"]);
  const usedItems = useMemo(() => items.filter((item) => rows.some((row) => row.values[item.id])), [items, rows]);
  const [skipped, setSkipped] = useState<string[]>([]);
  const chosen = useMemo(() => usedItems.filter((item) => !skipped.includes(item.id)), [usedItems, skipped]);
  const sheets = useMemo(() => [
    ...(views.includes("talhoes") ? [plotsSheet(plan, rows, chosen)] : []),
    ...(views.includes("operacoes") ? operationSheets(plan, rows, chosen) : []),
    ...(views.includes("fazendas") ? [groupSheet(plan, rows, chosen, "farm")] : []),
    ...(views.includes("nucleos") ? [groupSheet(plan, rows, chosen, "nucleus")] : []),
  ].filter((sheet) => sheet.rows.length), [chosen, plan, rows, views]);
  const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  const chip = (on: boolean) => `flex min-h-9 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm font-semibold ${on ? "border-emerald-600 bg-emerald-50 text-emerald-900" : "border-slate-300 text-slate-600"}`;
  const fullTitle = filters ? `${title} · ${filters}` : title;
  return (
    <section className="space-y-3 rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm" aria-label="Exportar operações">
      <div>
        <h3 className="text-sm font-bold text-emerald-950">Exportar operações</h3>
        <p className="text-xs text-slate-500">Usa os filtros da aba Talhões{filters ? ` (${filters})` : " (todos os talhões)"}: {rows.length} talhão(ões). Só entram talhões e operações com valor.</p>
      </div>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-1 text-xs font-semibold uppercase text-slate-500">Visões (uma ou mais)</legend>
        {shareViews.map(([key, label]) => (
          <label className={chip(views.includes(key))} key={key}>
            <input checked={views.includes(key)} className="accent-emerald-700" onChange={() => setViews(toggle(views, key))} type="checkbox" />
            {label}
          </label>
        ))}
      </fieldset>
      {usedItems.length > 1 ? (
        <fieldset className="flex flex-wrap gap-2">
          <legend className="mb-1 text-xs font-semibold uppercase text-slate-500">{moduleInfo[plan.module].mode === "area" ? "Operações" : "Produtos"} ({chosen.length} de {usedItems.length})</legend>
          {usedItems.map((item) => (
            <label className={chip(!skipped.includes(item.id))} key={item.id}>
              <input checked={!skipped.includes(item.id)} className="accent-emerald-700" onChange={() => setSkipped(toggle(skipped, item.id))} type="checkbox" />
              {item.group ? `${item.group} · ` : ""}{item.label}
            </label>
          ))}
        </fieldset>
      ) : null}
      {!usedItems.length ? <p className="rounded-lg border border-dashed border-slate-300 p-3 text-sm text-slate-500">Nenhuma operação lançada nos talhões filtrados.</p> : null}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
        <ExportBar label={`Baixar ${sheets.length} tabela(s)`} sheets={sheets} title={fullTitle} />
        <button className="min-h-9 text-sm font-semibold text-slate-600 underline" onClick={onFullExcel} type="button">Planilha completa (Excel)</button>
      </div>
    </section>
  );
}

export function PlotPlanView({ module, isAdmin }: { module: PlotModule; isAdmin: boolean }) {
  const info = moduleInfo[module];
  const [doc, setDoc] = useState<StoredDoc<PlotPlan> | null | undefined>(undefined);
  const [draft, setDraft] = useState<StoredDoc<PlotPlan> | null>(null);
  // Cancelar e trocar de tela perguntam antes de descartar uma edição com alterações.
  const { confirmDiscard } = useUnsavedEdits(draft, doc);
  const [plots, setPlots] = useState<BasePlot[] | null>(null);
  const [tab, setTab] = useState<Tab>("talhoes");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [nucleus, setNucleus] = useState("");
  const [farm, setFarm] = useState("");
  const [system, setSystem] = useState("");
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState("");
  const [onlyFilled, setOnlyFilled] = useState(false);
  const [showNutrients, setShowNutrients] = useState(true);
  const [summaryBy, setSummaryBy] = useState<"nucleus" | "farm">("farm");
  const [expanded, setExpanded] = useState(false);
  const [showShare, setShowShare] = useState(false);

  useEffect(() => {
    let alive = true;
    setDoc(undefined);
    setDraft(null);
    setVersions(null);
    setError("");
    setNotice("");
    Promise.all([api<{ doc: StoredDoc<PlotPlan> | null }>(`kind=planejamento&doc=${module}`), api<{ base: StoredPlotBase | null }>("kind=talhoes").catch(() => ({ base: null }))])
      .then(([planResult, baseResult]) => {
        if (!alive) return;
        setDoc(planResult.doc);
        setPlots(baseResult.base?.plots ?? []);
      })
      .catch((reason) => alive && setError(reason instanceof Error ? reason.message : "Falha ao carregar."));
    return () => {
      alive = false;
    };
  }, [module]);

  const current = draft || doc;
  const rows = useMemo(() => (current && plots ? planRows(current, plots) : []), [current, plots]);
  const baseRows = rows.filter((row) => row.inBase);
  const items = (current?.items || []).filter((item) => !group || item.group === group);
  const nuclei = [...new Set(baseRows.map((row) => row.nucleus).filter(Boolean))].sort();
  const farms = [...new Set(baseRows.filter((row) => !nucleus || row.nucleus === nucleus).map((row) => row.farm).filter(Boolean))].sort();
  const systems = [...new Set(baseRows.map((row) => row.system).filter(Boolean))].sort();
  const term = search.trim().toLocaleLowerCase("pt-BR");
  const visible = baseRows.filter((row) =>
    (!nucleus || row.nucleus === nucleus) && (!farm || row.farm === farm) && (!system || row.system === system) &&
    (!term || [row.plot, row.farm, row.system].join(" ").toLocaleLowerCase("pt-BR").includes(term)) &&
    (!onlyFilled || items.some((item) => row.values[item.id])));
  const orphans = rows.filter((row) => !row.inBase);
  const visibleArea = visible.reduce((sum, row) => sum + row.area, 0);
  const headerRuns = info.groups.map((name) => ({ name, span: items.filter((item) => item.group === name).length })).filter((run) => run.span);
  const withNutrients = module === "adubacao" && showNutrients;
  const unit = info.mode === "area" ? "ha" : "kg/ha";

  async function reload() {
    setDoc((await api<{ doc: StoredDoc<PlotPlan> | null }>(`kind=planejamento&doc=${module}`)).doc);
  }

  async function save() {
    if (!draft) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ revision: number; size: number }>("kind=planejamento", { action: "save", doc: module, payload: draft, baseRevision: draft.revision });
      await reload();
      setDraft(null);
      setVersions(null);
      setNotice(`${info.title} salvo (versão ${result.revision}): ${result.size} talhão(ões) com valores.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao salvar.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleVersions() {
    if (versions) return setVersions(null);
    try {
      setVersions((await api<{ versions: Version[] }>(`kind=planejamento&doc=${module}&history=1`)).versions);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao carregar versões.");
    }
  }

  async function restore(revision: number) {
    if (!doc) return;
    try {
      const result = await api<{ doc: PlotPlan }>(`kind=planejamento&doc=${module}&version=${revision}`);
      setDraft({ ...doc, ...result.doc, revision: doc.revision, updatedBy: doc.updatedBy, updatedAt: doc.updatedAt });
      setVersions(null);
      setNotice(`Versão ${revision} aberta para edição. Confira e salve para torná-la a atual.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao abrir a versão.");
    }
  }

  const writeValues = (values: PlotPlan["values"], plot: string, itemId: string, value: number | null | undefined) => {
    const key = plotKey(plot);
    const row = { ...(values[key] || {}) };
    if (value) row[itemId] = value;
    else delete row[itemId];
    if (Object.keys(row).length) values[key] = row;
    else delete values[key];
  };
  const setValue = (plot: string, itemId: string, value: number | null) => {
    if (!draft) return;
    const values = { ...draft.values };
    writeValues(values, plot, itemId, value);
    setDraft({ ...draft, values });
  };
  // Preenche (ou limpa) um item em todos os talhões filtrados de uma vez.
  const fillColumn = (item: PlanItem) => {
    if (!draft) return;
    const hint = info.mode === "area" ? "Hectares para os talhões filtrados (\"área\" usa a área de cada talhão; vazio limpa):" : "Dose em kg/ha para os talhões filtrados (vazio limpa):";
    const answer = window.prompt(`${item.label} · ${visible.length} talhão(ões)\n${hint}`, info.mode === "area" ? "área" : "");
    if (answer === null) return;
    const full = info.mode === "area" && /^\s*[aá]rea\s*$/i.test(answer);
    const n = full ? 0 : parse(answer);
    if (!full && n === undefined) return setError("Valor inválido.");
    const values = { ...draft.values };
    for (const row of visible) writeValues(values, row.plot, item.id, full ? row.area : n);
    setDraft({ ...draft, values });
  };
  const setItem = (id: string, changes: Partial<PlanItem>) => draft && setDraft({ ...draft, items: draft.items.map((item) => (item.id === id ? { ...item, ...changes } : item)) });
  const addItem = () => {
    if (!draft) return;
    let n = draft.items.length + 1;
    while (draft.items.some((item) => item.id === `item-${n}`)) n += 1;
    setDraft({ ...draft, items: [...draft.items, { id: `item-${n}`, label: `Novo ${info.itemName} ${n}`, material: "", group: group || info.groups[0] || "" }] });
  };
  const removeItem = (item: PlanItem) => {
    if (!draft) return;
    const used = Object.values(draft.values).filter((row) => row[item.id]).length;
    if (used && !window.confirm(`${item.label} tem valores em ${used} talhão(ões). Excluir o item e os valores?`)) return;
    const values: PlotPlan["values"] = {};
    for (const [plot, row] of Object.entries(draft.values)) {
      const rest = { ...row };
      delete rest[item.id];
      if (Object.keys(rest).length) values[plot] = rest;
    }
    setDraft({ ...draft, items: draft.items.filter((other) => other.id !== item.id), values });
  };
  const moveItem = (item: PlanItem, delta: number) => {
    if (!draft) return;
    const list = [...draft.items];
    const index = list.findIndex((other) => other.id === item.id);
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    setDraft({ ...draft, items: list });
  };
  const setGuarantee = (material: string, key: (typeof nutrientKeys)[number], percent: number | null) => {
    if (!draft) return;
    const table = { ...(draft.nutrients[material] || {}) };
    if (percent) table[key] = Math.round(percent * 100) / 1e4;
    else delete table[key];
    setDraft({ ...draft, nutrients: { ...draft.nutrients, [material]: table } });
  };
  const dropOrphans = () => {
    if (!draft) return;
    const values = { ...draft.values };
    for (const row of orphans) delete values[plotKey(row.plot)];
    setDraft({ ...draft, values });
  };

  if ((doc === undefined || plots === null) && !error) return <p className="text-sm text-slate-500">Carregando…</p>;

  const materials = [...new Set((current?.items || []).map((item) => item.material).filter(Boolean))].sort();
  const summaryLines = current
    ? [...summarizePlan(current, rows, summaryBy), { label: "Total", nucleus: "", area: baseRows.reduce((sum, row) => sum + row.area, 0), plots: baseRows.length, totals: Object.fromEntries(current.items.map((item) => [item.id, itemTotal(current, baseRows, item.id)])) }]
    : [];

  return (
    <section className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-3xl text-sm text-slate-600">
            <p>{descriptions[module]}</p>
            {doc ? <p className="mt-1 text-xs text-slate-500">Safra {doc.season} · versão {doc.revision} · {doc.updatedBy}{doc.updatedAt ? ` em ${dateTime.format(new Date(doc.updatedAt))}` : ""}</p> : null}
          </div>
          <div className="flex flex-wrap gap-2">
            {current ? <button aria-expanded={showShare} className={button} onClick={() => setShowShare(!showShare)} type="button">{showShare ? "Fechar exportar" : "Exportar / WhatsApp"}</button> : null}
            {doc ? <button aria-expanded={Boolean(versions)} className={button} onClick={() => void toggleVersions()} type="button">{versions ? "Ocultar versões" : "Versões"}</button> : null}
            <button aria-expanded={showLog} className={button} onClick={() => setShowLog(!showLog)} type="button">Histórico de alterações</button>
            {isAdmin && doc && !draft ? <button className="rounded-xl bg-emerald-800 px-4 py-2 text-sm font-bold text-white" onClick={() => { setDraft(structuredClone(doc)); setNotice(""); }} type="button">Editar</button> : null}
            {draft ? (
              <>
                <button className="rounded-xl bg-emerald-800 px-4 py-2 text-sm font-bold text-white disabled:opacity-60" disabled={busy} onClick={() => void save()} type="button">{busy ? "Salvando…" : "Salvar"}</button>
                <button className={button} disabled={busy} onClick={() => { if (!confirmDiscard()) return; setDraft(null); setError(""); }} type="button">Cancelar</button>
              </>
            ) : null}
          </div>
        </div>
        {error ? <p className="mt-3 rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p> : null}
        {notice && !error ? <p className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900" role="status">{notice}</p> : null}
        {versions ? (
          <ul className="mt-3 grid gap-1 rounded-xl border border-slate-200 p-3 text-sm" aria-label="Versões">
            {versions.map((version) => (
              <li className="flex flex-wrap items-center justify-between gap-2" key={version.revision}>
                <span><strong>Versão {version.revision}</strong> · {version.updatedBy} · {dateTime.format(new Date(version.updatedAt))} · {version.size} talhão(ões) com valores{version.revision === doc?.revision ? <span className="ml-1 text-xs text-emerald-800">(atual)</span> : null}</span>
                {isAdmin && version.revision !== doc?.revision ? <button className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold" onClick={() => void restore(version.revision)} type="button">Restaurar (abre a edição)</button> : null}
              </li>
            ))}
          </ul>
        ) : null}
        {orphans.length ? (
          <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
            <strong>{orphans.length} talhão(ões) com valores não estão na base de Talhões e variedades:</strong> {orphans.map((row) => row.plot).join(", ")}. Confira se o talhão foi renomeado ou dividido e lance os valores no código atual.
            {draft ? <button className="ml-2 rounded-lg border border-amber-400 bg-white px-2 py-0.5 text-xs font-semibold" onClick={dropOrphans} type="button">Remover esses valores</button> : null}
          </div>
        ) : null}
        {plots && !plots.length ? <p className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">A base de Talhões e variedades não está disponível; os talhões não podem ser listados.</p> : null}
      </section>
      {showShare && current ? (
        <PlanShare
          filters={[nucleus && `núcleo ${nucleus}`, farm && `fazenda ${farm}`, system && `sistema ${system}`, group && `ciclo ${group}`, search && `busca "${search}"`].filter(Boolean).join(" · ")}
          items={items}
          onFullExcel={() => void exportPlan(current, rows)}
          plan={current}
          rows={visible}
          title={`${info.title} · safra ${current.season}`}
        />
      ) : null}
      {showLog ? <PlanningLog initialSource="planejamento" onClose={() => setShowLog(false)} /> : null}

      {doc === null ? <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">{info.title}: a planilha ainda não foi carregada.</section> : null}

      {current ? (
        <>
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Visão">
            {([["talhoes", `Talhões (${baseRows.length})`], ["resumo", "Resumo"], ["itens", `${info.mode === "area" ? "Atividades" : "Produtos"} (${current.items.length})`], ...(module === "adubacao" ? [["simulacao", "Simulação de custo"]] : [])] as [Tab, string][]).map(([key, label]) => (
              <button aria-selected={tab === key} className={`rounded-xl px-4 py-2 text-sm font-bold ${tab === key ? "bg-emerald-800 text-white" : "border border-slate-300 bg-white text-slate-700"}`} key={key} onClick={() => setTab(key)} role="tab" type="button">{label}</button>
            ))}
          </div>

          {tab === "talhoes" ? (
            <section className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-sm ${expanded ? "fixed inset-2 z-50 flex flex-col overflow-hidden" : ""}`}>
              <div className="flex flex-wrap items-end gap-2">
                <label className="grid gap-1 text-xs font-semibold">Núcleo<select className={select} onChange={(event) => { setNucleus(event.target.value); setFarm(""); }} value={nucleus}><option value="">Todos</option>{nuclei.map((item) => <option key={item}>{item}</option>)}</select></label>
                <label className="grid gap-1 text-xs font-semibold">Fazenda<select className={select} onChange={(event) => setFarm(event.target.value)} value={farm}><option value="">Todas</option>{farms.map((item) => <option key={item}>{item}</option>)}</select></label>
                <label className="grid gap-1 text-xs font-semibold">Sistema<select className={select} onChange={(event) => setSystem(event.target.value)} value={system}><option value="">Todos</option>{systems.map((item) => <option key={item}>{item}</option>)}</select></label>
                {info.groups.length ? <label className="grid gap-1 text-xs font-semibold">Ciclo<select className={select} onChange={(event) => setGroup(event.target.value)} value={group}><option value="">Todos</option>{info.groups.map((item) => <option key={item}>{item}</option>)}</select></label> : null}
                <label className="grid gap-1 text-xs font-semibold">Buscar<input className={select} onChange={(event) => setSearch(event.target.value)} placeholder="Talhão, fazenda, sistema" value={search} /></label>
                <label className="flex items-center gap-1.5 pb-2 text-sm"><input checked={onlyFilled} onChange={(event) => setOnlyFilled(event.target.checked)} type="checkbox" />Só talhões com {info.mode === "area" ? "atividade" : "dose"}</label>
                {module === "adubacao" ? <label className="flex items-center gap-1.5 pb-2 text-sm"><input checked={showNutrients} onChange={(event) => setShowNutrients(event.target.checked)} type="checkbox" />Nutrientes (kg/ha)</label> : null}
                <span className="ml-auto pb-2 text-xs text-slate-500">{visible.length} talhão(ões) · {decimal.format(visibleArea)} ha</span>
                <button className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold" onClick={() => setExpanded(!expanded)} type="button">{expanded ? "Fechar tela cheia" : "Expandir"}</button>
              </div>
              {draft ? <p className="mt-2 text-xs text-amber-900">Editando: digite {info.mode === "area" ? "os hectares" : "a dose em kg/ha"} em cada célula. O botão ⇣ no cabeçalho preenche ou limpa o item em todos os talhões filtrados.</p> : null}
              <div className={`mt-3 overflow-auto rounded-xl border border-slate-200 ${expanded ? "min-h-0 flex-1" : "max-h-[70vh]"}`}>
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 z-20 text-xs uppercase">
                    {headerRuns.length ? (
                      <tr>
                        <th className="sticky left-0 z-30 bg-slate-100" />
                        <th className="bg-slate-100" colSpan={4} />
                        {headerRuns.map((run) => <th className={`border-l border-white px-2 py-1 text-center font-bold ${groupTone[run.name]}`} colSpan={run.span} key={run.name}>{run.name} {current.season}</th>)}
                        {withNutrients ? <th className="border-l border-white bg-sky-100 px-2 py-1 text-center text-sky-950" colSpan={nutrientKeys.length}>Nutrientes (kg/ha)</th> : null}
                      </tr>
                    ) : null}
                    <tr className="bg-slate-100 text-slate-600">
                      <th className="sticky left-0 z-30 bg-slate-100 px-2 py-2">Talhão</th>
                      <th className="px-2 py-2">Núcleo</th>
                      <th className="px-2 py-2">Fazenda</th>
                      <th className="px-2 py-2 text-right">Área (ha)</th>
                      <th className="px-2 py-2">Sistema</th>
                      {items.map((item) => (
                        <th className={`min-w-[84px] border-l border-white px-2 py-2 text-right align-bottom ${groupTone[item.group] || ""}`} key={item.id} title={item.material && item.material !== item.label ? item.material : undefined}>
                          <span className="block normal-case">{item.label}</span>
                          <span className="block text-[10px] font-normal normal-case text-slate-500">{unit}</span>
                          {draft ? <button aria-label={`Preencher ${item.label} nos talhões filtrados`} className="mt-0.5 rounded border border-slate-300 bg-white px-1 text-[11px] font-semibold text-slate-700" onClick={() => fillColumn(item)} type="button">⇣</button> : null}
                        </th>
                      ))}
                      {withNutrients ? nutrientKeys.map((key) => <th className="border-l border-white bg-sky-50 px-2 py-2 text-right normal-case text-sky-950" key={key}>{key}</th>) : null}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visible.map((row) => {
                      const nutrients = withNutrients ? nutrientsPerHa(current, row.values, group) : null;
                      return (
                        <tr className="hover:bg-slate-50" key={row.plot}>
                          <td className="sticky left-0 z-10 whitespace-nowrap bg-white px-2 py-1 font-semibold">{row.plot}</td>
                          <td className="whitespace-nowrap px-2 py-1 text-xs">{row.nucleus}</td>
                          <td className="whitespace-nowrap px-2 py-1 text-xs">{row.farm}</td>
                          <td className="px-2 py-1 text-right tabular-nums">{decimal.format(row.area)}</td>
                          <td className="whitespace-nowrap px-2 py-1 text-xs">{row.system}</td>
                          {items.map((item) => (
                            <td className="border-l border-slate-100 px-1 py-0.5 text-right tabular-nums" key={item.id}>
                              {draft ? <NumberCell label={`${item.label} ${row.plot}`} max={info.mode === "area" ? row.area : undefined} onChange={(value) => setValue(row.plot, item.id, value)} value={row.values[item.id]} /> : row.values[item.id] ? decimal.format(row.values[item.id]) : <span className="text-slate-300">—</span>}
                            </td>
                          ))}
                          {nutrients ? nutrientKeys.map((key) => <td className="border-l border-slate-100 bg-sky-50/40 px-2 py-1 text-right text-xs tabular-nums" key={key}>{nutrients[key] ? decimal.format(nutrients[key]) : ""}</td>) : null}
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="sticky bottom-0 z-20 bg-slate-50 text-xs font-semibold">
                    <tr>
                      <td className="sticky left-0 z-30 bg-slate-50 px-2 py-1.5">Total</td>
                      <td className="px-2" colSpan={2}>{visible.length} talhão(ões)</td>
                      <td className="px-2 text-right tabular-nums">{decimal.format(visibleArea)}</td>
                      <td className="px-2 font-normal text-slate-500">{info.mode === "area" ? "ha · % da área" : "volume · área com dose"}</td>
                      {items.map((item) => {
                        const total = itemTotal(current, visible, item.id);
                        return (
                          <td className="border-l border-slate-200 px-2 py-1.5 text-right tabular-nums" key={item.id}>
                            {info.mode === "area" ? (
                              <>{whole.format(total.amount)}<span className="block font-normal text-slate-500">{visibleArea ? `${whole.format((total.amount / visibleArea) * 100)}%` : ""}</span></>
                            ) : (
                              <>{mass(total.amount)}<span className="block font-normal text-slate-500">{whole.format(total.area)} ha</span></>
                            )}
                          </td>
                        );
                      })}
                      {withNutrients ? nutrientKeys.map((key) => <td className="border-l border-slate-200" key={key} />) : null}
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          ) : null}

          {tab === "simulacao" && module === "adubacao" ? (
            <FertSimView editing={Boolean(draft)} onChange={(simulation) => { if (draft) setDraft({ ...draft, simulation }); }} season={current.season} simulation={current.simulation} />
          ) : null}

          {tab === "resumo" ? (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-end gap-2">
                <label className="grid gap-1 text-xs font-semibold">Agrupar por<select className={select} onChange={(event) => setSummaryBy(event.target.value as "nucleus" | "farm")} value={summaryBy}><option value="farm">Fazenda</option><option value="nucleus">Núcleo</option></select></label>
                {info.groups.length ? <label className="grid gap-1 text-xs font-semibold">Ciclo<select className={select} onChange={(event) => setGroup(event.target.value)} value={group}><option value="">Todos</option>{info.groups.map((item) => <option key={item}>{item}</option>)}</select></label> : null}
                <span className="pb-2 text-xs text-slate-500">{info.mode === "area" ? "Hectares de cada atividade e % da área do grupo." : "Volume de cada produto (em t, ou kg quando menor que 1 t) e área com dose."}</span>
              </div>
              <div className="mt-3 overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-100 text-xs uppercase text-slate-600">
                    <tr>
                      <th className="sticky left-0 bg-slate-100 px-2 py-2">{summaryBy === "farm" ? "Fazenda" : "Núcleo"}</th>
                      <th className="px-2 py-2 text-right">Área (ha)</th>
                      {items.map((item) => <th className={`border-l border-white px-2 py-2 text-right normal-case ${groupTone[item.group] || ""}`} key={item.id}>{item.label}<span className="block text-[10px] font-normal">{info.mode === "area" ? "ha" : "volume (kg ou t)"}</span></th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {summaryLines.map((line) => (
                      <tr className={line.label === "Total" ? "bg-slate-50 font-semibold" : "bg-white"} key={line.label}>
                        <td className="sticky left-0 whitespace-nowrap bg-inherit px-2 py-1">{line.label}{summaryBy === "farm" && line.nucleus ? <span className="ml-1 text-xs font-normal text-slate-500">{line.nucleus}</span> : null}</td>
                        <td className="px-2 py-1 text-right tabular-nums">{decimal.format(line.area)}</td>
                        {items.map((item) => {
                          const total = line.totals[item.id];
                          return (
                            <td className="border-l border-slate-100 px-2 py-1 text-right tabular-nums" key={item.id}>
                              {!total?.amount ? <span className="text-slate-300">—</span> : info.mode === "area" ? (
                                <>{whole.format(total.amount)}<span className="block text-[11px] font-normal text-slate-500">{line.area ? `${whole.format((total.amount / line.area) * 100)}%` : ""}</span></>
                              ) : (
                                <>{mass(total.amount)}<span className="block text-[11px] font-normal text-slate-500">{whole.format(total.area)} ha</span></>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          {tab === "itens" ? (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-slate-600">{info.mode === "area" ? "Atividades de preparo que aparecem como colunas da grade." : `Produtos que aparecem como colunas da grade${info.groups.length ? ", por ciclo" : ""}. O mesmo material pode aparecer mais de uma vez (aplicações diferentes).`}{!draft && isAdmin ? " Clique em Editar para alterar." : ""}</p>
                {draft ? <button className="rounded-lg border border-emerald-700 px-3 py-1.5 text-sm font-semibold text-emerald-800" onClick={addItem} type="button">+ Incluir {info.itemName}</button> : null}
              </div>
              <datalist id={`materiais-${module}`}>{materials.map((item) => <option key={item} value={item} />)}</datalist>
              <div className="mt-3 overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-100 text-xs uppercase text-slate-600">
                    <tr>
                      <th className="px-2 py-2">Coluna</th>
                      {info.mode === "dose" ? <th className="px-2 py-2">Material</th> : null}
                      {info.groups.length ? <th className="px-2 py-2">Ciclo</th> : null}
                      <th className="px-2 py-2 text-right">Talhões</th>
                      <th className="px-2 py-2 text-right">{info.mode === "area" ? "Hectares" : "Volume (t)"}</th>
                      {draft ? <th className="px-2 py-2" /> : null}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {current.items.map((item, index) => {
                      const total = itemTotal(current, baseRows, item.id);
                      return (
                        <tr key={item.id}>
                          <td className="px-2 py-1">{draft ? <input aria-label={`Nome da coluna ${item.label}`} className="w-full rounded border border-slate-300 px-1.5 py-0.5 text-sm" onChange={(event) => setItem(item.id, { label: event.target.value })} value={item.label} /> : <strong>{item.label}</strong>}</td>
                          {info.mode === "dose" ? <td className="px-2 py-1">{draft ? <input aria-label={`Material de ${item.label}`} className="w-full rounded border border-slate-300 px-1.5 py-0.5 text-sm" list={`materiais-${module}`} onChange={(event) => setItem(item.id, { material: event.target.value })} value={item.material} /> : item.material}</td> : null}
                          {info.groups.length ? <td className="px-2 py-1">{draft ? <select aria-label={`Ciclo de ${item.label}`} className="rounded border border-slate-300 px-1 py-0.5 text-sm" onChange={(event) => setItem(item.id, { group: event.target.value })} value={item.group}>{info.groups.map((name) => <option key={name}>{name}</option>)}</select> : <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${groupTone[item.group]}`}>{item.group}</span>}</td> : null}
                          <td className="px-2 py-1 text-right tabular-nums">{total.plots}</td>
                          <td className="px-2 py-1 text-right tabular-nums">{info.mode === "area" ? whole.format(total.amount) : decimal.format(total.amount / 1000)}</td>
                          {draft ? (
                            <td className="whitespace-nowrap px-2 py-1 text-right">
                              <button aria-label={`Subir ${item.label}`} className="px-1 text-slate-500 disabled:opacity-30" disabled={index === 0} onClick={() => moveItem(item, -1)} type="button">↑</button>
                              <button aria-label={`Descer ${item.label}`} className="px-1 text-slate-500 disabled:opacity-30" disabled={index === current.items.length - 1} onClick={() => moveItem(item, 1)} type="button">↓</button>
                              <button aria-label={`Excluir ${item.label}`} className="px-1 text-slate-400 hover:text-rose-700" onClick={() => removeItem(item)} type="button">×</button>
                            </td>
                          ) : null}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {module === "adubacao" ? (
                <>
                  <h3 className="mt-5 text-sm font-semibold">Garantias dos materiais (%)</h3>
                  <p className="text-xs text-slate-500">Usadas para calcular os nutrientes aplicados (kg/ha = dose × garantia). Material sem garantia não entra no cálculo.</p>
                  <div className="mt-2 overflow-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-sky-50 text-xs uppercase text-sky-950">
                        <tr><th className="px-2 py-2">Material</th>{nutrientKeys.map((key) => <th className="px-2 py-2 text-right normal-case" key={key}>{key}</th>)}</tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {materials.map((material) => (
                          <tr key={material}>
                            <td className="px-2 py-1">{material}{!current.nutrients[material] ? <span className="ml-2 text-xs text-amber-700">sem garantia</span> : null}</td>
                            {nutrientKeys.map((key) => {
                              const value = current.nutrients[material]?.[key];
                              const percent = value ? Math.round(value * 1e4) / 100 : undefined;
                              return <td className="w-20 px-1 py-0.5 text-right tabular-nums" key={key}>{draft ? <NumberCell label={`${key} de ${material}`} onChange={(next) => setGuarantee(material, key, next)} value={percent} /> : percent ? decimal.format(percent) : ""}</td>;
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : null}
            </section>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
