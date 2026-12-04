"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useUnsavedEdits } from "@/lib/unsaved-edits";
import { PlanningLog } from "@/components/planning-log";
import { SeedPlanView } from "@/components/seed-plan";
import { cultureSheet, formatCell, seedBESheet, varietySheet, type SummarySheet } from "@/lib/plot-summary";
import { canShareFiles, exportExcel, exportImage, exportPdf, shareImage } from "@/lib/summary-export";
import { analyzeQuotes, closingMetrics, closingSummary, leftoverEstimate, normalizeOwnSeed, normalizePackaging, normalizeSpacing, seedDistribution } from "@/lib/seed-plan";
import {
  commonValue,
  divisionRoot,
  findVariety,
  groupDivisions,
  plotColumns,
  plotExportRows,
  summarize,
  varietyExportRows,
  type BasePlot,
  type BaseVariety,
  type PlotBase,
  type StoredPlotBase,
} from "@/lib/plot-base";

type Version = { revision: number; plots: number; area: number; updatedBy: string; updatedAt: string };
type Tab = "talhoes" | "resumo" | "catalogo" | "sementes";

const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
const shortDate = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "UTC" });
const whole = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const input = "w-full min-w-0 rounded-md border border-slate-300 px-1.5 py-0.5 text-xs";
const hiddenColumnsKey = "agronexus:talhoes:colunas-ocultas";
const seasonTitle: Record<string, string> = { Soja: "Safra", Safrinha: "Safrinha" };
// Cultura da safrinha pelo sistema do talhão: "SOJA + ALGODÃO" → "ALGODÃO"; "CAPIM" fica "CAPIM".
const safrinhaCropOf = (plot: BasePlot) => {
  const parts = plot.system.split("+").map((part) => part.trim()).filter(Boolean);
  return (parts.length > 1 ? parts.slice(1).join(" + ") : parts[0] || "").toLocaleUpperCase("pt-BR");
};
const groupColors: Record<string, string> = { Talhão: "bg-slate-100", Soja: "bg-emerald-100", Safrinha: "bg-amber-100", "Safra anterior": "bg-slate-50" };
const widths: Partial<Record<keyof BasePlot, string>> = { prevSystem: "w-36", soyManejo: "w-40", nucleus: "w-20", farm: "w-32", plot: "w-20", area: "w-16", system: "w-36", soy: "w-48", safrinha: "w-40", prevSoy: "w-44", prevSafrinha: "w-40", varietyBJ: "w-44", plantingDate: "w-28", harvestDate: "w-28" };

async function api<T>(query = "", body?: object): Promise<T> {
  const response = await fetch(`/api/imports?kind=talhoes${query}`, body
    ? { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    : { credentials: "include" });
  const result = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(result.error || "Não foi possível acessar a base de talhões.");
  return result;
}

const numberOrNull = (value: string) => {
  if (value.trim() === "") return null;
  const n = Number(value.replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const yesNo = (value: boolean | null) => (value === null ? "—" : value ? "Sim" : "Não");
const cultureOfSystem = (field: "soy" | "safrinha", plot: BasePlot) => (field === "soy" ? "SOJA" : /MILHO/i.test(plot.system) ? "MILHO" : /ALGOD/i.test(plot.system) ? "ALGODÃO" : "");

function display(plot: BasePlot, column: (typeof plotColumns)[number]) {
  const value = plot[column.key];
  if (column.kind === "bool") return yesNo(value as boolean | null);
  if (column.kind === "date") return value ? shortDate.format(new Date(`${value}T00:00:00Z`)) : "—";
  if (column.kind === "number") return value === null || value === undefined ? "—" : decimal.format(value as number);
  return (value as string) || "—";
}

async function exportBase(base: PlotBase) {
  const XLSX = await import("xlsx");
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(plotExportRows(base)), "Talhões");
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(varietyExportRows(base)), "Variedades");
  const summary = (title: string, pick: (plot: BasePlot) => string) => summarize(base.plots, pick).map((item) => ({ [title]: item.label, "Área (ha)": item.area, Talhões: item.plots, Núcleos: item.nuclei.join(", ") }));
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(summary("Soja", (plot) => plot.soy)), "Resumo soja");
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(summary("Safrinha", (plot) => plot.safrinha)), "Resumo safrinha");
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(summary("Sistema", (plot) => plot.system)), "Resumo sistemas");
  // Sementes: distribuição em bags, fechado × falta, cotações e sobras.
  const distribution = seedDistribution(base.plots, base.varieties, normalizeSpacing(base.seedSpacing), normalizePackaging(base.seedPackaging), normalizeOwnSeed(base.seedOwnSeed));
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(distribution.map((row) => ({ Cultura: row.culture, Variedade: row.variety, Núcleo: row.nucleus, "Área (ha)": row.area, "Sem. BE (ha)": row.ownSeedArea, "Sem/m": row.seedsPerMeter ?? "", Bags: row.bags, "Bags a comprar": row.bagsToBuy }))), "Sementes bags");
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(closingSummary(distribution, base.seedClosings ?? [], base.varieties, normalizePackaging(base.seedPackaging)).flatMap((row) => row.nuclei.map((item) => ({ Cultura: row.culture, Variedade: row.variety, Situação: row.status, Núcleo: item.nucleus, "Planejado (bags)": item.plannedBags, "Fechado (bags)": item.closedBags, "Falta fechar": item.missingBags })))), "Sementes fechado x falta");
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(analyzeQuotes(base.seedQuotes ?? [], base.varieties, 0.01, new Date(), null, normalizeSpacing(base.seedSpacing)).map((row) => ({ Variedade: row.variety, Fornecedor: row.supplier, Status: row.status, "Sem/m": row.rate ?? "", Moeda: row.currency === "USD" ? "US$" : "R$", "Valor bag": row.bagPrice ?? "", Frete: row.freight, "Frete/bag": row.freightPerBag ?? "", "Custo bag (R$)": row.totalBag ?? "", "Custo/ha": row.costPerHa ?? "", "1º vencimento": row.dueDate, "Custo hoje (1% a.m.)": row.presentBag ?? "", "Mais barato": row.cheapest ? "SIM" : "", "Compensa mais": row.best ? "SIM" : "", Local: row.pickup, Pendência: row.missing }))), "Sementes cotações");
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet((base.seedClosings ?? []).map((row) => { const metric = closingMetrics(row, base.varieties, normalizeSpacing(base.seedSpacing)); return { Fornecedor: row.supplier, Pedido: row.order, Fazenda: row.farm, Núcleo: row.nucleus, Variedade: row.variety, "Qtd. embalagem": row.bags, Entregue: row.delivered ?? "", "Tipo embalagem (sementes)": row.seedsPerBag, "Valor embalagem": row.bagPrice ?? "", "Valor total": metric.totalValue ?? "", Vencimento: row.dueDate, "Data entrega": row.delivery, Frete: row.freight, "Local carregamento": row.pickup, Vendedor: row.seller, "Contato vendedor": row.sellerPhone, "Sem/m": metric.rate ?? "", "Sem/ha": metric.seedsPerHa ?? "", "Área plantio (ha)": metric.area ?? "", "Ha/embalagem": metric.haPerBag ?? "", "Custo/ha": metric.costPerHa ?? "" }; })), "Sementes fechamentos");
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet((base.seedLeftovers ?? []).map((row) => { const estimate = leftoverEstimate(row, base.varieties, normalizeSpacing(base.seedSpacing), normalizePackaging(base.seedPackaging)); return { Núcleo: row.nucleus, Variedade: row.variety, Kg: row.kg ?? "", "PMS (g)": row.thousandSeedWeight, "Sem/m": estimate.rate ?? "", Hectares: estimate.hectares ?? "", Bags: estimate.bags, Situação: row.status, Observação: row.note }; })), "Sementes sobras");
  XLSX.writeFile(book, `base-talhoes-variedades-${base.season.replace("/", "-")}.xlsx`);
}

export function PlotBaseView({ isAdmin }: { isAdmin: boolean }) {
  const [base, setBase] = useState<StoredPlotBase | null | undefined>(undefined);
  const [draft, setDraft] = useState<StoredPlotBase | null>(null);
  // Cancelar e trocar de tela perguntam antes de descartar uma edição com alterações.
  const { confirmDiscard } = useUnsavedEdits(draft, base);
  const [tab, setTab] = useState<Tab>("talhoes");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [nucleus, setNucleus] = useState("");
  const [farm, setFarm] = useState("");
  const [system, setSystem] = useState("");
  const [search, setSearch] = useState("");
  // Colunas ocultas (guardadas neste navegador); a safra anterior começa oculta.
  const [hidden, setHidden] = useState<Set<keyof BasePlot>>(() => {
    const fallback = new Set(plotColumns.filter((column) => column.group === "Safra anterior").map((column) => column.key));
    if (typeof window === "undefined") return fallback;
    try {
      const saved = JSON.parse(window.localStorage.getItem(hiddenColumnsKey) || "null") as string[] | null;
      return saved ? new Set(saved.filter((key) => plotColumns.some((column) => column.key === key)) as (keyof BasePlot)[]) : fallback;
    } catch {
      return fallback;
    }
  });
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [safrinhaCrop, setSafrinhaCrop] = useState("");
  const [versions, setVersions] = useState<Version[] | null>(null);
  const newPlots = useRef(0);

  useEffect(() => {
    let alive = true;
    api<{ base: StoredPlotBase | null }>()
      .then((result) => alive && setBase(result.base))
      .catch((reason) => alive && setError(reason instanceof Error ? reason.message : "Falha ao carregar."));
    return () => {
      alive = false;
    };
  }, []);

  const current = draft || base;
  const plots = useMemo(() => current?.plots ?? [], [current]);
  const nuclei = [...new Set(plots.map((plot) => plot.nucleus))].sort();
  const farms = [...new Set(plots.filter((plot) => !nucleus || plot.nucleus === nucleus).map((plot) => plot.farm))].sort();
  const systems = [...new Set(plots.map((plot) => plot.system))].sort();
  const term = search.trim().toLocaleLowerCase("pt-BR");
  const visible = plots.filter((plot) =>
    (!nucleus || plot.nucleus === nucleus) && (!farm || plot.farm === farm) && (!system || plot.system === system) &&
    (!term || [plot.plot, plot.farm, plot.soy, plot.safrinha, plot.soyTech, plot.safrinhaTech].join(" ").toLocaleLowerCase("pt-BR").includes(term)));
  const columns = plotColumns.filter((column) => column.key === "plot" || !hidden.has(column.key));
  const groups = groupDivisions(visible);
  const divided = groups.filter((group) => group.plots.length > 1);
  const toggleHidden = (key: keyof BasePlot) => {
    const next = new Set(hidden);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setHidden(next);
    try {
      window.localStorage.setItem(hiddenColumnsKey, JSON.stringify([...next]));
    } catch {
      // armazenamento indisponível: vale só nesta visita
    }
  };
  const resetHidden = (keys: (keyof BasePlot)[]) => {
    setHidden(new Set(keys));
    try {
      window.localStorage.setItem(hiddenColumnsKey, JSON.stringify(keys));
    } catch {
      // armazenamento indisponível
    }
  };
  const toggleExpanded = (root: string) => {
    const next = new Set(expanded);
    if (next.has(root)) next.delete(root);
    else next.add(root);
    setExpanded(next);
  };
  const totalArea = visible.reduce((sum, plot) => sum + plot.area, 0);

  async function reload() {
    const result = await api<{ base: StoredPlotBase | null }>();
    setBase(result.base);
  }

  async function save() {
    if (!draft) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ revision: number; plots: number; area: number }>("", { action: "save", base: draft, baseRevision: draft.revision });
      await reload();
      setDraft(null);
      setVersions(null);
      setNotice(`Base salva (versão ${result.revision}): ${result.plots} talhões, ${whole.format(result.area)} ha.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao salvar.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleVersions() {
    if (versions) return setVersions(null);
    try {
      setVersions((await api<{ versions: Version[] }>("&history=1")).versions);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao carregar versões.");
    }
  }

  async function restore(revision: number) {
    if (!base) return;
    try {
      const result = await api<{ base: PlotBase }>(`&version=${revision}`);
      setDraft({ ...base, ...result.base, revision: base.revision, updatedBy: base.updatedBy, updatedAt: base.updatedAt });
      setVersions(null);
      setNotice(`Versão ${revision} aberta para edição. Confira e salve para torná-la a atual.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao abrir a versão.");
    }
  }

  // Altera um ou mais talhões de uma vez (a linha do talhão dividido altera todas as divisões).
  const setPlots = (ids: string[], changes: Partial<BasePlot>) => draft && setDraft({ ...draft, plots: draft.plots.map((plot) => (ids.includes(plot.id) ? { ...plot, ...changes } : plot)) });
  // Ao escolher uma variedade do catálogo, preenche tecnologia, STS e sementes por metro.
  const chooseVariety = (targets: BasePlot[], field: "soy" | "safrinha", name: string) => {
    if (!draft) return;
    const variety = findVariety(draft.varieties, name);
    const ids = new Set(targets.map((plot) => plot.id));
    setDraft({
      ...draft,
      plots: draft.plots.map((plot) => {
        if (!ids.has(plot.id)) return plot;
        if (field === "soy") return { ...plot, soy: name, ...(variety ? { soyTech: variety.tech || plot.soyTech, sts: variety.sts ?? plot.sts, seedsPerMeter: variety.seedsPerMeter ?? plot.seedsPerMeter } : {}) };
        return { ...plot, safrinha: name, ...(variety ? { safrinhaTech: variety.tech || plot.safrinhaTech, population: variety.seedsPerMeter ?? plot.population } : {}) };
      }),
    });
  };
  const setVariety = (index: number, changes: Partial<BaseVariety>) => draft && setDraft({ ...draft, varieties: draft.varieties.map((variety, i) => (i === index ? { ...variety, ...changes } : variety)) });
  const addPlot = () => {
    if (!draft) return;
    const template = visible.at(-1);
    setDraft({ ...draft, plots: [...draft.plots, { id: `novo-${draft.plots.length}-${(newPlots.current += 1)}`, nucleus: nucleus || template?.nucleus || "", farm: farm || template?.farm || "", plot: "", area: 0, system: template?.system || "", prevSystem: "", prevSoy: "", prevSafrinha: "", prevTech: "", soy: "", soyManejo: "Padrão", soyTech: "", sts: null, seedsPerMeter: null, nucleusBJ: "", varietyBJ: "", plantingDate: "", harvestDate: "", safrinha: "", safrinhaTech: "", population: null, ownSeed: false }] });
    setSearch("");
  };

  // Campo de uma coluna para um talhão ou, na linha do talhão dividido, para todas as divisões juntas.
  // Quando as divisões diferem, o campo fica vazio com "vários"; o que for preenchido vale para todas.
  const editor = (targets: BasePlot[], column: (typeof plotColumns)[number]) => {
    const first = targets[0];
    const whole = targets.length > 1;
    const ids = targets.map((plot) => plot.id);
    const common = whole ? commonValue(targets, column.key) : first[column.key];
    const mixed = common === undefined;
    const label = `${column.label} ${whole ? `${groupRootOf(first)} (todas as divisões)` : first.plot}`;
    const placeholder = mixed ? "vários" : undefined;
    const apply = (changes: Partial<BasePlot>) => setPlots(ids, changes);
    if (column.key === "soy" || column.key === "safrinha") {
      return <input aria-label={label} className={input} list={`variedades-${cultureOfSystem(column.key, first) || "todas"}`} onChange={(event) => chooseVariety(targets, column.key as "soy" | "safrinha", event.target.value)} placeholder={placeholder} value={mixed ? "" : (common as string)} />;
    }
    if (column.kind === "bool") {
      return (
        <select aria-label={label} className={input} onChange={(event) => apply({ [column.key]: event.target.value === "" ? null : event.target.value === "sim" } as Partial<BasePlot>)} value={mixed ? "varios" : common === null ? "" : common ? "sim" : "nao"}>
          {mixed ? <option disabled value="varios">vários</option> : null}
          {column.key === "sts" ? <option value="">—</option> : null}
          <option value="sim">Sim</option>
          <option value="nao">Não</option>
        </select>
      );
    }
    if (column.kind === "date") return <input aria-label={label} className={input} onChange={(event) => apply({ [column.key]: event.target.value } as Partial<BasePlot>)} title={placeholder} type="date" value={mixed ? "" : (common as string)} />;
    if (column.kind === "number") return <input aria-label={label} className={`${input} text-right`} inputMode="decimal" onChange={(event) => apply({ [column.key]: column.key === "area" ? numberOrNull(event.target.value) ?? 0 : numberOrNull(event.target.value) } as Partial<BasePlot>)} placeholder={placeholder} value={mixed || common === null || common === 0 ? "" : String(common).replace(".", ",")} />;
    return <input aria-label={label} className={input} list={column.key === "system" ? "sistemas" : column.key === "nucleus" || column.key === "nucleusBJ" ? "nucleos" : column.key === "soyManejo" ? "manejos-soja" : undefined} onChange={(event) => apply({ [column.key]: event.target.value } as Partial<BasePlot>)} placeholder={placeholder} value={mixed ? "" : (common as string)} />;
  };
  const groupRootOf = (plot: BasePlot) => divisionRoot(plot.plot);
  const cell = (plot: BasePlot, column: (typeof plotColumns)[number]) => (draft ? editor([plot], column) : display(plot, column));

  const summaryCell = (list: BasePlot[], column: (typeof plotColumns)[number]) => {
    if (column.key === "area") return decimal.format(list.reduce((sum, plot) => sum + plot.area, 0));
    const value = commonValue(list, column.key);
    if (value === undefined) return <span className="italic text-slate-400">vários</span>;
    return display({ ...list[0], [column.key]: value } as BasePlot, column);
  };
  const row = (plot: BasePlot, child = false) => (
    <tr className={child ? "bg-slate-50/70" : undefined} key={plot.id}>
      {columns.map((column) => (
        <td className={`${draft ? `${widths[column.key] || "w-16"} px-1 py-0.5` : "whitespace-nowrap px-2 py-1"} ${column.kind === "number" && !draft ? "text-right tabular-nums" : ""} ${column.key === "plot" ? `sticky left-0 z-10 font-semibold ${child ? "bg-slate-50" : "bg-white"}` : ""}`} key={column.key}>
          {column.key === "plot" && child && !draft ? <span className="pl-5 text-slate-400">↳ </span> : null}
          {cell(plot, column)}
        </td>
      ))}
      {draft ? <td className="px-1"><button aria-label={`Remover talhão ${plot.plot}`} className="px-1 text-slate-400 hover:text-rose-700" onClick={() => setDraft({ ...draft, plots: draft.plots.filter((item) => item.id !== plot.id) })} type="button">×</button></td> : null}
    </tr>
  );

  if (base === undefined && !error) return <p className="text-sm text-slate-500">Carregando…</p>;

  return (
    <section className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-3xl text-sm text-slate-600">
            <p>Para cada talhão da safra {current?.season || ""}: sistema, variedade e tecnologia da soja e da safrinha, sementes por metro, datas e população; mais o catálogo de variedades. Editado aqui, com histórico de versões.</p>
            {base ? <p className="mt-1 text-xs text-slate-500">Versão {base.revision} · {base.updatedBy}{base.updatedAt ? ` em ${dateTime.format(new Date(base.updatedAt))}` : ""}</p> : null}
          </div>
          <div className="flex flex-wrap gap-2">
            {current ? <button className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold" onClick={() => void exportBase(current)} type="button">Exportar Excel</button> : null}
            {base ? <button aria-expanded={Boolean(versions)} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold" onClick={() => void toggleVersions()} type="button">{versions ? "Ocultar versões" : "Versões"}</button> : null}
            <button aria-expanded={showLog} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold" onClick={() => setShowLog(!showLog)} type="button">Histórico de alterações</button>
            {isAdmin && base && !draft ? <button className="rounded-xl bg-emerald-800 px-4 py-2 text-sm font-bold text-white" onClick={() => { setDraft(structuredClone(base)); setNotice(""); }} type="button">Editar</button> : null}
            {draft ? (
              <>
                <button className="rounded-xl bg-emerald-800 px-4 py-2 text-sm font-bold text-white disabled:opacity-60" disabled={busy} onClick={() => void save()} type="button">{busy ? "Salvando…" : "Salvar"}</button>
                <button className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold" disabled={busy} onClick={() => { if (!confirmDiscard()) return; setDraft(null); setError(""); }} type="button">Cancelar</button>
              </>
            ) : null}
          </div>
        </div>
        {error ? <p className="mt-3 rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p> : null}
        {notice && !error ? <p className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900" role="status">{notice}</p> : null}
        {draft ? <p className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">Editando. Ao escolher uma variedade do catálogo, tecnologia, STS e sementes por metro são preenchidos. As alterações só valem depois de salvar.</p> : null}
        {versions ? (
          <ul className="mt-3 grid gap-1 rounded-xl border border-slate-200 p-3 text-sm" aria-label="Versões">
            {versions.map((version) => (
              <li className="flex flex-wrap items-center justify-between gap-2" key={version.revision}>
                <span><strong>Versão {version.revision}</strong> · {version.updatedBy} · {dateTime.format(new Date(version.updatedAt))} · {version.plots} talhões · {whole.format(version.area)} ha{version.revision === base?.revision ? <span className="ml-1 text-xs text-emerald-800">(atual)</span> : null}</span>
                {isAdmin && version.revision !== base?.revision ? <button className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold" onClick={() => void restore(version.revision)} type="button">Restaurar (abre a edição)</button> : null}
              </li>
            ))}
          </ul>
        ) : null}
      </section>
      {showLog ? <PlanningLog initialSource="talhoes" onClose={() => setShowLog(false)} /> : null}

      {base === null ? <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">A base de talhões ainda não foi carregada.</section> : null}

      {current ? (
        <>
          <datalist id="sistemas">{systems.map((item) => <option key={item} value={item} />)}</datalist>
          <datalist id="nucleos">{nuclei.map((item) => <option key={item} value={item} />)}</datalist>
          <datalist id="manejos-soja">{["Padrão", "Regenerativo", "Aphelenchoides", "Aphelenchoides + Regenerativo"].map((item) => <option key={item} value={item} />)}</datalist>
          {["SOJA", "ALGODÃO", "MILHO", "todas"].map((culture) => (
            <datalist id={`variedades-${culture}`} key={culture}>
              {current.varieties.filter((variety) => culture === "todas" || variety.culture === culture).map((variety) => <option key={variety.name} value={variety.name}>{[variety.tech, variety.seedsPerMeter ? `${variety.seedsPerMeter} sem/m` : ""].filter(Boolean).join(" · ")}</option>)}
            </datalist>
          ))}

          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Visão">
            {([["talhoes", `Talhões (${groupDivisions(plots).length})`], ["resumo", "Resumo"], ["catalogo", `Catálogo de variedades (${current.varieties.length})`], ["sementes", "Sementes"]] as [Tab, string][]).map(([key, label]) => (
              <button aria-selected={tab === key} className={`rounded-xl px-4 py-2 text-sm font-bold ${tab === key ? "bg-emerald-800 text-white" : "border border-slate-300 bg-white text-slate-700"}`} key={key} onClick={() => setTab(key)} role="tab" type="button">{label}</button>
            ))}
          </div>

          {tab === "talhoes" ? (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-end gap-2">
                <label className="grid gap-1 text-xs font-semibold">Núcleo<select className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm font-normal" onChange={(event) => { setNucleus(event.target.value); setFarm(""); }} value={nucleus}><option value="">Todos</option>{nuclei.map((item) => <option key={item}>{item}</option>)}</select></label>
                <label className="grid gap-1 text-xs font-semibold">Fazenda<select className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm font-normal" onChange={(event) => setFarm(event.target.value)} value={farm}><option value="">Todas</option>{farms.map((item) => <option key={item}>{item}</option>)}</select></label>
                <label className="grid gap-1 text-xs font-semibold">Sistema<select className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm font-normal" onChange={(event) => setSystem(event.target.value)} value={system}><option value="">Todos</option>{systems.map((item) => <option key={item}>{item}</option>)}</select></label>
                <label className="grid gap-1 text-xs font-semibold">Buscar<input className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm font-normal" onChange={(event) => setSearch(event.target.value)} placeholder="Talhão, variedade, tecnologia" value={search} /></label>
                <details className="relative pb-1">
                  <summary className="cursor-pointer list-none rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold">Colunas{hidden.size ? ` (${hidden.size} ocultas)` : ""}</summary>
                  <div className="absolute z-30 mt-1 w-[520px] max-w-[85vw] rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
                    <div className="grid gap-3 sm:grid-cols-2">
                      {[...new Set(plotColumns.map((column) => column.group))].map((group) => (
                        <fieldset key={group}>
                          <legend className="text-xs font-bold uppercase text-slate-500">{seasonTitle[group] ? `${seasonTitle[group]} ${current.season}` : group}</legend>
                          {plotColumns.filter((column) => column.group === group).map((column) => (
                            <label className="flex items-center gap-1.5 py-0.5 text-sm" key={column.key}>
                              <input checked={column.key === "plot" || !hidden.has(column.key)} disabled={column.key === "plot"} onChange={() => toggleHidden(column.key)} type="checkbox" />
                              {column.label}
                            </label>
                          ))}
                        </fieldset>
                      ))}
                    </div>
                    <div className="mt-2 flex gap-2 border-t border-slate-100 pt-2">
                      <button className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold" onClick={() => resetHidden([])} type="button">Mostrar todas</button>
                      <button className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold" onClick={() => resetHidden(plotColumns.filter((column) => column.group === "Safra anterior").map((column) => column.key))} type="button">Padrão</button>
                    </div>
                  </div>
                </details>
                {divided.length ? (
                  <button className="mb-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold" onClick={() => setExpanded(expanded.size ? new Set() : new Set(divided.map((group) => group.root)))} type="button">
                    {expanded.size ? "Recolher divisões" : "Abrir todas as divisões"}
                  </button>
                ) : null}
                <span className="ml-auto pb-1.5 text-sm text-slate-600">{groups.length} talhões · {visible.length} registros{divided.length ? ` (${divided.length} divididos)` : ""} · {whole.format(totalArea)} ha</span>
              </div>
              {draft && divided.length ? <p className="mt-2 text-xs text-slate-600">Na linha de um talhão dividido, o que você preencher vale para todas as divisões; “vários” indica valores diferentes entre elas. Para diferenciar, abra as divisões e edite cada uma.</p> : null}
              <div className="mt-3 max-h-[640px] overflow-auto rounded-xl border border-slate-200">
                <table className="text-xs">
                  <thead className="sticky top-0 z-20 text-[11px] uppercase text-slate-600">
                    <tr>
                      {/* Um título por sequência de colunas do mesmo grupo, na ordem em que aparecem. */}
                      {columns.reduce<{ group: string; span: number }[]>((runs, column) => {
                        const last = runs.at(-1);
                        if (last && last.group === column.group) last.span += 1;
                        else runs.push({ group: column.group, span: 1 });
                        return runs;
                      }, []).map((run, index) => (
                        <th className={`border-b border-slate-200 px-2 py-1 text-left font-bold ${groupColors[run.group]}`} colSpan={run.span} key={`${run.group}-${index}`}>{seasonTitle[run.group] ? `${seasonTitle[run.group]} ${current.season}` : run.group}</th>
                      ))}
                      {draft ? <th className="bg-white" /> : null}
                    </tr>
                    <tr>
                      {columns.map((column) => (
                        <th className={`whitespace-nowrap px-2 py-1.5 text-left font-semibold ${groupColors[column.group]} ${column.key === "plot" ? "sticky left-0 z-10" : ""}`} key={column.key}>{column.label}</th>
                      ))}
                      {draft ? <th className="bg-white" /> : null}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {groups.map((group) => {
                      if (group.plots.length === 1) return row(group.plots[0]);
                      const open = expanded.has(group.root);
                      return [
                        <tr className="bg-emerald-50/40" key={`grupo-${group.root}`} title={draft ? "O que for preenchido nesta linha vale para todas as divisões" : undefined}>
                          {columns.map((column) => (
                            <td className={`${draft && column.key !== "plot" && column.key !== "area" ? `${widths[column.key] || "w-16"} px-1 py-0.5` : "whitespace-nowrap px-2 py-1"} ${column.kind === "number" ? "text-right tabular-nums" : ""} ${column.key === "plot" ? "sticky left-0 z-10 bg-emerald-50 font-semibold" : ""}`} key={column.key}>
                              {column.key === "plot" ? (
                                <button aria-expanded={open} aria-label={`${open ? "Ocultar" : "Ver"} divisões de ${group.root}`} className="inline-flex items-center gap-1.5 text-left" onClick={() => toggleExpanded(group.root)} type="button">
                                  <span className="grid h-4 w-4 place-items-center rounded border border-emerald-700 text-[11px] leading-none text-emerald-800">{open ? "−" : "+"}</span>
                                  {group.root}
                                  <span className="text-[10px] font-normal text-slate-500">{group.plots.length} divisões</span>
                                </button>
                              ) : draft && column.key !== "area" ? editor(group.plots, column) : summaryCell(group.plots, column)}
                            </td>
                          ))}
                          {draft ? <td className="bg-emerald-50/40" /> : null}
                        </tr>,
                        ...(open ? group.plots.map((plot) => row(plot, true)) : []),
                      ];
                    })}
                  </tbody>
                </table>
              </div>
              {draft ? <button className="mt-2 rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold" onClick={addPlot} type="button">+ Talhão</button> : null}
            </section>
          ) : null}

          {tab === "resumo" ? (
            <SummaryPanel plots={plots} safrinhaCrop={safrinhaCrop} season={current.season} setSafrinhaCrop={setSafrinhaCrop} />
          ) : null}

          {tab === "catalogo" ? (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs text-slate-500">Para algodão a coluna “Sem/m (ou pop.)” é sementes por metro; para milho, população por hectare. Usado para preencher os talhões ao escolher a variedade.</p>
              <div className="mt-2 max-h-[640px] overflow-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[820px] text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-600">
                    <tr>{["Variedade (padrão BE)", "Padrão BJ", "Cultura", "Tecnologia", "Sem/m (ou pop.)", "STS", "Ciclo (dias)", "Área na safra"].map((head) => <th className="px-2 py-2 text-left font-semibold" key={head}>{head}</th>)}{draft ? <th /> : null}</tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {current.varieties.map((variety, index) => {
                      const used = plots.filter((plot) => findVariety([variety], plot.soy) || findVariety([variety], plot.safrinha)).reduce((sum, plot) => sum + plot.area, 0);
                      return (
                        <tr key={`${variety.name}-${index}`}>
                          {draft ? (
                            <>
                              <td className="px-1 py-0.5"><input aria-label="Variedade" className={input} onChange={(event) => setVariety(index, { name: event.target.value })} value={variety.name} /></td>
                              <td className="px-1 py-0.5"><input aria-label="Padrão BJ" className={input} onChange={(event) => setVariety(index, { nameBJ: event.target.value })} value={variety.nameBJ} /></td>
                              <td className="px-1 py-0.5"><select aria-label="Cultura" className={input} onChange={(event) => setVariety(index, { culture: event.target.value })} value={variety.culture}>{["SOJA", "ALGODÃO", "MILHO", variety.culture].filter((v, i, list) => v && list.indexOf(v) === i).map((item) => <option key={item}>{item}</option>)}</select></td>
                              <td className="px-1 py-0.5"><input aria-label="Tecnologia" className={input} onChange={(event) => setVariety(index, { tech: event.target.value })} value={variety.tech} /></td>
                              <td className="px-1 py-0.5"><input aria-label="Sementes por metro" className={`${input} text-right`} inputMode="decimal" onChange={(event) => setVariety(index, { seedsPerMeter: numberOrNull(event.target.value) })} value={variety.seedsPerMeter === null ? "" : String(variety.seedsPerMeter).replace(".", ",")} /></td>
                              <td className="px-1 py-0.5"><select aria-label="STS" className={input} onChange={(event) => setVariety(index, { sts: event.target.value === "" ? null : event.target.value === "sim" })} value={variety.sts === null ? "" : variety.sts ? "sim" : "nao"}><option value="">—</option><option value="sim">Sim</option><option value="nao">Não</option></select></td>
                              <td className="px-1 py-0.5"><input aria-label="Ciclo" className={`${input} text-right`} inputMode="numeric" onChange={(event) => setVariety(index, { cycle: numberOrNull(event.target.value) })} value={variety.cycle ?? ""} /></td>
                            </>
                          ) : (
                            <>
                              <td className="px-2 py-1 font-medium">{variety.name}</td>
                              <td className="px-2 py-1">{variety.nameBJ || "—"}</td>
                              <td className="px-2 py-1">{variety.culture}</td>
                              <td className="px-2 py-1">{variety.tech || "—"}</td>
                              <td className="px-2 py-1 tabular-nums">{variety.seedsPerMeter === null ? "—" : decimal.format(variety.seedsPerMeter)}</td>
                              <td className="px-2 py-1">{yesNo(variety.sts)}</td>
                              <td className="px-2 py-1 tabular-nums">{variety.cycle ?? "—"}</td>
                            </>
                          )}
                          <td className="px-2 py-1 tabular-nums text-slate-600">{used ? `${whole.format(used)} ha` : "—"}</td>
                          {draft ? <td className="px-1"><button aria-label={`Remover ${variety.name}`} className="px-1 text-slate-400 hover:text-rose-700" onClick={() => setDraft({ ...draft, varieties: draft.varieties.filter((_, i) => i !== index) })} type="button">×</button></td> : null}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {draft ? <button className="mt-2 rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold" onClick={() => setDraft({ ...draft, varieties: [...draft.varieties, { name: "", nameBJ: "", culture: "SOJA", tech: "", seedsPerMeter: null, sts: null, cycle: null }] })} type="button">+ Variedade</button> : null}
            </section>
          ) : null}

          {tab === "sementes" ? <SeedPlanView base={current} editing={Boolean(draft)} onChange={(changes) => draft && setDraft({ ...draft, ...changes })} /> : null}
        </>
      ) : null}
    </section>
  );
}

type SummaryView = "soja" | "safrinha" | "cultura" | "sembe";
const summaryViews: [SummaryView, string][] = [["soja", "Soja"], ["safrinha", "Safrinha"], ["cultura", "Cultura"], ["sembe", "SEM. BE do algodão"]];

// Resumo: escolhe uma ou mais visões e baixa em Excel, PDF ou imagem (para repassar no WhatsApp).
function SummaryPanel({ plots, safrinhaCrop, season, setSafrinhaCrop }: { plots: BasePlot[]; safrinhaCrop: string; season: string; setSafrinhaCrop: (crop: string) => void }) {
  const [views, setViews] = useState<SummaryView[]>(["soja", "safrinha", "cultura"]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const crops = useMemo(() => [...new Set(plots.map(safrinhaCropOf))].filter(Boolean).sort(), [plots]);
  const sheets = useMemo(() => {
    const safrinhaPlots = safrinhaCrop ? plots.filter((plot) => safrinhaCropOf(plot) === safrinhaCrop) : plots;
    const build: Record<SummaryView, () => SummarySheet> = {
      soja: () => varietySheet(`Soja ${season}`, plots, (plot) => plot.soy, (plot) => plot.soyTech),
      safrinha: () => varietySheet(`Safrinha ${season}${safrinhaCrop ? ` · ${safrinhaCrop}` : ""}`, safrinhaPlots, (plot) => plot.safrinha, (plot) => plot.safrinhaTech),
      cultura: () => cultureSheet(plots),
      sembe: () => seedBESheet(plots),
    };
    return summaryViews.filter(([key]) => views.includes(key)).map(([key]) => build[key]());
  }, [plots, safrinhaCrop, season, views]);
  const title = `Resumo talhões e variedades · ${season}`;
  const toggle = (key: SummaryView) => setViews((list) => (list.includes(key) ? list.filter((item) => item !== key) : [...list, key]));
  const run = async (label: string, action: () => Promise<void>) => {
    setBusy(label);
    setError("");
    try { await action(); } catch (failure) { if ((failure as Error)?.name !== "AbortError") setError((failure as Error)?.message || "Não foi possível exportar."); } finally { setBusy(""); }
  };
  const share = canShareFiles();
  const exportButton = "min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50";
  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <fieldset className="flex flex-wrap items-center gap-2">
          <legend className="mb-1 text-xs font-semibold uppercase text-slate-500">Visões (escolha uma ou mais)</legend>
          {summaryViews.map(([key, label]) => (
            <label className={`flex min-h-9 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm font-semibold ${views.includes(key) ? "border-emerald-600 bg-emerald-50 text-emerald-900" : "border-slate-300 text-slate-600"}`} key={key}>
              <input checked={views.includes(key)} className="accent-emerald-700" onChange={() => toggle(key)} type="checkbox" />
              {label}
            </label>
          ))}
          {views.includes("safrinha") ? (
            <label className="ml-auto flex items-center gap-1.5 text-xs text-slate-600">
              Cultura da safrinha
              <select className="min-h-8 rounded-md border border-slate-300 px-1.5" onChange={(event) => setSafrinhaCrop(event.target.value)} value={safrinhaCrop}>
                <option value="">Todas</option>
                {crops.map((crop) => <option key={crop}>{crop}</option>)}
              </select>
            </label>
          ) : null}
        </fieldset>
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          <span className="text-xs font-semibold uppercase text-slate-500">Baixar as visões marcadas</span>
          {share ? <button className="min-h-9 rounded-lg bg-emerald-700 px-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50" disabled={!sheets.length || Boolean(busy)} onClick={() => run("share", () => shareImage(title, sheets))} type="button">{busy === "share" ? "Gerando…" : "Compartilhar (WhatsApp)"}</button> : null}
          <button className={exportButton} disabled={!sheets.length || Boolean(busy)} onClick={() => run("png", () => exportImage(title, sheets))} type="button">{busy === "png" ? "Gerando…" : "Imagem"}</button>
          <button className={exportButton} disabled={!sheets.length || Boolean(busy)} onClick={() => run("pdf", () => exportPdf(title, sheets))} type="button">{busy === "pdf" ? "Gerando…" : "PDF"}</button>
          <button className={exportButton} disabled={!sheets.length || Boolean(busy)} onClick={() => run("xlsx", () => exportExcel(title, sheets))} type="button">{busy === "xlsx" ? "Gerando…" : "Excel"}</button>
          {error ? <span className="text-sm text-rose-700" role="alert">{error}</span> : null}
        </div>
      </div>
      {sheets.length ? sheets.map((sheet) => <SheetTable key={sheet.title} sheet={sheet} />) : <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Marque ao menos uma visão para ver e baixar.</p>}
    </div>
  );
}

function SheetTable({ sheet }: { sheet: SummarySheet }) {
  const right = (index: number) => sheet.kinds[index] !== "text";
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h3 className="text-sm font-semibold">{sheet.title}</h3>
      {sheet.note ? <p className="mt-0.5 text-xs text-slate-500">{sheet.note}</p> : null}
      {sheet.rows.length ? (
        <div className="mt-2 overflow-auto">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase text-slate-500">
              <tr>{sheet.columns.map((column, index) => <th className={`whitespace-nowrap px-2 py-1 ${right(index) ? "text-right" : "text-left"} ${index === 0 ? "sticky left-0 bg-white pl-0" : ""}`} key={column}>{column}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sheet.rows.map((row, rowIndex) => (
                <tr key={`${row[0]}-${rowIndex}`}>
                  {row.map((value, index) => <td className={`px-2 py-1 ${right(index) ? "text-right tabular-nums" : ""} ${index === 0 ? "sticky left-0 bg-white pl-0 font-medium" : ""} ${value === 0 && sheet.kinds[index] === "ha" ? "text-slate-300" : ""}`} key={index}>{formatCell(value, sheet.kinds[index])}</td>)}
                </tr>
              ))}
            </tbody>
            {sheet.total ? (
              <tfoot className="border-t-2 border-slate-200 font-semibold">
                <tr>{sheet.total.map((value, index) => <td className={`px-2 py-1 ${right(index) ? "text-right tabular-nums" : ""} ${index === 0 ? "sticky left-0 bg-white pl-0" : ""}`} key={index}>{formatCell(value, sheet.kinds[index])}</td>)}</tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      ) : <p className="mt-2 rounded-lg border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500">Nenhum talhão nesta seleção.</p>}
    </section>
  );
}
