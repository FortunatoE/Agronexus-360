"use client";

import { useEffect, useMemo, useState } from "react";
import { useUnsavedEdits } from "@/lib/unsaved-edits";
import { ExportBar } from "@/components/export-bar";
import type { SummarySheet } from "@/lib/plot-summary";
import { PlanningLog } from "@/components/planning-log";
import {
  caldaText,
  catalogExportRows,
  cultures,
  groupByActive,
  type AerialCatalog,
  type AerialProduct,
  type Culture,
  type StoredDoc,
} from "@/lib/planning-sheets";

// Catálogo de produtos liberados (ou não) para aplicação aérea, por cultura, com a
// calda indicada; agrupado pelos produtos de mesmo ingrediente ativo.
type Version = { revision: number; size: number; updatedBy: string; updatedAt: string };
type View = "ativo" | "produto";

const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
const select = "rounded-lg border border-slate-300 px-2 py-1.5 text-sm font-normal";
const button = "rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold";
const cell = "w-full min-w-0 rounded border border-slate-300 px-1.5 py-0.5 text-xs";
const plain = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR");

async function api<T>(query: string, body?: object): Promise<T> {
  const response = await fetch(`/api/imports?kind=planejamento${query}`, body
    ? { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    : { credentials: "include" });
  const result = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(result.error || "Não foi possível acessar os produtos aéreos.");
  return result;
}

function Allowed({ value }: { value: boolean | null | undefined }) {
  if (value === true) return <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-bold text-emerald-900">SIM</span>;
  if (value === false) return <span className="rounded bg-rose-50 px-1.5 py-0.5 text-xs font-semibold text-rose-800">NÃO</span>;
  return <span className="text-xs text-slate-400">—</span>;
}

const numberOrNull = (text: string) => {
  const n = Number(text.replace(",", "."));
  return text.trim() === "" || !Number.isFinite(n) || n < 0 ? null : n;
};

async function exportCatalog(catalog: AerialCatalog) {
  const XLSX = await import("xlsx");
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(catalogExportRows(catalog)), "Produtos");
  const groups = groupByActive(catalog.products).map((group) => ({
    "INGREDIENTE ATIVO": group.active || "(sem ingrediente ativo)",
    PRODUTOS: group.products.map((p) => p.name).join(", "),
    CLASSE: group.classes.join(", "),
    ...Object.fromEntries(cultures.map((culture) => [culture, group.allowed[culture] ? "SIM" : "NÃO"])),
    "VOLUME DE CALDA L/ha": caldaText(group.caldaMin, group.caldaMax),
  }));
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(groups), "Por ingrediente ativo");
  XLSX.writeFile(book, "produtos-aplicacao-aerea.xlsx");
}

// Produto cadastrado para sugerir ao digitar o nome: vem do próprio catálogo e da base de Dimensões.
export type RegisteredProduct = { name: string; active: string; className: string; formulation: string };
const formulationCodes = new Set(["SC", "EC", "WG", "WDG", "WP", "SL", "SP", "SG", "CS", "ZC", "OD", "EW", "ME", "SE", "FS", "GR", "DC", "OL", "CE", "SA", "PM", "PS", "GD", "DF", "EO", "SU", "TB", "UL", "WS", "LS", "SPS"]);
// Lê a formulação no nome do material (ex.: "ACTARA 250 WG" → WG).
export function formulationFromName(name: string) {
  const tokens = name.toUpperCase().split(/[^A-Z]+/).filter(Boolean).reverse();
  return tokens.find((token) => formulationCodes.has(token)) || "";
}

const yesNo = (value: boolean | null | undefined) => (value === true ? "SIM" : value === false ? "NÃO" : "—");
const byName = (a: AerialProduct, b: AerialProduct) => a.name.localeCompare(b.name, "pt-BR");

function activeSheet(products: AerialProduct[]): SummarySheet {
  const groups = groupByActive(products);
  return {
    title: "Por ingrediente ativo",
    note: "SIM: ao menos um produto do grupo é liberado para a cultura. Calda do menor ao maior volume entre eles.",
    columns: ["Ingrediente ativo", "Produtos", "Classe", ...cultures, "Calda (L/ha)"],
    kinds: ["text", "text", "text", ...cultures.map(() => "text" as const), "text"],
    rows: groups.map((group) => [
      group.active || "Sem ingrediente ativo",
      group.products.map((p) => p.name).join(", "),
      group.classes.join(", "),
      ...cultures.map((item) => (group.allowed[item] ? "SIM" : group.products.some((p) => p.cultures[item] === false) ? "NÃO" : "—")),
      caldaText(group.caldaMin, group.caldaMax) || "—",
    ]),
  };
}

function productSheet(products: AerialProduct[]): SummarySheet {
  return {
    title: "Por produto",
    columns: ["Produto", "Ingrediente ativo", "Classe", "Form.", ...cultures, "Calda (L/ha)", "Observações"],
    kinds: ["text", "text", "text", "text", ...cultures.map(() => "text" as const), "text", "text"],
    rows: [...products].sort(byName).map((p) => [p.name, p.active || "—", p.className, p.formulation, ...cultures.map((item) => yesNo(p.cultures[item])), caldaText(p.caldaMin, p.caldaMax) || "—", p.notes]),
  };
}

// Uma tabela por cultura só com os produtos liberados — a mais útil para mandar no grupo.
function cultureSheets(products: AerialProduct[], only: "" | Culture): SummarySheet[] {
  return (only ? [only] : [...cultures]).map((item) => ({
    title: `Liberados para ${item}`,
    columns: ["Produto", "Ingrediente ativo", "Classe", "Calda (L/ha)"],
    kinds: ["text", "text", "text", "text"],
    rows: products.filter((p) => p.cultures[item] === true).sort(byName).map((p) => [p.name, p.active || "—", p.className, caldaText(p.caldaMin, p.caldaMax) || "—"]),
  }));
}

type ShareView = "cultura" | "ativo" | "produto";
const shareViews: [ShareView, string][] = [["cultura", "Liberados por cultura"], ["ativo", "Por ingrediente ativo"], ["produto", "Por produto"]];

// Exporta o catálogo (com os filtros da tela) em imagem, PDF ou Excel para repassar no WhatsApp.
function AerialShare({ culture, filters, onFullExcel, products }: { culture: "" | Culture; filters: string; onFullExcel: () => void; products: AerialProduct[] }) {
  const [views, setViews] = useState<ShareView[]>(["cultura"]);
  const sheets = useMemo(() => [
    ...(views.includes("cultura") ? cultureSheets(products, culture) : []),
    ...(views.includes("ativo") ? [activeSheet(products)] : []),
    ...(views.includes("produto") ? [productSheet(products)] : []),
  ].filter((sheet) => sheet.rows.length), [culture, products, views]);
  const chip = (on: boolean) => `flex min-h-9 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm font-semibold ${on ? "border-emerald-600 bg-emerald-50 text-emerald-900" : "border-slate-300 text-slate-600"}`;
  const title = filters ? `Produtos para aplicação aérea · ${filters}` : "Produtos para aplicação aérea";
  return (
    <section className="space-y-3 rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm" aria-label="Exportar produtos aéreos">
      <div>
        <h3 className="text-sm font-bold text-emerald-950">Exportar produtos aéreos</h3>
        <p className="text-xs text-slate-500">Usa os filtros da tabela abaixo{filters ? ` (${filters})` : " (todos os produtos)"}: {products.length} produto(s).</p>
      </div>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-1 text-xs font-semibold uppercase text-slate-500">Visões (uma ou mais)</legend>
        {shareViews.map(([key, label]) => (
          <label className={chip(views.includes(key))} key={key}>
            <input checked={views.includes(key)} className="accent-emerald-700" onChange={() => setViews(views.includes(key) ? views.filter((item) => item !== key) : [...views, key])} type="checkbox" />
            {label}
          </label>
        ))}
      </fieldset>
      {!products.length ? <p className="rounded-lg border border-dashed border-slate-300 p-3 text-sm text-slate-500">Nenhum produto com os filtros atuais.</p> : null}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
        <ExportBar label={`Baixar ${sheets.length} tabela(s)`} sheets={sheets} title={title} />
        <button className="min-h-9 text-sm font-semibold text-slate-600 underline" onClick={onFullExcel} type="button">Planilha completa (Excel)</button>
      </div>
    </section>
  );
}

export function AerialProductsView({ isAdmin, registry = [] }: { isAdmin: boolean; registry?: RegisteredProduct[] }) {
  const [doc, setDoc] = useState<StoredDoc<AerialCatalog> | null | undefined>(undefined);
  const [draft, setDraft] = useState<StoredDoc<AerialCatalog> | null>(null);
  // Cancelar e trocar de tela perguntam antes de descartar uma edição com alterações.
  const { confirmDiscard } = useUnsavedEdits(draft, doc);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [view, setView] = useState<View>("ativo");
  const [search, setSearch] = useState("");
  const [className, setClassName] = useState("");
  const [culture, setCulture] = useState<"" | Culture>("");
  const [open, setOpen] = useState<Set<string>>(new Set());

  useEffect(() => {
    let alive = true;
    api<{ doc: StoredDoc<AerialCatalog> | null }>("&doc=aereos")
      .then((result) => alive && setDoc(result.doc))
      .catch((reason) => alive && setError(reason instanceof Error ? reason.message : "Falha ao carregar."));
    return () => {
      alive = false;
    };
  }, []);

  const current = draft || doc;
  const products = current?.products || [];
  const classes = [...new Set(products.map((p) => p.className).filter(Boolean))].sort();
  const term = plain(search.trim());
  const shown = products.filter((p) =>
    (!className || p.className === className) && (!culture || p.cultures[culture] === true) &&
    (!term || plain([p.name, p.active, p.className, p.formulation, p.notes].join(" ")).includes(term)));
  const groups = groupByActive(shown);
  const actives = [...new Set(products.map((p) => p.active).filter(Boolean))].sort();
  const withoutActive = products.filter((p) => !p.active).length;
  const sharedActive = groupByActive(products).filter((group) => group.active && group.products.length > 1).length;

  async function save() {
    if (!draft) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ revision: number; size: number }>("", { action: "save", doc: "aereos", payload: draft, baseRevision: draft.revision });
      setDoc((await api<{ doc: StoredDoc<AerialCatalog> | null }>("&doc=aereos")).doc);
      setDraft(null);
      setVersions(null);
      setNotice(`Catálogo salvo (versão ${result.revision}): ${result.size} produto(s).`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao salvar.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleVersions() {
    if (versions) return setVersions(null);
    try {
      setVersions((await api<{ versions: Version[] }>("&doc=aereos&history=1")).versions);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao carregar versões.");
    }
  }

  async function restore(revision: number) {
    if (!doc) return;
    try {
      const result = await api<{ doc: AerialCatalog }>(`&doc=aereos&version=${revision}`);
      setDraft({ ...doc, ...result.doc, revision: doc.revision, updatedBy: doc.updatedBy, updatedAt: doc.updatedAt });
      setVersions(null);
      setNotice(`Versão ${revision} aberta para edição. Confira e salve para torná-la a atual.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao abrir a versão.");
    }
  }

  // Sugestões: produtos do catálogo primeiro (já têm formulação), depois os da base de Dimensões.
  const suggestions = useMemo(() => {
    const byKey = new Map<string, RegisteredProduct>();
    for (const p of doc?.products || []) if (p.name.trim()) byKey.set(plain(p.name.trim()), { name: p.name.trim(), active: p.active, className: p.className, formulation: p.formulation });
    for (const item of registry) {
      const key = plain(item.name.trim());
      if (!key) continue;
      const known = byKey.get(key);
      if (!known) byKey.set(key, { ...item, name: item.name.trim(), formulation: item.formulation || formulationFromName(item.name) });
      else byKey.set(key, { ...known, active: known.active || item.active, className: known.className || item.className });
    }
    return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }, [doc, registry]);
  // Ao escolher um produto cadastrado, preenche ingrediente ativo, classe e formulação que estiverem vazios.
  const setName = (p: AerialProduct, name: string) => {
    const match = suggestions.find((item) => plain(item.name) === plain(name.trim()));
    setProduct(p.id, {
      name,
      ...(match && !p.active ? { active: match.active } : {}),
      ...(match && !p.className ? { className: match.className.toUpperCase() } : {}),
      ...(match && !p.formulation ? { formulation: match.formulation.toUpperCase() } : {}),
    });
  };
  const setProduct = (id: string, changes: Partial<AerialProduct>) => draft && setDraft({ ...draft, products: draft.products.map((p) => (p.id === id ? { ...p, ...changes } : p)) });
  const addProduct = () => {
    if (!draft) return;
    const id = `novo-${Date.now()}`;
    setDraft({ ...draft, products: [{ id, name: "", active: "", className: className || "", formulation: "", cultures: {}, caldaMin: null, caldaMax: null, notes: "" }, ...draft.products] });
    setView("produto");
    setSearch("");
  };
  const toggle = (key: string) => {
    const next = new Set(open);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setOpen(next);
  };

  if (doc === undefined && !error) return <p className="text-sm text-slate-500">Carregando…</p>;

  const productRow = (p: AerialProduct, nested = false) => (
    <tr className={nested ? "bg-slate-50/70" : undefined} key={p.id}>
      <td className={`px-2 py-1 ${nested ? "pl-6" : ""}`}>{draft ? <input aria-label="Produto" className={cell} list="produtos-cadastrados" onChange={(event) => setName(p, event.target.value)} placeholder="Digite e escolha um produto" value={p.name} /> : <strong className="font-semibold">{p.name}</strong>}</td>
      {view === "produto" ? <td className="px-2 py-1 text-xs">{draft ? <input aria-label={`Ingrediente ativo de ${p.name}`} className={cell} list="ativos" onChange={(event) => setProduct(p.id, { active: event.target.value })} value={p.active} /> : p.active || <span className="text-amber-700">sem ingrediente ativo</span>}</td> : null}
      <td className="px-2 py-1 text-xs">{draft ? <input aria-label={`Classe de ${p.name}`} className={cell} list="classes" onChange={(event) => setProduct(p.id, { className: event.target.value.toUpperCase() })} value={p.className} /> : p.className}</td>
      <td className="px-2 py-1 text-xs">{draft ? <input aria-label={`Formulação de ${p.name}`} className={`${cell} w-14`} onChange={(event) => setProduct(p.id, { formulation: event.target.value.toUpperCase() })} value={p.formulation} /> : p.formulation}</td>
      {cultures.map((item) => (
        <td className="px-2 py-1 text-center" key={item}>
          {draft ? (
            <select aria-label={`${item} ${p.name}`} className="rounded border border-slate-300 px-1 py-0.5 text-xs" onChange={(event) => setProduct(p.id, { cultures: { ...p.cultures, [item]: event.target.value === "" ? null : event.target.value === "sim" } })} value={p.cultures[item] === true ? "sim" : p.cultures[item] === false ? "nao" : ""}>
              <option value="">—</option>
              <option value="sim">Sim</option>
              <option value="nao">Não</option>
            </select>
          ) : <Allowed value={p.cultures[item]} />}
        </td>
      ))}
      <td className="whitespace-nowrap px-2 py-1 text-right text-xs tabular-nums">
        {draft ? (
          <span className="flex items-center gap-1">
            <input aria-label={`Calda mínima de ${p.name}`} className={`${cell} w-12 text-right`} inputMode="decimal" onChange={(event) => setProduct(p.id, { caldaMin: numberOrNull(event.target.value) })} value={p.caldaMin ?? ""} />a
            <input aria-label={`Calda máxima de ${p.name}`} className={`${cell} w-12 text-right`} inputMode="decimal" onChange={(event) => setProduct(p.id, { caldaMax: numberOrNull(event.target.value) })} value={p.caldaMax ?? ""} />
          </span>
        ) : caldaText(p.caldaMin, p.caldaMax) || <span className="text-slate-400">—</span>}
      </td>
      <td className="px-2 py-1 text-xs text-slate-600">{draft ? <input aria-label={`Observações de ${p.name}`} className={cell} onChange={(event) => setProduct(p.id, { notes: event.target.value })} value={p.notes} /> : p.notes}</td>
      {draft ? <td className="px-1"><button aria-label={`Excluir ${p.name}`} className="px-1 text-slate-400 hover:text-rose-700" onClick={() => setDraft({ ...draft, products: draft.products.filter((other) => other.id !== p.id) })} type="button">×</button></td> : null}
    </tr>
  );
  const head = (
    <tr>
      <th className="px-2 py-2">Produto</th>
      {view === "produto" ? <th className="px-2 py-2">Ingrediente ativo</th> : null}
      <th className="px-2 py-2">Classe</th>
      <th className="px-2 py-2">Form.</th>
      {cultures.map((item) => <th className="px-2 py-2 text-center" key={item}>{item}</th>)}
      <th className="px-2 py-2 text-right">Calda (L/ha)</th>
      <th className="px-2 py-2">Observações</th>
      {draft ? <th /> : null}
    </tr>
  );

  return (
    <section className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-3xl text-sm text-slate-600">
            <p>Produtos que podem (ou não) ser indicados em receitas de aplicação aérea, por cultura, com o volume de calda recomendado. Produtos com o mesmo ingrediente ativo aparecem juntos, para achar alternativas liberadas.</p>
            {doc ? <p className="mt-1 text-xs text-slate-500">{doc.products.length} produtos · {sharedActive} ingrediente(s) ativo(s) com mais de um produto{withoutActive ? ` · ${withoutActive} sem ingrediente ativo` : ""} · versão {doc.revision} · {doc.updatedBy}{doc.updatedAt ? ` em ${dateTime.format(new Date(doc.updatedAt))}` : ""}</p> : null}
          </div>
          <div className="flex flex-wrap gap-2">
            {current ? <button aria-expanded={showShare} className={button} onClick={() => setShowShare(!showShare)} type="button">{showShare ? "Fechar exportar" : "Exportar / WhatsApp"}</button> : null}
            {doc ? <button aria-expanded={Boolean(versions)} className={button} onClick={() => void toggleVersions()} type="button">{versions ? "Ocultar versões" : "Versões"}</button> : null}
            <button aria-expanded={showLog} className={button} onClick={() => setShowLog(!showLog)} type="button">Histórico de alterações</button>
            {isAdmin && doc && !draft ? <button className="rounded-xl bg-emerald-800 px-4 py-2 text-sm font-bold text-white" onClick={() => { setDraft(structuredClone(doc)); setNotice(""); }} type="button">Editar</button> : null}
            {draft ? (
              <>
                <button className="rounded-xl border border-emerald-700 px-4 py-2 text-sm font-bold text-emerald-800" onClick={addProduct} type="button">+ Produto</button>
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
                <span><strong>Versão {version.revision}</strong> · {version.updatedBy} · {dateTime.format(new Date(version.updatedAt))} · {version.size} produto(s){version.revision === doc?.revision ? <span className="ml-1 text-xs text-emerald-800">(atual)</span> : null}</span>
                {isAdmin && version.revision !== doc?.revision ? <button className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold" onClick={() => void restore(version.revision)} type="button">Restaurar (abre a edição)</button> : null}
              </li>
            ))}
          </ul>
        ) : null}
      </section>
      {showShare && current ? (
        <AerialShare
          culture={culture}
          filters={[className && `classe ${className}`, culture && `liberados para ${culture}`, search.trim() && `busca "${search.trim()}"`].filter(Boolean).join(" · ")}
          onFullExcel={() => void exportCatalog(current)}
          products={shown}
        />
      ) : null}
      {showLog ? <PlanningLog initialSource="planejamento" onClose={() => setShowLog(false)} /> : null}

      {doc === null ? <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">O catálogo de produtos aéreos ainda não foi carregado.</section> : null}

      {current ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <datalist id="ativos">{actives.map((item) => <option key={item} value={item} />)}</datalist>
          <datalist id="produtos-cadastrados">{draft ? suggestions.map((item) => <option key={item.name} value={item.name}>{[item.active, item.className, item.formulation].filter(Boolean).join(" · ")}</option>) : null}</datalist>
          <datalist id="classes">{classes.map((item) => <option key={item} value={item} />)}</datalist>
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex gap-1 pb-0.5" role="tablist" aria-label="Agrupamento">
              {([["ativo", "Por ingrediente ativo"], ["produto", "Por produto"]] as [View, string][]).map(([key, label]) => (
                <button aria-selected={view === key} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${view === key ? "bg-emerald-800 text-white" : "border border-slate-300"}`} key={key} onClick={() => setView(key)} role="tab" type="button">{label}</button>
              ))}
            </div>
            <label className="grid gap-1 text-xs font-semibold">Classe<select className={select} onChange={(event) => setClassName(event.target.value)} value={className}><option value="">Todas</option>{classes.map((item) => <option key={item}>{item}</option>)}</select></label>
            <label className="grid gap-1 text-xs font-semibold">Liberado para<select className={select} onChange={(event) => setCulture(event.target.value as "" | Culture)} value={culture}><option value="">Qualquer cultura</option>{cultures.map((item) => <option key={item}>{item}</option>)}</select></label>
            <label className="grid gap-1 text-xs font-semibold">Buscar<input className={select} onChange={(event) => setSearch(event.target.value)} placeholder="Produto, ingrediente ativo…" value={search} /></label>
            <span className="ml-auto pb-2 text-xs text-slate-500">{shown.length} produto(s){view === "ativo" ? ` · ${groups.length} ingrediente(s) ativo(s)` : ""}</span>
          </div>
          <div className="mt-3 max-h-[72vh] overflow-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 bg-slate-100 text-xs uppercase text-slate-600">{head}</thead>
              <tbody className="divide-y divide-slate-100">
                {view === "produto"
                  ? shown.map((p) => productRow(p))
                  : groups.map((group) => {
                      const expanded = open.has(group.key) || Boolean(term) || Boolean(draft);
                      return (
                        <GroupRows key={group.key}>
                          <tr className="bg-emerald-50/60">
                            <td className="px-2 py-1.5" colSpan={3}>
                              <button aria-expanded={expanded} className="flex items-center gap-2 text-left" onClick={() => toggle(group.key)} type="button">
                                <span className="w-3 text-slate-500">{expanded ? "▾" : "▸"}</span>
                                <span className="font-semibold text-emerald-950">{group.active || "Sem ingrediente ativo informado"}</span>
                                <span className="text-xs text-slate-500">{group.products.length} produto(s){group.classes.length ? ` · ${group.classes.join(", ")}` : ""}</span>
                              </button>
                            </td>
                            {cultures.map((item) => <td className="px-2 py-1.5 text-center" key={item}><Allowed value={group.allowed[item] ? true : group.products.some((p) => p.cultures[item] === false) ? false : null} /></td>)}
                            <td className="whitespace-nowrap px-2 py-1.5 text-right text-xs tabular-nums">{caldaText(group.caldaMin, group.caldaMax)}</td>
                            <td colSpan={draft ? 2 : 1} />
                          </tr>
                          {expanded ? group.products.map((p) => productRow(p, true)) : null}
                        </GroupRows>
                      );
                    })}
              </tbody>
            </table>
          </div>
          {view === "ativo" ? <p className="mt-2 text-xs text-slate-500">Na linha do ingrediente ativo, SIM indica que ao menos um produto do grupo é liberado para a cultura; a calda vai do menor ao maior volume indicado entre eles.</p> : null}
        </section>
      ) : null}
    </section>
  );
}

function GroupRows({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
