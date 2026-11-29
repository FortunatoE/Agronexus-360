"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  findVariety,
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
type Tab = "talhoes" | "resumo" | "catalogo";

const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
const shortDate = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "UTC" });
const whole = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const input = "w-full min-w-0 rounded-md border border-slate-300 px-1.5 py-0.5 text-xs";
const groupColors: Record<string, string> = { Talhão: "bg-slate-100", Soja: "bg-emerald-50", Safrinha: "bg-amber-50", "Safra anterior": "bg-slate-50" };
const widths: Partial<Record<keyof BasePlot, string>> = { soyManejo: "w-40", nucleus: "w-20", farm: "w-32", plot: "w-20", area: "w-16", system: "w-36", soy: "w-48", safrinha: "w-40", prevSoy: "w-44", prevSafrinha: "w-40", varietyBJ: "w-44", plantingDate: "w-28", harvestDate: "w-28" };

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
  XLSX.writeFile(book, `base-talhoes-variedades-${base.season.replace("/", "-")}.xlsx`);
}

export function PlotBaseView({ isAdmin }: { isAdmin: boolean }) {
  const [base, setBase] = useState<StoredPlotBase | null | undefined>(undefined);
  const [draft, setDraft] = useState<StoredPlotBase | null>(null);
  const [tab, setTab] = useState<Tab>("talhoes");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [nucleus, setNucleus] = useState("");
  const [farm, setFarm] = useState("");
  const [system, setSystem] = useState("");
  const [search, setSearch] = useState("");
  const [showPrevious, setShowPrevious] = useState(false);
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
  const columns = plotColumns.filter((column) => showPrevious || column.group !== "Safra anterior");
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

  const setPlot = (id: string, changes: Partial<BasePlot>) => draft && setDraft({ ...draft, plots: draft.plots.map((plot) => (plot.id === id ? { ...plot, ...changes } : plot)) });
  // Ao escolher uma variedade do catálogo, preenche tecnologia, STS e sementes por metro.
  const chooseVariety = (plot: BasePlot, field: "soy" | "safrinha", name: string) => {
    const variety = draft ? findVariety(draft.varieties, name) : undefined;
    if (field === "soy") setPlot(plot.id, { soy: name, ...(variety ? { soyTech: variety.tech || plot.soyTech, sts: variety.sts ?? plot.sts, seedsPerMeter: variety.seedsPerMeter ?? plot.seedsPerMeter } : {}) });
    else setPlot(plot.id, { safrinha: name, ...(variety ? { safrinhaTech: variety.tech || plot.safrinhaTech, population: variety.seedsPerMeter ?? plot.population } : {}) });
  };
  const setVariety = (index: number, changes: Partial<BaseVariety>) => draft && setDraft({ ...draft, varieties: draft.varieties.map((variety, i) => (i === index ? { ...variety, ...changes } : variety)) });
  const addPlot = () => {
    if (!draft) return;
    const template = visible.at(-1);
    setDraft({ ...draft, plots: [...draft.plots, { id: `novo-${draft.plots.length}-${(newPlots.current += 1)}`, nucleus: nucleus || template?.nucleus || "", farm: farm || template?.farm || "", plot: "", area: 0, system: template?.system || "", prevSoy: "", prevSafrinha: "", prevTech: "", soy: "", soyManejo: "Padrão", soyTech: "", sts: null, seedsPerMeter: null, nucleusBJ: "", varietyBJ: "", plantingDate: "", harvestDate: "", safrinha: "", safrinhaTech: "", population: null, ownSeed: false }] });
    setSearch("");
  };

  const cell = (plot: BasePlot, column: (typeof plotColumns)[number]) => {
    if (!draft) return display(plot, column);
    const value = plot[column.key];
    if (column.key === "soy" || column.key === "safrinha") {
      return <input aria-label={`${column.label} ${plot.plot}`} className={input} list={`variedades-${cultureOfSystem(column.key, plot) || "todas"}`} onChange={(event) => chooseVariety(plot, column.key as "soy" | "safrinha", event.target.value)} value={value as string} />;
    }
    if (column.kind === "bool") {
      return (
        <select aria-label={`${column.label} ${plot.plot}`} className={input} onChange={(event) => setPlot(plot.id, { [column.key]: event.target.value === "" ? null : event.target.value === "sim" } as Partial<BasePlot>)} value={value === null ? "" : value ? "sim" : "nao"}>
          {column.key === "sts" ? <option value="">—</option> : null}
          <option value="sim">Sim</option>
          <option value="nao">Não</option>
        </select>
      );
    }
    if (column.kind === "date") return <input aria-label={`${column.label} ${plot.plot}`} className={input} onChange={(event) => setPlot(plot.id, { [column.key]: event.target.value } as Partial<BasePlot>)} type="date" value={value as string} />;
    if (column.kind === "number") return <input aria-label={`${column.label} ${plot.plot}`} className={`${input} text-right`} inputMode="decimal" onChange={(event) => setPlot(plot.id, { [column.key]: column.key === "area" ? numberOrNull(event.target.value) ?? 0 : numberOrNull(event.target.value) } as Partial<BasePlot>)} value={value === null || value === undefined || value === 0 ? "" : String(value).replace(".", ",")} />;
    return <input aria-label={`${column.label} ${plot.plot}`} className={input} list={column.key === "system" ? "sistemas" : column.key === "nucleus" || column.key === "nucleusBJ" ? "nucleos" : column.key === "soyManejo" ? "manejos-soja" : undefined} onChange={(event) => setPlot(plot.id, { [column.key]: event.target.value } as Partial<BasePlot>)} value={value as string} />;
  };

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
            {isAdmin && base && !draft ? <button className="rounded-xl bg-emerald-800 px-4 py-2 text-sm font-bold text-white" onClick={() => { setDraft(structuredClone(base)); setNotice(""); }} type="button">Editar</button> : null}
            {draft ? (
              <>
                <button className="rounded-xl bg-emerald-800 px-4 py-2 text-sm font-bold text-white disabled:opacity-60" disabled={busy} onClick={() => void save()} type="button">{busy ? "Salvando…" : "Salvar"}</button>
                <button className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold" disabled={busy} onClick={() => { setDraft(null); setError(""); }} type="button">Cancelar</button>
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
            {([["talhoes", `Talhões (${plots.length})`], ["resumo", "Resumo"], ["catalogo", `Catálogo de variedades (${current.varieties.length})`]] as [Tab, string][]).map(([key, label]) => (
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
                <label className="flex items-center gap-1.5 pb-1.5 text-sm"><input checked={showPrevious} onChange={(event) => setShowPrevious(event.target.checked)} type="checkbox" />Mostrar safra anterior</label>
                <span className="ml-auto pb-1.5 text-sm text-slate-600">{visible.length} talhões · {whole.format(totalArea)} ha</span>
              </div>
              <div className="mt-3 max-h-[640px] overflow-auto rounded-xl border border-slate-200">
                <table className="text-xs">
                  <thead className="sticky top-0 z-20 text-[11px] uppercase text-slate-600">
                    <tr>
                      {[...new Set(columns.map((column) => column.group))].map((group) => (
                        <th className={`border-b border-slate-200 px-2 py-1 text-left font-bold ${groupColors[group]}`} colSpan={columns.filter((column) => column.group === group).length} key={group}>{group === "Soja" || group === "Safrinha" ? `${group} ${current.season}` : group}</th>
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
                    {visible.map((plot) => (
                      <tr key={plot.id}>
                        {columns.map((column) => (
                          <td className={`${draft ? `${widths[column.key] || "w-16"} px-1 py-0.5` : "whitespace-nowrap px-2 py-1"} ${column.kind === "number" && !draft ? "text-right tabular-nums" : ""} ${column.key === "plot" ? "sticky left-0 z-10 bg-white font-semibold" : ""}`} key={column.key}>
                            {cell(plot, column)}
                          </td>
                        ))}
                        {draft ? <td className="px-1"><button aria-label={`Remover talhão ${plot.plot}`} className="px-1 text-slate-400 hover:text-rose-700" onClick={() => setDraft({ ...draft, plots: draft.plots.filter((item) => item.id !== plot.id) })} type="button">×</button></td> : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {draft ? <button className="mt-2 rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold" onClick={addPlot} type="button">+ Talhão</button> : null}
            </section>
          ) : null}

          {tab === "resumo" ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {([["Soja por variedade", (plot: BasePlot) => plot.soy], ["Soja por tecnologia", (plot: BasePlot) => plot.soyTech], ["Safrinha por variedade", (plot: BasePlot) => plot.safrinha], ["Sistemas", (plot: BasePlot) => plot.system], ["Núcleos", (plot: BasePlot) => plot.nucleus], ["Safrinha por tecnologia", (plot: BasePlot) => plot.safrinhaTech]] as [string, (plot: BasePlot) => string][]).map(([title, pick]) => {
                const rows = summarize(plots, pick);
                const total = rows.reduce((sum, row) => sum + row.area, 0);
                return (
                  <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" key={title}>
                    <h3 className="text-sm font-semibold">{title}</h3>
                    <table className="mt-2 w-full text-sm">
                      <thead className="text-xs uppercase text-slate-500"><tr><th className="py-1 text-left">Item</th><th className="py-1 text-right">Área (ha)</th><th className="py-1 text-right">%</th><th className="py-1 text-right">Talhões</th></tr></thead>
                      <tbody className="divide-y divide-slate-100">
                        {rows.map((row) => (
                          <tr key={row.label}>
                            <td className="py-1">{row.label}<span className="block text-[11px] text-slate-500">{row.nuclei.join(", ")}</span></td>
                            <td className="py-1 text-right tabular-nums">{whole.format(row.area)}</td>
                            <td className="py-1 text-right tabular-nums">{total ? decimal.format((row.area / total) * 100) : "—"}</td>
                            <td className="py-1 text-right tabular-nums">{row.plots}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </section>
                );
              })}
            </div>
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
        </>
      ) : null}
    </section>
  );
}
