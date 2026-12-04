"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useUnsavedEdits } from "@/lib/unsaved-edits";
import {
  conditionLabels,
  copyPositioning,
  describeCondition,
  doseIn,
  describeRecipe,
  noOption,
  noPreviousCrop,
  optionUsage,
  planPositioning,
  plotContext,
  plotKey,
  positioningExport,
  positioningPlots,
  positioningSheet,
  stageProducts,
  positioningVolumes,
  type CopyMode,
  type PositionCondition,
  type PositionOption,
  type Positioning,
} from "@/lib/herbicide-positioning";
import type { StoredDesign } from "@/lib/manejo-model";
import type { BasePlot, PlotBase } from "@/lib/plot-base";

type Tab = "talhoes" | "regras" | "volumes";
type Filters = Record<string, string>;

const whole = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const dose = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
const input = "w-full min-w-0 rounded-md border border-slate-300 px-1.5 py-0.5 text-xs";
// Separador entre etapas (estilo direto: a classe de borda esquerda conflita com o estilo das tabelas).
const stageEdge = { borderLeft: "2px solid #cbd5e1" };
const stageEdgeHead = { borderLeft: "2px solid #ffffff" };

// Colunas de contexto da visão talhão a talhão (filtráveis como no Excel).
const contextColumns: { key: string; label: string; value: (plot: BasePlot) => string; number?: boolean }[] = [
  { key: "plot", label: "TL", value: (plot) => plot.plot },
  { key: "soy", label: "Soja", value: (plot) => plot.soy || "—" },
  { key: "soyTech", label: "TEC2", value: (plot) => plot.soyTech || "—" },
  { key: "nucleus", label: "Núcleo", value: (plot) => plot.nucleus },
  { key: "farm", label: "Fazenda", value: (plot) => plot.farm },
  { key: "area", label: "Área", value: (plot) => String(plot.area), number: true },
  { key: "prevSystem", label: "Cultura safra anterior", value: (plot) => plot.prevSystem || "—" },
  { key: "prevSafrinha", label: "Variedade safra anterior", value: (plot) => plot.prevSafrinha || "—" },
  { key: "prevTech", label: "TEC anterior", value: (plot) => plot.prevTech || "—" },
];
// TL, soja e TEC2 ficam visíveis ao rolar para os lados.
const pinned: Record<string, { left: number; width: number }> = { plot: { left: 0, width: 72 }, soy: { left: 72, width: 172 }, soyTech: { left: 244, width: 56 } };
const pinStyle = (key: string): CSSProperties | undefined => (pinned[key] ? { position: "sticky", left: pinned[key].left, width: pinned[key].width, minWidth: pinned[key].width, maxWidth: pinned[key].width } : undefined);
const filterable = contextColumns.filter((column) => !["plot", "area"].includes(column.key));

export function HerbicidePositioning({ base, busy, design, focus, isAdmin, onSave }: {
  base: PlotBase | null;
  busy: boolean;
  design: StoredDesign;
  isAdmin: boolean;
  // Filtro de tecnologia/variedade vindo da lista de manejos: já filtra a grade.
  focus?: { match: (plot: null, base: BasePlot) => boolean; label: string } | null;
  onSave: (positioning: Positioning) => Promise<boolean>;
}) {
  const [tab, setTab] = useState<Tab>("talhoes");
  const [draft, setDraft] = useState<Positioning | null>(null);
  const [filters, setFilters] = useState<Filters>({});
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [newProduct, setNewProduct] = useState<Record<string, string>>({});
  // Texto digitado nas doses (mantém "0," enquanto a pessoa digita "0,5").
  const [doseText, setDoseText] = useState<Record<string, string>>({});
  const [copyStart, setCopyStart] = useState<CopyStart | null>(null);
  const [copyNotice, setCopyNotice] = useState("");
  const newOptions = useRef(0);
  // Tela cheia: Esc fecha.
  useEffect(() => {
    if (!expanded) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setExpanded(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);
  const positioning = draft || design.positioning;
  const plan = useMemo(() => (positioning && base ? planPositioning(positioning, base) : []), [positioning, base]);
  const usage = useMemo(() => (positioning && base ? optionUsage(positioning, base) : new Map()), [positioning, base]);
  // Cancelar e trocar de tela perguntam antes de descartar uma edição com alterações.
  const { confirmDiscard } = useUnsavedEdits(draft, design.positioning);

  if (!positioning) return <p className="text-sm text-slate-500">Posicionamento sem etapas.</p>;
  if (!base) return <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">O posicionamento depende da base de talhões e variedades, que não está disponível.</p>;

  const term = search.trim().toLocaleLowerCase("pt-BR");
  // Filtros da lista de manejos (tecnologia, variedade, núcleo…) já restringem a grade.
  const rows = plan.filter((row) => (!focus || focus.match(null, row.plot)) &&
    filterable.every((column) => !filters[column.key] || column.value(row.plot) === filters[column.key]) &&
    positioning.stages.every((stage) => !filters[`etapa:${stage.key}`] || (row.choices[stage.key].optionId ?? noOption) === filters[`etapa:${stage.key}`]) &&
    (!term || contextColumns.some((column) => column.value(row.plot).toLocaleLowerCase("pt-BR").includes(term))));
  const area = rows.reduce((sum, row) => sum + row.plot.area, 0);
  const manualCount = plan.reduce((sum, row) => sum + Object.values(row.choices).filter((choice) => choice.manual).length, 0);
  const options = (values: string[]) => [...new Set(values)].sort((a, b) => a.localeCompare(b, "pt-BR"));

  const setOverride = (plot: BasePlot, stageKey: string, value: string) => {
    if (!draft) return;
    const key = plotKey(plot);
    const current = { ...(draft.overrides[key] || {}) };
    if (value === "auto") delete current[stageKey];
    else current[stageKey] = value;
    const overrides = { ...draft.overrides, [key]: current };
    if (!Object.keys(current).length) delete overrides[key];
    setDraft({ ...draft, overrides });
  };
  const setStage = (stageKey: string, change: (options: PositionOption[]) => PositionOption[], extra: Partial<Positioning["stages"][number]> = {}) =>
    draft && setDraft({ ...draft, stages: draft.stages.map((stage) => (stage.key === stageKey ? { ...stage, ...extra, options: change(stage.options) } : stage)) });

  const allProducts = [...new Set(positioning.stages.flatMap((stage) => stage.options.flatMap((option) => option.products.map((item) => item.product))))].sort();
  const addProduct = (stageKey: string) => {
    const name = (newProduct[stageKey] || "").trim().toLocaleUpperCase("pt-BR");
    if (!draft || !name) return;
    const stage = draft.stages.find((item) => item.key === stageKey);
    if (!stage) return;
    if (!stage.options.length) {
      setStage(stageKey, () => [{ id: `n0-${(newOptions.current += 1)}`, name: "Padrão", when: { prevCrop: [], prevTech: [], soyTech: [] }, products: [{ group: "Herbicida", product: name, dose: 0 }] }]);
    } else {
      setStage(stageKey, (list) => list.map((option) => (option.products.some((item) => item.product.toLocaleUpperCase("pt-BR") === name) ? option : { ...option, products: [...option.products, { group: "Herbicida", product: name, dose: 0 }] })));
    }
    setNewProduct({ ...newProduct, [stageKey]: "" });
  };
  const removeProduct = (stageKey: string, product: string) => {
    if (!window.confirm(`Retirar ${product} desta etapa em todas as opções?`)) return;
    setStage(stageKey, (list) => list.map((option) => ({ ...option, products: option.products.filter((item) => item.product !== product) })));
  };
  // Dose digitada na grade vale para a opção daquele talhão (todos os talhões com a mesma opção mudam juntos).
  const setDose = (stageKey: string, optionId: string, product: string, text: string) => {
    const value = Number(text.replace(",", "."));
    setStage(stageKey, (list) => list.map((option) => {
      if (option.id !== optionId) return option;
      const exists = option.products.some((item) => item.product === product);
      const products = exists ? option.products.map((item) => (item.product === product ? { ...item, dose: Number.isFinite(value) && value > 0 ? value : 0 } : item)) : [...option.products, { group: "Herbicida", product, dose: Number.isFinite(value) && value > 0 ? value : 0 }];
      return { ...option, products };
    }));
  };

  async function exportPositioning() {
    if (!positioning || !base) return;
    const XLSX = await import("xlsx");
    const data = positioningExport(positioning, base);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(positioningSheet(positioning, base)), "Talhões");
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(data.plots), "Opções por talhão");
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(data.doses), "Doses");
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(data.rules), "Regras");
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(data.volumes), "Volumes");
    XLSX.writeFile(book, `posicionamento-${design.name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-")}.xlsx`);
  }

  return (
    <article className={expanded ? "fixed inset-0 z-50 overflow-auto bg-white p-5" : "min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"} aria-label={`Posicionamento ${design.name}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{design.culture} · {design.family} · Posicionamento por talhão</p>
          <h3 className="mt-1 text-lg font-semibold">{design.name}</h3>
          <p className="mt-1 text-xs text-slate-500">
            Versão {design.revision} · {design.updatedBy}{design.updatedAt ? ` em ${dateTime.format(new Date(design.updatedAt))}` : ""} · {plan.length} talhões · {manualCount} ajuste(s) manual(is)
          </p>
          <p className="mt-1 max-w-3xl text-xs text-slate-600">Cada etapa usa a primeira opção cuja condição o talhão atende (cultura e tecnologia da safra anterior, tecnologia da soja). Contexto vem da base de talhões; troque a opção talhão a talhão quando precisar.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button aria-pressed={expanded} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold" onClick={() => setExpanded(!expanded)} type="button">{expanded ? "Sair da tela cheia (Esc)" : "Expandir"}</button>
          <button className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold" onClick={() => void exportPositioning()} type="button">Exportar</button>
          {isAdmin && !draft ? <button className="rounded-lg bg-emerald-800 px-3 py-1.5 text-sm font-bold text-white" onClick={() => setDraft(structuredClone(design.positioning ?? positioning))} type="button">Editar</button> : null}
          {draft ? (
            <>
              <button className="rounded-lg bg-emerald-800 px-3 py-1.5 text-sm font-bold text-white disabled:opacity-60" disabled={busy} onClick={() => void onSave(draft).then((ok) => { if (ok) { setDraft(null); setDoseText({}); setCopyNotice(""); } })} type="button">{busy ? "Salvando…" : "Salvar"}</button>
              <button className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold" disabled={busy} onClick={() => { if (!confirmDiscard()) return; setDraft(null); setDoseText({}); }} type="button">Cancelar</button>
            </>
          ) : null}
        </div>
      </div>
      {draft ? <p className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950">Editando: troque a opção do talhão, edite o DAE no cabeçalho, inclua (+) ou retire (×) produtos da etapa e digite as doses na grade — a dose vale para a opção daquele talhão, então todos os talhões com a mesma opção mudam juntos. Nada muda até salvar.</p> : null}

      <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="Visão do posicionamento">
        {([["talhoes", "Talhão a talhão"], ["regras", "Regras"], ["volumes", "Volumes"]] as [Tab, string][]).map(([key, label]) => (
          <button aria-selected={tab === key} className={`rounded-xl px-3 py-1.5 text-sm font-bold ${tab === key ? "bg-emerald-800 text-white" : "border border-slate-300 bg-white text-slate-700"}`} key={key} onClick={() => setTab(key)} role="tab" type="button">{label}</button>
        ))}
      </div>

      {tab === "talhoes" ? (
        <section className="mt-3">
          <div className="flex flex-wrap items-end gap-2">
            {filterable.map((column) => (
              <label className="grid gap-1 text-xs font-semibold" key={column.key}>
                {column.label}
                <select className="max-w-[170px] rounded-lg border border-slate-300 px-2 py-1 text-xs font-normal" onChange={(event) => setFilters({ ...filters, [column.key]: event.target.value })} value={filters[column.key] || ""}>
                  <option value="">Todos</option>
                  {options(plan.filter((row) => filterable.every((other) => other.key === column.key || !filters[other.key] || other.value(row.plot) === filters[other.key])).map((row) => column.value(row.plot))).map((value) => <option key={value}>{value}</option>)}
                </select>
              </label>
            ))}
            <label className="grid gap-1 text-xs font-semibold">Buscar<input className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-normal" onChange={(event) => setSearch(event.target.value)} placeholder="Talhão, variedade…" value={search} /></label>
            {Object.values(filters).some(Boolean) || search ? <button className="mb-0.5 rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold" onClick={() => { setFilters({}); setSearch(""); }} type="button">Limpar filtros</button> : null}
            <span className="ml-auto text-sm text-slate-600">{rows.length} talhões · {whole.format(area)} ha</span>
          </div>
          <datalist id="pos-products">{allProducts.map((item) => <option key={item} value={item} />)}</datalist>
          {draft ? (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-2 text-sm">
              <button className="rounded-lg bg-emerald-800 px-3 py-1 text-sm font-bold text-white" onClick={() => setCopyStart({ source: rows[0]?.plot.plot || plan[0]?.plot.plot || "", mode: "linha" })} type="button">Copiar e colar…</button>
              <span className="text-xs text-emerald-900">Ou use ⧉ no talhão (linha), na opção (etapa) ou no produto (coluna).</span>
              {copyNotice ? <span className="text-xs font-semibold text-emerald-900" role="status">{copyNotice}</span> : null}
            </div>
          ) : null}
          <div className={`mt-2 overflow-auto rounded-xl border border-slate-200 ${expanded ? "max-h-[calc(100vh-260px)]" : "max-h-[640px]"}`}>
            {/* Como a planilha: talhão nas linhas; nas colunas DAE → etapa → produto; doses nas células. */}
            <table className="text-xs">
              <thead className="sticky top-0 z-20 text-[11px] text-slate-600">
                <tr>
                  {contextColumns.map((column) => <th className={`whitespace-nowrap border-b border-slate-200 bg-slate-100 px-2 py-1.5 text-left align-bottom font-semibold uppercase ${pinned[column.key] ? "z-30" : ""} ${column.key === "soyTech" ? "shadow-[2px_0_0_#cbd5e1]" : ""}`} key={column.key} rowSpan={3} style={pinStyle(column.key)}>{column.label}</th>)}
                  {positioning.stages.map((stage, index) => (
                    <th className={`px-2 py-1 text-center font-bold ${index % 2 ? "bg-amber-200" : "bg-orange-300"} text-slate-900`} style={stageEdgeHead} colSpan={stageProducts(stage).length + (draft ? 2 : 0) || 1} key={stage.key}>
                      {draft ? (
                        <input
                          aria-label={`DAE de ${stage.label}`}
                          className="w-20 rounded border border-orange-400 bg-white px-1 py-0.5 text-center text-xs font-bold"
                          onChange={(event) => {
                            const raw = event.target.value.trim();
                            const n = raw === "" ? null : Number(raw);
                            setStage(stage.key, (list) => list, { dae: n !== null && Number.isFinite(n) ? n : null, timing: n !== null && Number.isFinite(n) ? `${n} DAE` : stage.timing });
                          }}
                          placeholder="DAE"
                          step={1}
                          type="number"
                          value={stage.dae ?? ""}
                        />
                      ) : (stage.dae ?? (stage.timing || "—"))}
                    </th>
                  ))}
                </tr>
                <tr>
                  {positioning.stages.map((stage) => (
                    <th className="bg-emerald-50 px-2 py-1 text-center font-bold uppercase text-slate-700" style={stageEdgeHead} colSpan={stageProducts(stage).length + (draft ? 2 : 0) || 1} key={stage.key}>
                      <span className="block whitespace-nowrap">{stage.label}</span>
                      <select aria-label={`Filtrar ${stage.label}`} className={`${input} mt-0.5 font-normal normal-case`} onChange={(event) => setFilters({ ...filters, [`etapa:${stage.key}`]: event.target.value })} value={filters[`etapa:${stage.key}`] || ""}>
                        <option value="">Todas as opções</option>
                        {stage.options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
                        <option value={noOption}>— Não aplica</option>
                      </select>
                    </th>
                  ))}
                </tr>
                <tr>
                  {positioning.stages.flatMap((stage) => [
                    ...(draft ? [<th className="bg-amber-50 px-1 py-1 text-left font-semibold" key={`${stage.key}-opcao`} style={stageEdgeHead}>Opção</th>] : []),
                    ...(stageProducts(stage).length
                      ? stageProducts(stage).map((product, index) => (
                          <th className="whitespace-nowrap bg-slate-700 px-2 py-1 text-center font-bold uppercase text-white" key={`${stage.key}-${product}`} style={index === 0 && !draft ? stageEdgeHead : undefined}>
                            {product}
                            {draft ? <button aria-label={`Copiar coluna ${product} de ${stage.label}`} className="ml-1 rounded px-1 text-emerald-200 hover:bg-emerald-700 hover:text-white" onClick={() => setCopyStart({ source: rows[0]?.plot.plot || "", mode: "coluna", stageKey: stage.key, product })} title="Copiar esta coluna (escolha o talhão de origem)" type="button">⧉</button> : null}
                            {draft ? <button aria-label={`Retirar ${product} de ${stage.label}`} className="ml-1 rounded px-1 text-rose-200 hover:bg-rose-700 hover:text-white" onClick={() => removeProduct(stage.key, product)} type="button">×</button> : null}
                          </th>
                        ))
                      : draft ? [] : [<th className="bg-slate-700 px-2 py-1 text-white" key={`${stage.key}-vazio`} style={stageEdgeHead}>—</th>]),
                    ...(draft
                      ? [
                          <th className="bg-slate-600 px-1 py-1" key={`${stage.key}-novo`}>
                            <div className="flex gap-1">
                              <input aria-label={`Novo produto em ${stage.label}`} className="w-28 rounded border border-slate-400 px-1 py-0.5 text-[11px] font-normal text-slate-900" list="pos-products" onChange={(event) => setNewProduct({ ...newProduct, [stage.key]: event.target.value })} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addProduct(stage.key); } }} placeholder="Produto" value={newProduct[stage.key] || ""} />
                              <button aria-label={`Incluir produto em ${stage.label}`} className="rounded bg-emerald-600 px-1.5 text-xs font-bold text-white" onClick={() => addProduct(stage.key)} type="button">+</button>
                            </div>
                          </th>,
                        ]
                      : []),
                  ])}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={row.plot.id}>
                    {contextColumns.map((column) => (
                      <td className={`whitespace-nowrap px-2 py-1 ${column.number ? "text-right tabular-nums" : ""} ${pinned[column.key] ? "z-10 overflow-hidden text-ellipsis bg-white" : ""} ${column.key === "plot" ? "font-semibold" : ""} ${column.key === "soyTech" ? "shadow-[2px_0_0_#cbd5e1]" : ""}`} key={column.key} style={pinStyle(column.key)} title={pinned[column.key] ? column.value(row.plot) : undefined}>
                        {column.number ? whole.format(row.plot.area) : column.value(row.plot)}
                        {draft && column.key === "plot" ? <button aria-label={`Copiar linha de ${row.plot.plot}`} className="ml-1 rounded px-1 text-emerald-700 hover:bg-emerald-100" onClick={() => setCopyStart({ source: row.plot.plot, mode: "linha" })} title="Copiar a linha deste talhão" type="button">⧉</button> : null}
                      </td>
                    ))}
                    {positioning.stages.flatMap((stage) => {
                      const choice = row.choices[stage.key];
                      const option = stage.options.find((item) => item.id === choice.optionId);
                      const products = stageProducts(stage);
                      const title = `${stage.label}: ${option ? `${option.name} · ${describeRecipe(option)}` : "não aplica"}${choice.manual ? " · ajustado manualmente" : ""}`;
                      const cells = [];
                      if (draft) {
                        const overrideValue = draft.overrides[plotKey(row.plot)]?.[stage.key] ?? "auto";
                        const automatic = stage.options.find((item) => item.id === choice.automaticId);
                        cells.push(
                          <td className="px-1 py-0.5" style={stageEdge} key={`${stage.key}-opcao`}>
                            <div className="flex items-center gap-0.5">
                              <select aria-label={`${stage.label} ${row.plot.plot}`} className={`${input} min-w-[130px] ${choice.manual ? "border-amber-400 bg-amber-50" : ""}`} onChange={(event) => setOverride(row.plot, stage.key, event.target.value)} value={overrideValue}>
                                <option value="auto">Automático: {automatic?.name || "não aplica"}</option>
                                {stage.options.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                                <option value={noOption}>Não aplicar</option>
                              </select>
                              <button aria-label={`Copiar ${stage.label} de ${row.plot.plot}`} className="rounded px-1 text-emerald-700 hover:bg-emerald-100" onClick={() => setCopyStart({ source: row.plot.plot, mode: "etapa", stageKey: stage.key })} title="Copiar esta etapa do talhão" type="button">⧉</button>
                            </div>
                          </td>,
                        );
                      }
                      if (!products.length && !draft) cells.push(<td className="px-2 py-1 text-center text-slate-300" style={stageEdge} key={`${stage.key}-vazio`}>–</td>);
                      products.forEach((product, index) => {
                        const value = doseIn(stage, choice.optionId, product);
                        if (draft) {
                          cells.push(
                            <td className={`px-1 py-0.5 ${choice.manual ? "bg-amber-50" : ""}`} key={`${stage.key}-${product}`} title={title}>
                              <input aria-label={`Dose de ${product} em ${stage.label} ${row.plot.plot}`} className={`${input} w-16 text-right ${value ? "font-semibold" : ""}`} disabled={!choice.optionId} inputMode="decimal" onChange={(event) => { if (!choice.optionId) return; setDoseText({ ...doseText, [`${stage.key}|${choice.optionId}|${product}`]: event.target.value }); setDose(stage.key, choice.optionId, product, event.target.value); }} value={doseText[`${stage.key}|${choice.optionId}|${product}`] ?? (value ? String(value).replace(".", ",") : "")} />
                            </td>,
                          );
                          return;
                        }
                        cells.push(
                          <td className={`px-2 py-1 text-right tabular-nums ${value === null ? "text-slate-300" : "font-medium"} ${choice.manual ? "bg-amber-50" : ""}`} key={`${stage.key}-${product}`} style={index === 0 ? stageEdge : undefined} title={title}>
                            {value === null ? "–" : dose.format(value)}
                          </td>,
                        );
                      });
                      if (draft) cells.push(<td className="bg-slate-50" key={`${stage.key}-novo`} />);
                      return cells;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-1 text-xs text-slate-500">Doses por hectare. Passe o mouse sobre uma dose para ver a opção da etapa; fundo amarelo = escolhido manualmente (diferente da regra). Filtre cada etapa pela opção no cabeçalho.</p>
        </section>
      ) : null}

      {tab === "regras" ? (
        <section className="mt-3 grid gap-3">
          {positioning.stages.map((stage) => (
            <div className="rounded-xl border border-slate-200 p-3" key={stage.key}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                {draft ? (
                  <div className="flex flex-wrap gap-2">
                    <input aria-label="Nome da etapa" className={`${input} w-56 text-sm font-semibold`} onChange={(event) => setStage(stage.key, (list) => list, { label: event.target.value })} value={stage.label} />
                    <input aria-label="DAE" className={`${input} w-20`} onChange={(event) => { const raw = event.target.value.trim(); const n = raw === "" ? null : Number(raw); setStage(stage.key, (list) => list, { dae: n !== null && Number.isFinite(n) ? n : null, timing: n !== null && Number.isFinite(n) ? `${n} DAE` : stage.timing }); }} placeholder="DAE" step={1} type="number" value={stage.dae ?? ""} />
                    <input aria-label="Momento" className={`${input} w-32`} onChange={(event) => setStage(stage.key, (list) => list, { timing: event.target.value })} placeholder="Ex.: 22 / 25 / 35 DAE" value={stage.timing} />
                  </div>
                ) : (
                  <h4 className="text-sm font-semibold">{stage.label}{stage.timing ? <span className="ml-2 font-normal text-slate-500">{stage.timing}</span> : null}</h4>
                )}
                <span className="text-xs text-slate-500">Não aplica em {usage.get(`${stage.key}|${noOption}`)?.plots ?? 0} talhões ({whole.format(usage.get(`${stage.key}|${noOption}`)?.area ?? 0)} ha)</span>
              </div>
              <ol className="mt-2 grid gap-2">
                {stage.options.map((option, index) => {
                  const used = usage.get(`${stage.key}|${option.id}`);
                  return (
                    <li className="rounded-lg border border-slate-200 p-2" key={option.id}>
                      {draft ? (
                        <OptionEditor
                          index={index}
                          onChange={(next) => setStage(stage.key, (list) => list.map((item) => (item.id === option.id ? next : item)))}
                          onMove={(delta) => setStage(stage.key, (list) => {
                            const copy = [...list];
                            const target = index + delta;
                            if (target < 0 || target >= copy.length) return copy;
                            [copy[index], copy[target]] = [copy[target], copy[index]];
                            return copy;
                          })}
                          onRemove={() => setStage(stage.key, (list) => list.filter((item) => item.id !== option.id))}
                          option={option}
                          values={{
                            prevCrop: options(positioningPlots(base).map((plot) => plotContext(plot).prevCrop)),
                            prevTech: options(positioningPlots(base).map((plot) => plotContext(plot).prevTech)),
                            soyTech: options(positioningPlots(base).map((plot) => plotContext(plot).soyTech)),
                          }}
                        />
                      ) : (
                        <div className="flex flex-wrap items-start justify-between gap-2 text-sm">
                          <div>
                            <p><span className="mr-1 text-xs text-slate-400">{index + 1}.</span><strong>{option.name}</strong></p>
                            <p className="text-xs text-emerald-900">{describeCondition(option.when)}</p>
                            <p className="text-xs text-slate-600">{describeRecipe(option)}</p>
                          </div>
                          <span className="text-xs text-slate-500">{used?.plots ?? 0} talhões · {whole.format(used?.area ?? 0)} ha{used?.manual ? ` · ${used.manual} ajuste(s)` : ""}</span>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
              {draft ? (
                <button className="mt-2 rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold" onClick={() => setStage(stage.key, (list) => [...list, { id: `n${stage.options.length}-${(newOptions.current += 1)}`, name: "Nova opção", when: { prevCrop: [], prevTech: [], soyTech: [] }, products: [] }])} type="button">+ Opção</button>
              ) : null}
            </div>
          ))}
          <p className="text-xs text-slate-500">A ordem importa: o talhão recebe a primeira opção cuja condição ele atende. Opção sem condição vale para todos os talhões que chegarem até ela. “{noPreviousCrop}” = talhão sem safrinha na safra anterior.</p>
        </section>
      ) : null}

      {tab === "volumes" ? <VolumesTable base={base} positioning={positioning} /> : null}
      {draft && copyStart ? (
        <CopyPanel
          base={base}
          filtered={rows.map((row) => plotKey(row.plot))}
          initial={copyStart}
          onApply={(next, message) => { setDraft(next); setCopyStart(null); setCopyNotice(message); }}
          onClose={() => setCopyStart(null)}
          positioning={draft}
        />
      ) : null}
    </article>
  );
}

function OptionEditor({ index, onChange, onMove, onRemove, option, values }: {
  index: number;
  onChange: (option: PositionOption) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
  option: PositionOption;
  values: Record<keyof PositionCondition, string[]>;
}) {
  const [doseText, setDoseText] = useState<Record<number, string>>({});
  const toggle = (key: keyof PositionCondition, value: string) => onChange({ ...option, when: { ...option.when, [key]: option.when[key].includes(value) ? option.when[key].filter((item) => item !== value) : [...option.when[key], value] } });
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-400">{index + 1}.</span>
        <input aria-label="Nome da opção" className={`${input} w-64 text-sm font-semibold`} onChange={(event) => onChange({ ...option, name: event.target.value })} value={option.name} />
        <button aria-label="Subir" className="rounded border border-slate-300 px-1.5 text-xs" onClick={() => onMove(-1)} type="button">↑</button>
        <button aria-label="Descer" className="rounded border border-slate-300 px-1.5 text-xs" onClick={() => onMove(1)} type="button">↓</button>
        <button className="ml-auto text-xs font-semibold text-rose-800" onClick={onRemove} type="button">Remover opção</button>
      </div>
      {(Object.keys(conditionLabels) as (keyof PositionCondition)[]).map((key) => (
        <fieldset className="flex flex-wrap items-center gap-1" key={key}>
          <legend className="mr-1 text-xs font-semibold text-slate-600">{conditionLabels[key]}:</legend>
          {values[key].map((value) => (
            <label className={`flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] ${option.when[key].includes(value) ? "border-emerald-700 bg-emerald-50" : "border-slate-300"}`} key={value}>
              <input checked={option.when[key].includes(value)} onChange={() => toggle(key, value)} type="checkbox" />
              {value}
            </label>
          ))}
          {!option.when[key].length ? <span className="text-[11px] text-slate-400">(qualquer)</span> : null}
        </fieldset>
      ))}
      <div>
        <p className="text-xs font-semibold text-slate-600">Receita (dose/ha)</p>
        <div className="mt-1 grid gap-1">
          {option.products.map((item, i) => (
            <div className="flex gap-1" key={i}>
              <input aria-label="Grupo" className={`${input} w-28`} onChange={(event) => onChange({ ...option, products: option.products.map((p, j) => (j === i ? { ...p, group: event.target.value } : p)) })} value={item.group} />
              <input aria-label="Produto" className={`${input} w-56`} list="manejo-products" onChange={(event) => onChange({ ...option, products: option.products.map((p, j) => (j === i ? { ...p, product: event.target.value } : p)) })} value={item.product} />
              <input aria-label="Dose" className={`${input} w-20 text-right`} inputMode="decimal" onChange={(event) => { setDoseText({ ...doseText, [i]: event.target.value }); onChange({ ...option, products: option.products.map((p, j) => (j === i ? { ...p, dose: Number(event.target.value.replace(",", ".")) || 0 } : p)) }); }} value={doseText[i] ?? (item.dose ? String(item.dose).replace(".", ",") : "")} />
              <button aria-label={`Remover ${item.product}`} className="px-1 text-slate-400 hover:text-rose-700" onClick={() => onChange({ ...option, products: option.products.filter((_, j) => j !== i) })} type="button">×</button>
            </div>
          ))}
        </div>
        <button className="mt-1 rounded border border-slate-300 px-2 py-0.5 text-[11px] font-semibold" onClick={() => onChange({ ...option, products: [...option.products, { group: "Herbicida", product: "", dose: 0 }] })} type="button">+ Produto</button>
      </div>
    </div>
  );
}

function VolumesTable({ base, positioning }: { base: PlotBase; positioning: Positioning }) {
  const volumes = positioningVolumes(positioning, base);
  const nuclei = [...new Set(base.plots.map((plot) => plot.nucleus))].sort();
  return (
    <section className="mt-3">
      <div className="max-h-[640px] overflow-auto rounded-xl border border-slate-200">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-slate-50 text-[11px] uppercase text-slate-600">
            <tr>
              <th className="px-2 py-1.5 text-left">Grupo</th>
              <th className="px-2 py-1.5 text-left">Produto</th>
              <th className="px-2 py-1.5 text-right">Volume total</th>
              {nuclei.map((nucleus) => <th className="px-2 py-1.5 text-right" key={nucleus}>{nucleus}</th>)}
              <th className="px-2 py-1.5 text-left">Por etapa</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {volumes.map((item) => (
              <tr key={`${item.group}-${item.product}`}>
                <td className="px-2 py-1">{item.group}</td>
                <td className="px-2 py-1 font-medium">{item.product}</td>
                <td className="px-2 py-1 text-right font-semibold tabular-nums">{whole.format(item.volume)}</td>
                {nuclei.map((nucleus) => <td className="px-2 py-1 text-right tabular-nums" key={nucleus}>{item.byNucleus[nucleus] ? whole.format(item.byNucleus[nucleus]) : "—"}</td>)}
                <td className="px-2 py-1 text-slate-600">{positioning.stages.filter((stage) => item.byStage[stage.key]).map((stage) => `${stage.label}: ${dose.format(item.byStage[stage.key])}`).join(" · ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1 text-xs text-slate-500">Volume = dose/ha × área do talhão, somado em todos os talhões que recebem cada opção.</p>
    </section>
  );
}

// ---------- Copiar e colar ----------
type CopyStart = { source: string; mode: CopyMode; stageKey?: string; product?: string };
const scopes: { key: string; label: string; value?: (plot: BasePlot) => string }[] = [
  { key: "talhoes", label: "Talhões específicos" },
  { key: "soy", label: "Variedade da soja (atual)", value: (plot) => plot.soy },
  { key: "soyTech", label: "Tecnologia da soja (TEC2)", value: (plot) => plot.soyTech },
  { key: "prevSafrinha", label: "Variedade da safra anterior", value: (plot) => plot.prevSafrinha },
  { key: "prevTech", label: "Tecnologia da safra anterior", value: (plot) => plot.prevTech },
  { key: "prevSystem", label: "Cultura da safra anterior", value: (plot) => plot.prevSystem },
  { key: "nucleus", label: "Núcleo", value: (plot) => plot.nucleus },
  { key: "farm", label: "Fazenda", value: (plot) => plot.farm },
  { key: "filtrados", label: "Talhões filtrados na tela" },
  { key: "todos", label: "Todos os talhões" },
];

function CopyPanel({ base, filtered, initial, onApply, onClose, positioning }: {
  base: PlotBase;
  filtered: string[];
  initial: CopyStart;
  onApply: (positioning: Positioning, message: string) => void;
  onClose: () => void;
  positioning: Positioning;
}) {
  const plan = planPositioning(positioning, base);
  const [source, setSource] = useState(initial.source);
  const [mode, setMode] = useState<CopyMode>(initial.mode);
  const [stageKey, setStageKey] = useState(initial.stageKey || positioning.stages[0]?.key || "");
  const [product, setProduct] = useState(initial.product || "");
  const [scope, setScope] = useState("talhoes");
  const [values, setValues] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const stage = positioning.stages.find((item) => item.key === stageKey);
  const products = stage ? stageProducts(stage) : [];
  const activeProduct = products.includes(product) ? product : products[0] || "";
  const sourceKey = plotKey({ plot: source });
  const sourceRow = plan.find((row) => plotKey(row.plot) === sourceKey);
  const scopeDef = scopes.find((item) => item.key === scope) ?? scopes[0];
  const pick = scopeDef.value;
  const options = pick ? [...new Set(plan.map((row) => pick(row.plot)).filter((value) => value && value !== "0"))].sort((a, b) => a.localeCompare(b, "pt-BR")) : [];
  const term = search.trim().toLocaleLowerCase("pt-BR");
  const candidates = plan.filter((row) => {
    if (plotKey(row.plot) === sourceKey) return false;
    if (scope === "todos") return true;
    if (scope === "filtrados") return filtered.includes(plotKey(row.plot));
    if (scope === "talhoes") return values.includes(row.plot.plot);
    return pick ? values.includes(pick(row.plot)) : false;
  });
  const targets = candidates.filter((row) => !excluded.has(plotKey(row.plot)));
  const area = targets.reduce((sum, row) => sum + row.plot.area, 0);
  const optionOf = (key: string) => {
    const item = positioning.stages.find((entry) => entry.key === key);
    const option = item?.options.find((entry) => entry.id === sourceRow?.choices[key]?.optionId);
    return option ? `${option.name} (${describeRecipe(option)})` : "não aplica";
  };
  let copied = "Escolha o talhão de origem.";
  if (sourceRow && mode === "linha") copied = positioning.stages.map((item) => `${item.label}: ${optionOf(item.key)}`).join(" · ");
  if (sourceRow && mode === "etapa" && stage) copied = `${stage.label}: ${optionOf(stage.key)}`;
  if (sourceRow && mode === "coluna" && stage) {
    const dosage = doseIn(stage, sourceRow.choices[stage.key]?.optionId ?? null, activeProduct);
    copied = `${stage.label} · ${activeProduct}: ${dosage === null ? "sem o produto (será retirado)" : dose.format(dosage)}`;
  }
  const modeLabel = mode === "linha" ? "Linha" : mode === "etapa" ? "Etapa" : "Coluna";
  const apply = () => {
    const result = copyPositioning(positioning, base, { source, targets: targets.map((row) => row.plot.plot), mode, stageKey, product: activeProduct });
    const extra = result.created ? `, ${result.created} opção(ões) de ajuste criada(s)` : "";
    onApply(result.positioning, `${modeLabel} de ${source} colada em ${targets.length} talhão(ões): ${result.changed} alteração(ões)${extra}. Salve para confirmar.`);
  };
  const toggleValue = (value: string) => {
    setValues(values.includes(value) ? values.filter((item) => item !== value) : [...values, value]);
    setExcluded(new Set());
  };
  const choices = scope === "talhoes"
    ? plan.filter((row) => plotKey(row.plot) !== sourceKey).map((row) => ({ value: row.plot.plot, label: `${row.plot.plot} · ${row.plot.soy}`, haystack: `${row.plot.plot} ${row.plot.soy} ${row.plot.nucleus} ${row.plot.farm}` }))
    : options.map((value) => ({ value, label: value, haystack: value }));

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-auto bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-label="Copiar e colar">
      <div className="w-full max-w-4xl rounded-2xl bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold">Copiar e colar</h3>
            <p className="text-xs text-slate-500">Copie a linha, uma etapa ou uma coluna (produto) de um talhão e cole em outros. Nada é salvo até você clicar em Salvar.</p>
          </div>
          <button className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold" onClick={onClose} type="button">Fechar</button>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <label className="grid gap-1 text-sm font-semibold">1. Talhão de origem
            <select className={`${input} py-1.5 text-sm`} onChange={(event) => setSource(event.target.value)} value={source}>
              {plan.map((row) => <option key={row.plot.id} value={row.plot.plot}>{row.plot.plot} · {row.plot.soy} · {row.plot.nucleus}</option>)}
            </select>
          </label>
          <fieldset className="grid gap-1 text-sm">
            <legend className="font-semibold">2. O que copiar</legend>
            <div className="flex flex-wrap gap-3">
              {(["linha", "etapa", "coluna"] as CopyMode[]).map((item) => (
                <label className="flex items-center gap-1" key={item}>
                  <input checked={mode === item} name="modo-copia" onChange={() => setMode(item)} type="radio" />
                  {item === "linha" ? "Linha inteira" : item === "etapa" ? "Etapa" : "Coluna (produto)"}
                </label>
              ))}
            </div>
          </fieldset>
          {mode !== "linha" ? (
            <div className="grid gap-1 text-sm font-semibold">
              {mode === "coluna" ? "Etapa e produto" : "Etapa"}
              <div className="flex gap-1">
                <select aria-label="Etapa a copiar" className={`${input} py-1.5 text-sm`} onChange={(event) => setStageKey(event.target.value)} value={stageKey}>
                  {positioning.stages.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
                </select>
                {mode === "coluna" ? (
                  <select aria-label="Produto a copiar" className={`${input} py-1.5 text-sm`} onChange={(event) => setProduct(event.target.value)} value={activeProduct}>
                    {products.map((item) => <option key={item}>{item}</option>)}
                  </select>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
        <p className="mt-2 rounded-lg bg-slate-50 p-2 text-xs text-slate-700"><strong>Valor copiado:</strong> {copied}</p>

        <div className="mt-4 grid gap-3 md:grid-cols-[260px_minmax(0,1fr)]">
          <label className="grid content-start gap-1 text-sm font-semibold">3. Colar em
            <select aria-label="Colar em" className={`${input} py-1.5 text-sm`} onChange={(event) => { setScope(event.target.value); setValues([]); setExcluded(new Set()); setSearch(""); }} value={scope}>
              {scopes.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
            </select>
          </label>
          {scope === "talhoes" || pick ? (
            <div>
              <input className={`${input} py-1 text-sm`} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar…" value={search} />
              <div className="mt-1 flex max-h-40 flex-wrap gap-1 overflow-y-auto rounded-lg border border-slate-200 p-2" aria-label="Valores para colar">
                {choices.filter((item) => !term || item.haystack.toLocaleLowerCase("pt-BR").includes(term)).map((item) => (
                  <label className={`flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] ${values.includes(item.value) ? "border-emerald-700 bg-emerald-50" : "border-slate-300"}`} key={item.value}>
                    <input checked={values.includes(item.value)} onChange={() => toggleValue(item.value)} type="checkbox" />
                    {item.label}
                  </label>
                ))}
              </div>
            </div>
          ) : (
            <p className="self-center text-xs text-slate-500">{scope === "filtrados" ? `${filtered.length} talhões visíveis com os filtros atuais.` : "Todos os talhões do posicionamento."}</p>
          )}
        </div>

        <div className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">4. Talhões que vão receber <span className="font-normal text-slate-500">— desmarque as exceções</span></p>
            <div className="flex gap-2 text-xs">
              <button className="rounded border border-slate-300 px-2 py-0.5" onClick={() => setExcluded(new Set())} type="button">Marcar todos</button>
              <button className="rounded border border-slate-300 px-2 py-0.5" onClick={() => setExcluded(new Set(candidates.map((row) => plotKey(row.plot))))} type="button">Desmarcar todos</button>
            </div>
          </div>
          <div className="mt-1 flex max-h-44 flex-wrap gap-1 overflow-y-auto rounded-lg border border-slate-200 p-2" aria-label="Talhões que vão receber">
            {candidates.length ? candidates.map((row) => {
              const key = plotKey(row.plot);
              const on = !excluded.has(key);
              return (
                <label className={`flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] ${on ? "border-emerald-700 bg-emerald-50" : "border-slate-300 text-slate-400 line-through"}`} key={row.plot.id} title={`${row.plot.soy} · ${row.plot.soyTech} · ${row.plot.nucleus}`}>
                  <input checked={on} onChange={() => { const next = new Set(excluded); if (on) next.add(key); else next.delete(key); setExcluded(next); }} type="checkbox" />
                  {row.plot.plot}
                </label>
              );
            }) : <span className="text-xs text-slate-500">Escolha onde colar.</span>}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
          <span className="text-sm text-slate-600">{targets.length} talhão(ões) · {whole.format(area)} ha{excluded.size ? ` · ${excluded.size} exceção(ões)` : ""}</span>
          <div className="flex gap-2">
            <button className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold" onClick={onClose} type="button">Cancelar</button>
            <button className="rounded-lg bg-emerald-800 px-3 py-1.5 text-sm font-bold text-white disabled:opacity-60" disabled={!targets.length || !sourceRow || (mode !== "linha" && !stage) || (mode === "coluna" && !activeProduct)} onClick={apply} type="button">Colar em {targets.length} talhão(ões)</button>
          </div>
        </div>
      </div>
    </div>
  );
}
