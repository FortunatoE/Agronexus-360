"use client";

import { useEffect, useMemo, useState } from "react";
import { useUnsavedEdits } from "@/lib/unsaved-edits";
import { PlanningLog } from "@/components/planning-log";
import type { StoredPlotBase } from "@/lib/plot-base";
import {
  buildBalance,
  systemCultures,
  materialKey,
  purchaseKey,
  purchaseStatus,
  type BalanceRow,
  type ControlDoc,
  type MoveRow,
  type PlotPlan,
  type PurchaseLine,
  type StockRow,
  type StoredDoc,
} from "@/lib/planning-sheets";

// Controle de adubos e corretivos: planejado (corretivos + adubação, dose × área da
// base) contra estoque de passagem, movimentações entre núcleos e pedidos SAP.
type Version = { revision: number; size: number; updatedBy: string; updatedAt: string };
type Tab = "balanco" | "pedidos" | "passagem" | "movimentacoes" | "depara";
type Purchases = { rows: PurchaseLine[]; centers: Record<string, string>; importedAt: string | null; fileName: string };

const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
const tons = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const select = "rounded-lg border border-slate-300 px-2 py-1.5 text-sm font-normal";
const button = "rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold";
const cell = "w-full min-w-0 rounded border border-slate-300 px-1.5 py-0.5 text-xs";
const t = (kg: number) => (kg ? tons.format(kg / 1000) : "—");

async function api<T>(query: string, body?: object): Promise<T> {
  const response = await fetch(`/api/imports?${query}`, body
    ? { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    : { credentials: "include" });
  const result = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(result.error || "Não foi possível acessar o controle.");
  return result;
}
const kgOf = (text: string) => {
  const raw = text.trim();
  const value = raw.includes(",") || /^\d{1,3}(\.\d{3})+$/.test(raw) ? raw.replace(/\./g, "").replace(",", ".") : raw;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

async function exportControl(balance: BalanceRow[], purchases: PurchaseLine[], control: ControlDoc, nucleusOf: (center: string) => string) {
  const XLSX = await import("xlsx");
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(balance.map((row) => ({
    MATERIAL: row.material, TIPO: row.kind, NUCLEO: row.nucleus,
    "PLANEJADO (kg)": row.planned, "PLANEJADO SAFRA (kg)": row.plannedSafra, "PLANEJADO SAFRINHA (kg)": row.plannedSafrinha,
    "EST. PASSAGEM (kg)": row.stock, "ENTRADAS (kg)": row.moveIn, "SAÍDAS (kg)": row.moveOut,
    "COMPRADO (kg)": row.ordered, "ENTREGUE (kg)": row.delivered, "A ENTREGAR (kg)": row.toDeliver,
    "DISPONÍVEL (kg)": row.available, "FALTA / SOBRA (kg)": row.gap, "DEMANDA P/ COMPRA (kg)": row.demand, "% COBERTO": row.coverage ?? "",
  }))), "Balanço");
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(purchases.map((line) => ({ PEDIDO: line.doc, ITEM: line.item, DATA: line.date, CENTRO: line.center, NUCLEO: nucleusOf(line.center), FORNECEDOR: line.supplier, MATERIAL: line.material, "PEDIDO (kg)": line.quantity, "ENTREGUE (kg)": line.delivered, "SALDO (kg)": line.balance, LIBERAÇÃO: line.status }))), "Pedidos SAP");
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(control.stock.map((row) => ({ NUCLEO: row.nucleus, MATERIAL: row.material, CICLO: row.cycle, "QUANTIDADE (kg)": row.quantity, OBS: row.note }))), "Passagem");
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(control.movements.map((row) => ({ DATA: row.date, MATERIAL: row.material, NOTA: row.document, ORIGEM: row.from, DESTINO: row.to, "VOLUME (kg)": row.quantity, CICLO: row.cycle, OBS: row.note }))), "Movimentações");
  XLSX.writeFile(book, `controle-adubos-corretivos-${control.season.replace("/", "-")}.xlsx`);
}

export function InputControlView({ isAdmin }: { isAdmin: boolean }) {
  const [doc, setDoc] = useState<StoredDoc<ControlDoc> | null | undefined>(undefined);
  const [draft, setDraft] = useState<StoredDoc<ControlDoc> | null>(null);
  // Cancelar e trocar de tela perguntam antes de descartar uma edição com alterações.
  const { confirmDiscard } = useUnsavedEdits(draft, doc);
  const [plans, setPlans] = useState<{ corretivos: PlotPlan | null; adubacao: PlotPlan | null } | null>(null);
  const [base, setBase] = useState<StoredPlotBase | null>(null);
  const [purchases, setPurchases] = useState<Purchases | null>(null);
  const [tab, setTab] = useState<Tab>("balanco");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [nucleus, setNucleus] = useState("");
  const [material, setMaterial] = useState("");
  const [kind, setKind] = useState("");
  const [cycle, setCycle] = useState("");
  const [culture, setCulture] = useState("");
  const [onlyGap, setOnlyGap] = useState(false);
  const [byNucleus, setByNucleus] = useState(false);
  const [search, setSearch] = useState("");
  const [issuedFrom, setIssuedFrom] = useState("");

  useEffect(() => {
    let alive = true;
    const loadPlan = (name: string) => api<{ doc: PlotPlan | null }>(`kind=planejamento&doc=${name}`).then((loaded) => loaded.doc).catch(() => null);
    Promise.all([
      api<{ doc: StoredDoc<ControlDoc> | null }>("kind=planejamento&doc=controle"),
      loadPlan("corretivos"),
      loadPlan("adubacao"),
      api<{ base: StoredPlotBase | null }>("kind=talhoes").then((result) => result.base).catch(() => null),
      api<Purchases>("kind=planejamento&purchases=1").catch(() => ({ rows: [], centers: {}, importedAt: null, fileName: "" })),
    ])
      .then(([control, corretivos, adubacao, plotBase, purchaseData]) => {
        if (!alive) return;
        setDoc(control.doc);
        setPlans({ corretivos, adubacao });
        setBase(plotBase);
        setPurchases(purchaseData);
      })
      .catch((reason) => alive && setError(reason instanceof Error ? reason.message : "Falha ao carregar."));
    return () => {
      alive = false;
    };
  }, []);

  const current = draft || doc;
  const result = useMemo(() => (current && plans && purchases
    ? buildBalance({ corretivos: plans.corretivos, adubacao: plans.adubacao, plots: base?.plots || [], control: current, purchases: purchases.rows, centers: purchases.centers, cycle, culture })
    : null), [current, plans, purchases, base, cycle, culture]);
  const cultures = useMemo(() => systemCultures(base?.plots || []), [base]);
  const centers = useMemo(() => ({ ...(purchases?.centers || {}), ...(current?.centers || {}) }), [purchases, current]);
  const nucleusOf = (center: string) => centers[center] || "";
  const resolved = (name: string) => current?.materials[materialKey(name)] || name;
  const nuclei = [...new Set([...(base?.plots || []).map((plot) => plot.nucleus), ...Object.values(centers)])].filter(Boolean).sort();
  const knownMaterials = [...new Set([...(result?.plannedMaterials || []), ...(purchases?.rows || []).map((line) => line.material), ...(current?.stock || []).map((row) => row.material), ...(current?.movements || []).map((row) => row.material)])].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const rows = (result?.rows || []).filter((row) => (!nucleus || row.nucleus === nucleus) && (!material || row.material === material) && (!kind || row.kind === kind) && (!onlyGap || row.gap > 0.5));
  const materialsInRows = [...new Set((result?.rows || []).map((row) => row.material))].sort((a, b) => a.localeCompare(b, "pt-BR"));

  async function save() {
    if (!draft) return;
    setBusy(true);
    setError("");
    try {
      const saved = await api<{ revision: number; size: number }>("kind=planejamento", { action: "save", doc: "controle", payload: draft, baseRevision: draft.revision });
      setDoc((await api<{ doc: StoredDoc<ControlDoc> | null }>("kind=planejamento&doc=controle")).doc);
      setDraft(null);
      setVersions(null);
      setNotice(`Controle salvo (versão ${saved.revision}).`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao salvar.");
    } finally {
      setBusy(false);
    }
  }
  async function toggleVersions() {
    if (versions) return setVersions(null);
    try {
      setVersions((await api<{ versions: Version[] }>("kind=planejamento&doc=controle&history=1")).versions);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao carregar versões.");
    }
  }
  async function restore(revision: number) {
    if (!doc) return;
    try {
      const restored = await api<{ doc: ControlDoc }>(`kind=planejamento&doc=controle&version=${revision}`);
      setDraft({ ...doc, ...restored.doc, revision: doc.revision, updatedBy: doc.updatedBy, updatedAt: doc.updatedAt });
      setVersions(null);
      setNotice(`Versão ${revision} aberta para edição. Confira e salve para torná-la a atual.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao abrir a versão.");
    }
  }

  const edit = (changes: Partial<ControlDoc>) => draft && setDraft({ ...draft, ...changes });
  const setStock = (id: string, changes: Partial<StockRow>) => draft && edit({ stock: draft.stock.map((row) => (row.id === id ? { ...row, ...changes } : row)) });
  const setMove = (id: string, changes: Partial<MoveRow>) => draft && edit({ movements: draft.movements.map((row) => (row.id === id ? { ...row, ...changes } : row)) });
  const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}`;
  const mapMaterial = (from: string, to: string) => {
    if (!draft) return;
    const materials = { ...draft.materials };
    if (to && materialKey(to) !== materialKey(from)) materials[materialKey(from)] = to;
    else delete materials[materialKey(from)];
    edit({ materials });
  };
  const mapCenter = (code: string, value: string) => {
    if (!draft) return;
    const next = { ...draft.centers };
    if (value) next[code] = value.toUpperCase();
    else delete next[code];
    edit({ centers: next });
  };

  if ((doc === undefined || !plans || !purchases) && !error) return <p className="text-sm text-slate-500">Carregando…</p>;

  // Subtotais por material (ou por núcleo).
  const groupKey = (row: BalanceRow) => (byNucleus ? row.nucleus : row.material);
  const ordered = [...rows].sort((a, b) => groupKey(a).localeCompare(groupKey(b), "pt-BR") || (byNucleus ? a.material.localeCompare(b.material, "pt-BR") : a.nucleus.localeCompare(b.nucleus, "pt-BR")));
  const groups = [...new Set(ordered.map(groupKey))].map((key) => ({ key, rows: ordered.filter((row) => groupKey(row) === key) }));
  const sum = (list: BalanceRow[], pick: (row: BalanceRow) => number) => list.reduce((total, row) => total + pick(row), 0);
  const totalsRow = (list: BalanceRow[]) => {
    const planned = sum(list, (row) => row.planned);
    const available = sum(list, (row) => row.available);
    return { planned, stock: sum(list, (row) => row.stock), moves: sum(list, (row) => row.moveIn - row.moveOut), ordered: sum(list, (row) => row.ordered), delivered: sum(list, (row) => row.delivered), toDeliver: sum(list, (row) => row.toDeliver), available, gap: planned - available, demand: sum(list, (row) => row.demand), coverage: planned ? Math.round((available / planned) * 1000) / 10 : null };
  };
  const numbers = (values: ReturnType<typeof totalsRow>, bold = false) => (
    <>
      <td className="px-2 py-1 text-right tabular-nums">{t(values.planned)}</td>
      <td className="px-2 py-1 text-right tabular-nums">{t(values.stock)}</td>
      <td className="px-2 py-1 text-right tabular-nums">{values.moves ? `${values.moves > 0 ? "+" : "−"}${tons.format(Math.abs(values.moves) / 1000)}` : "—"}</td>
      <td className="px-2 py-1 text-right tabular-nums">{t(values.ordered)}</td>
      <td className="px-2 py-1 text-right tabular-nums text-slate-600">{t(values.delivered)}</td>
      <td className="px-2 py-1 text-right tabular-nums text-slate-600">{t(values.toDeliver)}</td>
      <td className="px-2 py-1 text-right tabular-nums">{t(values.available)}</td>
      <td className={`px-2 py-1 text-right tabular-nums ${values.gap > 500 ? "text-rose-700" : values.gap < -500 ? "text-sky-800" : "text-emerald-800"} ${bold ? "font-bold" : "font-semibold"}`}>{Math.abs(values.gap) < 500 ? "ok" : `${values.gap > 0 ? "falta " : "sobra "}${tons.format(Math.abs(values.gap) / 1000)}`}</td>
      <td className="px-2 py-1 text-right tabular-nums">{t(values.demand)}</td>
      <td className="px-2 py-1 text-right tabular-nums">{values.coverage === null ? "—" : `${whole.format(values.coverage)}%`}</td>
    </>
  );

  const tabs: [Tab, string][] = [["balanco", "Balanço"], ["pedidos", `Pedidos SAP (${purchases?.rows.length || 0})`], ["passagem", `Estoque de passagem (${current?.stock.length || 0})`], ["movimentacoes", `Movimentações (${current?.movements.length || 0})`], ["depara", "De-para"]];
  const term = search.trim().toLocaleLowerCase("pt-BR");
  const purchaseRows = (purchases?.rows || []).filter((line) => (!nucleus || nucleusOf(line.center) === nucleus) && (!material || materialKey(resolved(line.material)) === materialKey(material)) && (!issuedFrom || (line.date && line.date >= issuedFrom)) && (!term || [line.doc, line.material, line.supplier, line.center].join(" ").toLocaleLowerCase("pt-BR").includes(term)));
  // Tira (ou devolve) do controle todos os pedidos filtrados, ex.: compras para a safra seguinte.
  const setExcluded = (exclude: boolean) => {
    if (!draft) return;
    const keys = new Set(purchaseRows.map(purchaseKey));
    edit({ excluded: exclude ? [...new Set([...draft.excluded, ...keys])] : draft.excluded.filter((key) => !keys.has(key)) });
  };

  return (
    <section className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-3xl text-sm text-slate-600">
            <p>Quanto falta comprar de cada adubo e corretivo por núcleo: o planejado (Corretivos de solo e Adubação, dose × área da base de talhões) contra o estoque de passagem, as movimentações entre núcleos e os pedidos de compra do SAP.</p>
            <p className="mt-1 text-xs text-slate-500">
              {purchases?.importedAt ? `Pedidos SAP: ${purchases.fileName || "Pedidos de compra"} importado em ${dateTime.format(new Date(purchases.importedAt))}` : "Pedidos de compra do SAP ainda não importados"}
              {doc ? ` · controle versão ${doc.revision} · ${doc.updatedBy}${doc.updatedAt ? ` em ${dateTime.format(new Date(doc.updatedAt))}` : ""}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {current && result ? <button className={button} onClick={() => void exportControl(result.rows, purchases?.rows || [], current, nucleusOf)} type="button">Exportar Excel</button> : null}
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
        {draft ? <p className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">Editando: estoque de passagem, movimentações e de-para de materiais e centros. O balanço é recalculado na hora; as alterações só valem depois de salvar.</p> : null}
        {versions ? (
          <ul className="mt-3 grid gap-1 rounded-xl border border-slate-200 p-3 text-sm" aria-label="Versões">
            {versions.map((version) => (
              <li className="flex flex-wrap items-center justify-between gap-2" key={version.revision}>
                <span><strong>Versão {version.revision}</strong> · {version.updatedBy} · {dateTime.format(new Date(version.updatedAt))} · {version.size} lançamento(s){version.revision === doc?.revision ? <span className="ml-1 text-xs text-emerald-800">(atual)</span> : null}</span>
                {isAdmin && version.revision !== doc?.revision ? <button className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold" onClick={() => void restore(version.revision)} type="button">Restaurar (abre a edição)</button> : null}
              </li>
            ))}
          </ul>
        ) : null}
        {result?.unlinkedCenters.length ? (
          <p className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
            <strong>Pedidos de centro sem núcleo (fora do balanço):</strong> {result.unlinkedCenters.map((item) => `${item.center} (${t(item.quantity)} t)`).join(", ")}. Informe o núcleo na aba De-para.
          </p>
        ) : null}
        {result?.unplannedMaterials.length ? (
          <p className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
            <strong>{result.unplannedMaterials.length} material(is) comprado(s) sem planejamento com o mesmo nome:</strong> {result.unplannedMaterials.slice(0, 8).map((item) => `${item.material} (${t(item.quantity)} t)`).join(", ")}{result.unplannedMaterials.length > 8 ? "…" : ""}. Se for o mesmo produto de um material planejado, vincule na aba De-para.
          </p>
        ) : null}
      </section>
      {showLog ? <PlanningLog initialSource="planejamento" onClose={() => setShowLog(false)} /> : null}
      {doc === null ? <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">O controle ainda não foi criado.</section> : null}

      {current ? (
        <>
          <datalist id="controle-materiais">{knownMaterials.map((item) => <option key={item} value={item} />)}</datalist>
          <datalist id="controle-nucleos">{nuclei.map((item) => <option key={item} value={item} />)}</datalist>
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Visão">
            {tabs.map(([key, label]) => (
              <button aria-selected={tab === key} className={`rounded-xl px-4 py-2 text-sm font-bold ${tab === key ? "bg-emerald-800 text-white" : "border border-slate-300 bg-white text-slate-700"}`} key={key} onClick={() => setTab(key)} role="tab" type="button">{label}</button>
            ))}
          </div>

          {tab === "balanco" || tab === "pedidos" ? (
            <div className="flex flex-wrap items-end gap-2">
              <label className="grid gap-1 text-xs font-semibold">Núcleo<select className={select} onChange={(event) => setNucleus(event.target.value)} value={nucleus}><option value="">Todos</option>{nuclei.map((item) => <option key={item}>{item}</option>)}</select></label>
              <label className="grid gap-1 text-xs font-semibold">Material<select className={select} onChange={(event) => setMaterial(event.target.value)} value={material}><option value="">Todos</option>{materialsInRows.map((item) => <option key={item}>{item}</option>)}</select></label>
              {tab === "balanco" ? (
                <>
                  <label className="grid gap-1 text-xs font-semibold">Ciclo<select className={select} onChange={(event) => setCycle(event.target.value)} value={cycle}><option value="">Todos</option><option>Safra</option><option>Safrinha</option></select></label>
                  <label className="grid gap-1 text-xs font-semibold">Cultura<select className={select} onChange={(event) => setCulture(event.target.value)} value={culture}><option value="">Todas</option>{cultures.map((item) => <option key={item}>{item}</option>)}</select></label>
                  <label className="grid gap-1 text-xs font-semibold">Tipo<select className={select} onChange={(event) => setKind(event.target.value)} value={kind}><option value="">Todos</option><option>Corretivos</option><option>Adubação</option><option>Sem planejamento</option></select></label>
                  <label className="flex items-center gap-1.5 pb-2 text-sm"><input checked={onlyGap} onChange={(event) => setOnlyGap(event.target.checked)} type="checkbox" />Só com falta</label>
                  <label className="flex items-center gap-1.5 pb-2 text-sm"><input checked={byNucleus} onChange={(event) => setByNucleus(event.target.checked)} type="checkbox" />Agrupar por núcleo</label>
                </>
              ) : <label className="grid gap-1 text-xs font-semibold">Buscar<input className={select} onChange={(event) => setSearch(event.target.value)} placeholder="Pedido, material, fornecedor" value={search} /></label>}
              <label className="grid gap-1 text-xs font-semibold" title="Pedidos emitidos antes desta data já estão no estoque de passagem">Pedidos a partir de
                {draft ? <input className={select} onChange={(event) => edit({ purchasesFrom: event.target.value })} type="date" value={draft.purchasesFrom} /> : <span className="py-1.5 text-sm font-normal">{current.purchasesFrom ? current.purchasesFrom.split("-").reverse().join("/") : "todos"}</span>}
              </label>
              {result && (result.skipped.beforeCutoff || result.skipped.excluded) ? <span className="pb-2 text-xs text-slate-500">Fora do balanço: {result.skipped.beforeCutoff} pedido(s) antes do corte, {result.skipped.excluded} excluído(s)</span> : null}
            </div>
          ) : null}

          {tab === "balanco" && (cycle || culture) ? (
            <p className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-950" role="status">
              Planejado só {[cycle && `da ${cycle.toLowerCase()}`, culture && `dos talhões com ${culture} ${cycle ? "nesse ciclo" : "(safra ou safrinha)"}`].filter(Boolean).join(" e ")}.
              {cycle ? " Passagem e movimentações seguem o ciclo lançado." : ""} Pedidos SAP não têm ciclo nem cultura e entram inteiros{culture ? "; passagem e movimentações também são do núcleo todo, não da cultura" : ""}. Corretivos contam como safra.
            </p>
          ) : null}

          {tab === "balanco" ? (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="max-h-[72vh] overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 z-10 bg-slate-100 text-xs uppercase text-slate-600">
                    <tr>
                      <th className="px-2 py-2">{byNucleus ? "Núcleo / material" : "Material / núcleo"}</th>
                      {["Planejado", "Est. passagem", "Moviment.", "Comprado SAP", "Entregue", "A entregar", "Disponível", "Falta / sobra", "Demanda p/ compra", "% coberto"].map((head) => <th className="px-2 py-2 text-right" key={head}>{head}</th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {groups.map((group) => (
                      <GroupBlock key={group.key}>
                        <tr className="bg-emerald-50/70 font-semibold">
                          <td className="px-2 py-1.5">{group.key}{!byNucleus ? <span className="ml-2 text-xs font-normal text-slate-500">{group.rows[0].kind}</span> : null}</td>
                          {numbers(totalsRow(group.rows), true)}
                        </tr>
                        {group.rows.map((row) => (
                          <tr key={`${row.nucleus}|${row.material}`} title={row.plannedSafrinha ? `Safra ${t(row.plannedSafra)} t · Safrinha ${t(row.plannedSafrinha)} t` : undefined}>
                            <td className="py-1 pl-6 pr-2 text-xs">{byNucleus ? row.material : row.nucleus}</td>
                            {numbers({ planned: row.planned, stock: row.stock, moves: row.moveIn - row.moveOut, ordered: row.ordered, delivered: row.delivered, toDeliver: row.toDeliver, available: row.available, gap: row.gap, demand: row.demand, coverage: row.coverage })}
                          </tr>
                        ))}
                      </GroupBlock>
                    ))}
                  </tbody>
                  <tfoot className="sticky bottom-0 bg-slate-50 text-xs font-bold">
                    <tr><td className="px-2 py-1.5">Total ({rows.length} linha(s))</td>{numbers(totalsRow(rows), true)}</tr>
                  </tfoot>
                </table>
              </div>
              <p className="mt-2 text-xs text-slate-500">Valores em toneladas. Disponível = passagem + entradas − saídas + comprado (pedidos SAP emitidos a partir da data de corte, entregues ou não, menos os excluídos). Demanda p/ compra = planejado − disponível, quando positivo. Os pedidos SAP não informam o ciclo, por isso o balanço é da safra inteira (safra + safrinha); passe o mouse na linha para ver o planejado por ciclo.</p>
            </section>
          ) : null}

          {tab === "pedidos" ? (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-3 flex flex-wrap items-end gap-2">
                <label className="grid gap-1 text-xs font-semibold">Emitidos a partir de<input className={select} onChange={(event) => setIssuedFrom(event.target.value)} type="date" value={issuedFrom} /></label>
                <span className="pb-2 text-xs text-slate-500">{purchaseRows.length} pedido(s) · {t(purchaseRows.reduce((total, line) => total + line.quantity, 0))} t</span>
                {draft ? (
                  <>
                    <button className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold" onClick={() => setExcluded(true)} type="button">Tirar os filtrados do controle</button>
                    <button className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold" onClick={() => setExcluded(false)} type="button">Voltar os filtrados ao controle</button>
                  </>
                ) : null}
              </div>
              <div className="max-h-[72vh] overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 bg-slate-100 text-xs uppercase text-slate-600">
                    <tr>{["Situação", "Pedido", "Data", "Centro", "Núcleo", "Fornecedor", "Material SAP", "No balanço como", "Pedido (t)", "Entregue (t)", "Saldo (t)", "Liberação"].map((head) => <th className={`px-2 py-2 ${head.includes("(t)") ? "text-right" : ""}`} key={head}>{head}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {purchaseRows.map((line) => (
                      <tr className={purchaseStatus(current, line) === "controle" ? undefined : "bg-slate-50 text-slate-400"} key={`${line.doc}|${line.item}|${line.center}`}>
                        <td className="whitespace-nowrap px-2 py-1 text-xs">
                          {draft ? (
                            <label className="flex items-center gap-1">
                              <input checked={!draft.excluded.includes(purchaseKey(line))} onChange={(event) => edit({ excluded: event.target.checked ? draft.excluded.filter((key) => key !== purchaseKey(line)) : [...draft.excluded, purchaseKey(line)] })} type="checkbox" />
                              {purchaseStatus(current, line) === "antes do corte" ? "antes do corte" : "no controle"}
                            </label>
                          ) : purchaseStatus(current, line) === "controle" ? "no controle" : purchaseStatus(current, line)}
                        </td>
                        <td className="px-2 py-1 text-xs">{line.doc}/{line.item}</td>
                        <td className="whitespace-nowrap px-2 py-1 text-xs">{line.date ? line.date.split("-").reverse().join("/") : ""}</td>
                        <td className="px-2 py-1 text-xs">{line.center}</td>
                        <td className="px-2 py-1 text-xs">{nucleusOf(line.center) || <span className="text-amber-700">sem núcleo</span>}</td>
                        <td className="px-2 py-1 text-xs">{line.supplier}</td>
                        <td className="px-2 py-1 text-xs">{line.material}</td>
                        <td className="px-2 py-1 text-xs">{resolved(line.material) !== line.material ? resolved(line.material) : result?.plannedMaterials.some((name) => materialKey(name) === materialKey(line.material)) ? <span className="text-slate-400">mesmo nome</span> : <span className="text-amber-700">sem planejamento</span>}</td>
                        <td className="px-2 py-1 text-right tabular-nums">{t(line.quantity)}</td>
                        <td className="px-2 py-1 text-right tabular-nums">{t(line.delivered)}</td>
                        <td className="px-2 py-1 text-right tabular-nums">{t(line.balance)}</td>
                        <td className="px-2 py-1 text-xs">{line.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-xs text-slate-500">Linhas de fertilizantes e corretivos da safra {current.season} no relatório de pedidos de compra do SAP (tela Importações), sem as eliminadas. Atualiza a cada importação. Pedidos emitidos antes da data de corte já estão no estoque de passagem e não somam de novo; desmarque um pedido (em Editar) para tirá-lo do controle, por exemplo uma compra para a safra seguinte.</p>
            </section>
          ) : null}

          {tab === "passagem" ? (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-slate-600">Estoque que sobrou da safra anterior em cada núcleo (kg).</p>
                {draft ? <button className="rounded-lg border border-emerald-700 px-3 py-1.5 text-sm font-semibold text-emerald-800" onClick={() => edit({ stock: [{ id: newId("p"), nucleus: nucleus || "", material: "", cycle: "Safra", quantity: 0, note: "" }, ...draft.stock] })} type="button">+ Linha</button> : null}
              </div>
              <div className="mt-3 max-h-[70vh] overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 bg-slate-100 text-xs uppercase text-slate-600"><tr>{["Núcleo", "Material", "Ciclo", "Quantidade (kg)", "Observação", ""].map((head, index) => <th className="px-2 py-2" key={index}>{head}</th>)}</tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {current.stock.map((row) => (
                      <tr key={row.id}>
                        <td className="w-28 px-2 py-1">{draft ? <input aria-label="Núcleo" className={cell} list="controle-nucleos" onChange={(event) => setStock(row.id, { nucleus: event.target.value.toUpperCase() })} value={row.nucleus} /> : row.nucleus}</td>
                        <td className="px-2 py-1">{draft ? <input aria-label="Material" className={cell} list="controle-materiais" onChange={(event) => setStock(row.id, { material: event.target.value })} value={row.material} /> : <>{row.material}{resolved(row.material) !== row.material ? <span className="ml-1 text-xs text-slate-500">→ {resolved(row.material)}</span> : null}</>}</td>
                        <td className="w-28 px-2 py-1">{draft ? <select aria-label="Ciclo" className={cell} onChange={(event) => setStock(row.id, { cycle: event.target.value })} value={row.cycle}><option>Safra</option><option>Safrinha</option></select> : row.cycle}</td>
                        <td className="w-36 px-2 py-1 text-right tabular-nums">{draft ? <input aria-label="Quantidade" className={`${cell} text-right`} inputMode="decimal" onChange={(event) => setStock(row.id, { quantity: kgOf(event.target.value) })} value={row.quantity || ""} /> : whole.format(row.quantity)}</td>
                        <td className="px-2 py-1 text-xs">{draft ? <input aria-label="Observação" className={cell} onChange={(event) => setStock(row.id, { note: event.target.value })} value={row.note} /> : row.note}</td>
                        <td className="w-8 px-1">{draft ? <button aria-label="Excluir linha" className="px-1 text-slate-400 hover:text-rose-700" onClick={() => edit({ stock: draft.stock.filter((other) => other.id !== row.id) })} type="button">×</button> : null}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          {tab === "movimentacoes" ? (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-slate-600">Transferências de adubo e corretivo entre núcleos (kg): saem do balanço da origem e entram no do destino.</p>
                {draft ? <button className="rounded-lg border border-emerald-700 px-3 py-1.5 text-sm font-semibold text-emerald-800" onClick={() => edit({ movements: [{ id: newId("m"), date: new Date().toISOString().slice(0, 10), material: "", document: "", from: "", to: "", quantity: 0, cycle: "Safra", note: "" }, ...draft.movements] })} type="button">+ Movimentação</button> : null}
              </div>
              <div className="mt-3 max-h-[70vh] overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 bg-slate-100 text-xs uppercase text-slate-600"><tr>{["Data", "Material", "Nota", "Origem", "Destino", "Volume (kg)", "Ciclo", "Observação", ""].map((head, index) => <th className="px-2 py-2" key={index}>{head}</th>)}</tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {current.movements.map((row) => (
                      <tr key={row.id}>
                        <td className="w-36 px-2 py-1 text-xs">{draft ? <input aria-label="Data" className={cell} onChange={(event) => setMove(row.id, { date: event.target.value })} type="date" value={row.date} /> : row.date ? row.date.split("-").reverse().join("/") : ""}</td>
                        <td className="px-2 py-1">{draft ? <input aria-label="Material" className={cell} list="controle-materiais" onChange={(event) => setMove(row.id, { material: event.target.value })} value={row.material} /> : row.material}</td>
                        <td className="w-32 px-2 py-1 text-xs">{draft ? <input aria-label="Nota" className={cell} onChange={(event) => setMove(row.id, { document: event.target.value })} value={row.document} /> : row.document}</td>
                        <td className="w-28 px-2 py-1">{draft ? <input aria-label="Origem" className={cell} list="controle-nucleos" onChange={(event) => setMove(row.id, { from: event.target.value.toUpperCase() })} value={row.from} /> : row.from}</td>
                        <td className="w-28 px-2 py-1">{draft ? <input aria-label="Destino" className={cell} list="controle-nucleos" onChange={(event) => setMove(row.id, { to: event.target.value.toUpperCase() })} value={row.to} /> : row.to}</td>
                        <td className="w-32 px-2 py-1 text-right tabular-nums">{draft ? <input aria-label="Volume" className={`${cell} text-right`} inputMode="decimal" onChange={(event) => setMove(row.id, { quantity: kgOf(event.target.value) })} value={row.quantity || ""} /> : whole.format(row.quantity)}</td>
                        <td className="w-28 px-2 py-1">{draft ? <select aria-label="Ciclo" className={cell} onChange={(event) => setMove(row.id, { cycle: event.target.value })} value={row.cycle}><option>Safra</option><option>Safrinha</option></select> : row.cycle}</td>
                        <td className="px-2 py-1 text-xs">{draft ? <input aria-label="Observação" className={cell} onChange={(event) => setMove(row.id, { note: event.target.value })} value={row.note} /> : row.note}</td>
                        <td className="w-8 px-1">{draft ? <button aria-label="Excluir movimentação" className="px-1 text-slate-400 hover:text-rose-700" onClick={() => edit({ movements: draft.movements.filter((other) => other.id !== row.id) })} type="button">×</button> : null}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          {tab === "depara" ? (
            <section className="grid gap-4 xl:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <h3 className="text-sm font-semibold">Materiais</h3>
                <p className="text-xs text-slate-500">Nomes do SAP ou do estoque que são o mesmo produto de um material planejado (ex.: "NP 03-30-0 +9S" → "03-30-00 9S"). Sem vínculo, o material aparece sozinho no balanço.</p>
                <table className="mt-2 w-full text-left text-sm">
                  <thead className="bg-slate-100 text-xs uppercase text-slate-600"><tr><th className="px-2 py-2">Nome no SAP / estoque</th><th className="px-2 py-2">Material planejado</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {[...new Set([...(purchases?.rows || []).map((line) => line.material), ...current.stock.map((row) => row.material), ...current.movements.map((row) => row.material)])]
                      .filter((name) => !result?.plannedMaterials.some((planned) => materialKey(planned) === materialKey(name)))
                      .sort((a, b) => a.localeCompare(b, "pt-BR"))
                      .map((name) => (
                        <tr key={name}>
                          <td className="px-2 py-1 text-xs">{name}</td>
                          <td className="px-2 py-1">
                            {draft ? (
                              <select aria-label={`Material planejado para ${name}`} className={cell} onChange={(event) => mapMaterial(name, event.target.value)} value={current.materials[materialKey(name)] || ""}>
                                <option value="">— sem vínculo —</option>
                                {(result?.plannedMaterials || []).map((planned) => <option key={planned} value={planned}>{planned}</option>)}
                              </select>
                            ) : current.materials[materialKey(name)] || <span className="text-xs text-slate-400">sem vínculo</span>}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <h3 className="text-sm font-semibold">Centros SAP</h3>
                <p className="text-xs text-slate-500">Núcleo de cada centro dos pedidos. Vem do cadastro de dimensões; aqui dá para completar ou corrigir só para este controle.</p>
                <table className="mt-2 w-full text-left text-sm">
                  <thead className="bg-slate-100 text-xs uppercase text-slate-600"><tr><th className="px-2 py-2">Centro</th><th className="px-2 py-2">Núcleo (dimensões)</th><th className="px-2 py-2">Núcleo neste controle</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {[...new Set([...(purchases?.rows || []).map((line) => line.center), ...Object.keys(current.centers)])].filter(Boolean).sort().map((code) => (
                      <tr key={code}>
                        <td className="px-2 py-1 text-xs font-semibold">{code}</td>
                        <td className="px-2 py-1 text-xs">{purchases?.centers[code] || <span className="text-amber-700">—</span>}</td>
                        <td className="px-2 py-1">{draft ? <input aria-label={`Núcleo do centro ${code}`} className={cell} list="controle-nucleos" onChange={(event) => mapCenter(code, event.target.value)} placeholder={purchases?.centers[code] || ""} value={current.centers[code] || ""} /> : current.centers[code] || ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

function GroupBlock({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
