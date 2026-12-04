"use client";

// Aba "Sementes" da base de talhões e variedades. Responde quatro perguntas:
// cotações (mais barata e a que compensa mais), distribuição em bags por
// variedade, o que está fechado e quanto falta, e a sobra informada pelas fazendas.
import { Fragment, useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";
import type { PlotBase } from "@/lib/plot-base";
import {
  analyzeQuotes,
  catalogEntry,
  compareSuppliers,
  compareVarieties,
  type SupplierComparison,
  type VarietyComparison,
  closingMetrics,
  closingSummary,
  defaultThousandSeedWeight,
  leftoverEstimate,
  normalizeOwnSeed,
  normalizePackaging,
  normalizeSpacing,
  parseSeedWorkbook,
  plannedVarietyKeys,
  quoteCoverage,
  plainName,
  seedDistribution,
  seedsPerBagOf,
  varietyKey,
  type QuoteAnalysis,
  type QuoteCoverage,
  type SeedClosing,
  type SeedData,
  type SeedLeftover,
  type SeedQuote,
} from "@/lib/seed-plan";

type View = "cotacoes" | "distribuicao" | "fechamentos" | "sobras" | "premissas";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const whole = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const integer = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const shortDate = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "UTC" });
const input = "w-full min-w-0 rounded-md border border-slate-300 px-1.5 py-0.5 text-xs";
const th = "px-2 py-2 text-left font-semibold";
const td = "px-2 py-1";
const num = "px-2 py-1 text-right tabular-nums";
const fmtMoney = (value: number | null) => (value === null ? "—" : money.format(value));
const dollars = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD" });
const fmtIn = (value: number | null, currency: string) => (value === null ? "—" : currency === "USD" ? dollars.format(value) : money.format(value));
// Dias desde o 1º vencimento pela data de hoje (positivo = já venceu, 0 = vence hoje, null = sem data).
const todayKey = () => new Date().toLocaleDateString("sv-SE");
function daysPastDue(due: string, today = todayKey()) {
  if (!due) return null;
  const diff = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${due}T00:00:00Z`)) / 86_400_000;
  return Number.isFinite(diff) ? Math.round(diff) : null;
}
const dueLabel = (days: number) => (days === 0 ? "Vence hoje" : `Vencido há ${days} dia${days === 1 ? "" : "s"}`);
// Aviso embaixo da data: vermelho quando já venceu, âmbar quando vence hoje.
function DueWarning({ days }: { days: number | null }) {
  if (days === null || days < 0) return null;
  return (
    <span className={`mt-0.5 flex items-center gap-1 text-[10px] font-semibold ${days > 0 ? "text-rose-700" : "text-amber-700"}`}>
      <AlertTriangle aria-hidden="true" className="size-3 shrink-0" />
      {dueLabel(days)}
    </span>
  );
}
const fmtDate = (value: string) => (value ? shortDate.format(new Date(`${value}T00:00:00Z`)) : "—");
// Aceita "8489,38", "8.489,38" e "14.5".
const numberOrNull = (value: string) => {
  const text = value.trim();
  if (!text) return null;
  const n = Number(text.includes(",") ? text.replace(/\./g, "").replace(",", ".") : text);
  return Number.isFinite(n) ? n : null;
};
const numText = (value: number | null) => (value === null ? "" : String(value).replace(".", ","));
let newRows = 0;
const newId = (prefix: string) => `${prefix}-novo-${Date.now()}-${(newRows += 1)}`;

const statusTone: Record<string, string> = {
  Fechada: "bg-emerald-100 text-emerald-900",
  Parcial: "bg-amber-100 text-amber-900",
  "Não fechada": "bg-rose-100 text-rose-800",
  "Sem planejamento": "bg-slate-100 text-slate-700",
};

export function SeedPlanView({ base, editing, onChange }: { base: PlotBase; editing: boolean; onChange: (changes: Partial<SeedData>) => void }) {
  const [view, setView] = useState<View>("cotacoes");
  const [culture, setCulture] = useState("SOJA");
  const [nucleus, setNucleus] = useState("");
  const [varietySearch, setVarietySearch] = useState("");
  const [supplierSearch, setSupplierSearch] = useState("");
  const [rate, setRate] = useState("1");
  const [dollar, setDollar] = useState("");
  const [planning, setPlanning] = useState<"" | "sim" | "nao">("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState("");

  // Base salva antes do espaçamento existir vem sem ele: usa o padrão.
  const spacing = useMemo(() => normalizeSpacing(base.seedSpacing), [base.seedSpacing]);
  const packaging = useMemo(() => normalizePackaging(base.seedPackaging), [base.seedPackaging]);
  const ownSeed = useMemo(() => normalizeOwnSeed(base.seedOwnSeed), [base.seedOwnSeed]);
  // Volume em bags/sacos: na embalagem padrão de cada cultura ou numa embalagem das premissas; com decimais ou arredondado para cima.
  const [volumePack, setVolumePack] = useState("");
  const [roundUp, setRoundUp] = useState(false);
  const packOptions = useMemo(() => {
    const options = new Map<number, string>();
    for (const row of premiseRows) if (!options.has(packaging[row.culture])) options.set(packaging[row.culture], `${seedCode(packaging[row.culture])} (${row.pack})`);
    return [...options.entries()].sort((a, b) => b[0] - a[0]);
  }, [packaging]);
  const targetPack = volumePack && packOptions.some(([value]) => String(value) === volumePack) ? Number(volumePack) : null;
  const volume = (bags: number, culture: string) => {
    const value = targetPack ? (bags * (packaging[culture] ?? targetPack)) / targetPack : bags;
    return roundUp ? Math.ceil(value - 1e-9) : Math.round(value * 100) / 100;
  };
  const fmtVolume = (value: number) => (roundUp ? integer.format(value) : decimal.format(value));
  const volumeUnit = targetPack ? `${packOptions.find(([value]) => value === targetPack)?.[1].replace(/^.*\((.*)\)$/, "$1") === "bag" ? "bags" : "sacos"} de ${seedCode(targetPack)}` : "bags/sacos";
  const quotes = useMemo(() => base.seedQuotes ?? [], [base.seedQuotes]);
  const closings = useMemo(() => base.seedClosings ?? [], [base.seedClosings]);
  const leftovers = useMemo(() => base.seedLeftovers ?? [], [base.seedLeftovers]);
  const distribution = useMemo(() => seedDistribution(base.plots, base.varieties, spacing, packaging, ownSeed), [base.plots, ownSeed, packaging, spacing, base.varieties]);
  const summary = useMemo(() => closingSummary(distribution, closings, base.varieties, packaging), [closings, distribution, packaging, base.varieties]);
  const monthlyRate = (numberOrNull(rate) ?? 0) / 100;
  const dollarRate = numberOrNull(dollar);
  const hasDollarQuotes = quotes.some((quote) => quote.currency === "USD");
  const analysis = useMemo(() => analyzeQuotes(quotes, base.varieties, monthlyRate, new Date(), dollarRate, spacing), [spacing, base.varieties, dollarRate, monthlyRate, quotes]);

  // Filtros separados: variedade (todas as abas) e fornecedor (cotações e fechamentos).
  const varietyTerm = plainName(varietySearch);
  const supplierTerm = plainName(supplierSearch);
  const varietyOk = (value: string) => !varietyTerm || plainName(value).includes(varietyTerm);
  const supplierOk = (value: string) => !supplierTerm || plainName(value).includes(supplierTerm);
  const showSupplierFilter = view === "cotacoes" || view === "fechamentos";
  const nuclei = [...new Set([...distribution.map((row) => row.nucleus), ...closings.map((row) => row.nucleus), ...leftovers.map((row) => row.nucleus)].filter(Boolean))].sort();
  const cultureOk = (value: string) => !culture || value === culture;
  const suppliers = [...new Set([...quotes.map((row) => row.supplier), ...closings.map((row) => row.supplier)].map((value) => value.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));

  // Variedade do catálogo preenche o sem/m (e a cultura) sozinha, sem apagar um sem/m digitado à mão.
  const setQuote = (id: string, changes: Partial<SeedQuote>) =>
    onChange({
      seedQuotes: quotes.map((row) => {
        if (row.id !== id) return row;
        if (changes.variety === undefined) return { ...row, ...changes };
        const before = catalogEntry(base.varieties, row.variety);
        const after = catalogEntry(base.varieties, changes.variety);
        const typedByHand = row.seedsPerMeter !== null && row.seedsPerMeter !== (before?.seedsPerMeter ?? null);
        return {
          ...row,
          ...changes,
          ...(after?.seedsPerMeter && !typedByHand ? { seedsPerMeter: after.seedsPerMeter } : {}),
          ...(after?.culture ? { culture: after.culture } : {}),
        };
      }),
    });
  const planned = useMemo(() => plannedVarietyKeys(distribution, base.varieties), [base.varieties, distribution]);
  const isPlanned = (culture: string, variety: string) => planned.has(varietyKey(base.varieties, culture, variety));
  // Fazenda da base preenche o núcleo; variedade do catálogo preenche o sem/m (sem apagar o digitado).
  const farmNucleus = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const plot of base.plots) if (plot.farm && plot.nucleus) map.set(plainName(plot.farm), new Set([...(map.get(plainName(plot.farm)) || []), plot.nucleus]));
    return map;
  }, [base.plots]);
  const farms = useMemo(() => [...new Set(base.plots.map((plot) => plot.farm).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")), [base.plots]);
  const setClosing = (id: string, changes: Partial<SeedClosing>) =>
    onChange({
      seedClosings: closings.map((row) => {
        if (row.id !== id) return row;
        const next = { ...row, ...changes };
        if (changes.farm !== undefined) {
          const nuclei = farmNucleus.get(plainName(changes.farm));
          if (nuclei?.size === 1) next.nucleus = [...nuclei][0];
        }
        if (changes.variety !== undefined) {
          const before = catalogEntry(base.varieties, row.variety);
          const after = catalogEntry(base.varieties, changes.variety);
          const typedByHand = row.seedsPerMeter !== null && row.seedsPerMeter !== (before?.seedsPerMeter ?? null);
          if (after?.seedsPerMeter && !typedByHand) next.seedsPerMeter = after.seedsPerMeter;
          if (after?.culture) next.culture = after.culture;
        }
        return next;
      }),
    });
  const setLeftover = (id: string, changes: Partial<SeedLeftover>) => onChange({ seedLeftovers: leftovers.map((row) => (row.id === id ? { ...row, ...changes } : row)) });
  const toggle = (key: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  async function importWorkbook(file: File) {
    const XLSX = await import("xlsx");
    const book = XLSX.read(await file.arrayBuffer(), { cellDates: true });
    const sheets = book.SheetNames.map((name) => ({ name, rows: XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[name], { header: 1, raw: true, defval: null }) }));
    const parsed = parseSeedWorkbook(sheets);
    if (!parsed.found.length) {
      setNotice("Nenhuma aba de sementes encontrada (SEM SOJA / SEM ALG / SEM MILHO: cotação, fechamento ou sobra de semente).");
      return;
    }
    const changes: Partial<SeedData> = {};
    if (parsed.seedQuotes.length) changes.seedQuotes = parsed.seedQuotes;
    if (parsed.seedClosings.length) changes.seedClosings = parsed.seedClosings;
    if (parsed.seedLeftovers.length) changes.seedLeftovers = parsed.seedLeftovers;
    onChange(changes);
    setNotice(`Carregado de ${parsed.found.join(", ")}: ${parsed.seedQuotes.length} cotações, ${parsed.seedClosings.length} fechamentos e ${parsed.seedLeftovers.length} linhas de sobra. Confira e salve para gravar.`);
  }

  const tabs: [View, string][] = [
    ["cotacoes", `Cotações (${quotes.length})`],
    ["distribuicao", "Distribuição"],
    ["fechamentos", "Fechado × falta fechar"],
    ["sobras", `Sobra de semente (${leftovers.filter((row) => row.kg).length})`],
    ["premissas", "Premissas"],
  ];

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div aria-label="Sementes" className="flex flex-wrap gap-2 border-b border-slate-200 pb-3" role="tablist">
        {tabs.map(([key, label]) => (
          <button aria-selected={view === key} className={`rounded-xl px-3 py-1.5 text-sm font-bold ${view === key ? "bg-emerald-700 text-white" : "bg-white text-slate-600 hover:bg-slate-100"}`} key={key} onClick={() => setView(key)} role="tab" type="button">{label}</button>
        ))}
      </div>

      {view !== "premissas" ? <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-xs font-semibold">Cultura<select className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm font-normal" onChange={(event) => setCulture(event.target.value)} value={culture}><option value="SOJA">Soja</option><option value="ALGODÃO">Algodão</option><option value="MILHO">Milho</option><option value="">Todas</option></select></label>
        {view !== "cotacoes" ? <label className="grid gap-1 text-xs font-semibold">Núcleo<select className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm font-normal" onChange={(event) => setNucleus(event.target.value)} value={nucleus}><option value="">Todos</option>{nuclei.map((item) => <option key={item}>{item}</option>)}</select></label> : null}
        <label className="grid gap-1 text-xs font-semibold">Variedade<input className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm font-normal" onChange={(event) => setVarietySearch(event.target.value)} placeholder="Digite para filtrar" value={varietySearch} /></label>
        {showSupplierFilter ? <label className="grid gap-1 text-xs font-semibold">Fornecedor<input className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm font-normal" list="sementes-fornecedores" onChange={(event) => setSupplierSearch(event.target.value)} placeholder="Digite para filtrar" value={supplierSearch} /><datalist id="sementes-fornecedores">{suppliers.map((item) => <option key={item} value={item} />)}</datalist></label> : null}
        {view === "distribuicao" || view === "fechamentos" ? <label className="grid gap-1 text-xs font-semibold">Ver em<select className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm font-normal" onChange={(event) => setVolumePack(event.target.value)} value={targetPack ? volumePack : ""}><option value="">Embalagem de cada cultura</option>{packOptions.map(([value, label]) => <option key={value} value={String(value)}>{label}</option>)}</select></label> : null}
        {view === "distribuicao" || view === "fechamentos" ? <label className="grid gap-1 text-xs font-semibold">Volume<select className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm font-normal" onChange={(event) => setRoundUp(event.target.value === "cima")} value={roundUp ? "cima" : "decimais"}><option value="decimais">Com casas decimais</option><option value="cima">Arredondar para cima</option></select></label> : null}
        {view === "cotacoes" ? <label className="grid gap-1 text-xs font-semibold">Planejamento<select className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm font-normal" onChange={(event) => setPlanning(event.target.value as "" | "sim" | "nao")} value={planning}><option value="">Todas</option><option value="sim">Planejadas</option><option value="nao">Sem planejamento</option></select></label> : null}
        {view === "cotacoes" ? <label className="grid gap-1 text-xs font-semibold">Taxa (% a.m.)<input className="w-24 rounded-lg border border-slate-300 px-2 py-1.5 text-sm font-normal" inputMode="decimal" onChange={(event) => setRate(event.target.value)} value={rate} /></label> : null}
        {view === "cotacoes" ? <label className="grid gap-1 text-xs font-semibold">Dólar (R$ por US$)<input className={`w-28 rounded-lg border px-2 py-1.5 text-sm font-normal ${hasDollarQuotes && !dollarRate ? "border-amber-400 bg-amber-50" : "border-slate-300"}`} inputMode="decimal" onChange={(event) => setDollar(event.target.value)} placeholder="ex.: 5,40" value={dollar} /></label> : null}
        {editing ? (
          <label className="ml-auto cursor-pointer rounded-lg border border-emerald-700 px-3 py-1.5 text-xs font-bold text-emerald-800">
            Carregar sementes da planilha
            <input accept=".xlsx,.xls" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void importWorkbook(file); }} type="file" />
          </label>
        ) : null}
      </div> : null}
      {notice ? <p className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-xs text-emerald-900">{notice}</p> : null}

      {view === "cotacoes" ? (
        <QuotesView
          analysis={analysis.filter((row) => cultureOk(row.culture) && varietyOk(row.variety) && supplierOk(row.supplier) && (!planning || isPlanned(row.culture, row.variety) === (planning === "sim")))}
          catalogRate={(variety) => catalogEntry(base.varieties, variety)?.seedsPerMeter ?? null}
          isPlanned={isPlanned}
          editing={editing}
          onAdd={() => onChange({ seedQuotes: [...quotes, { id: newId("cotacao"), culture: culture || "SOJA", variety: "", supplier: "", status: "COTAÇÃO", seedsPerMeter: null, seedsPerBag: packaging[culture || "SOJA"], currency: "BRL", bagPrice: null, freight: "CIF", freightPerBag: null, dueDate: "", pickup: "", note: "" }] })}
          onRemove={(id) => onChange({ seedQuotes: quotes.filter((row) => row.id !== id) })}
          rate={monthlyRate}
          setQuote={setQuote}
          spacing={spacing}
          coverage={(row) => quoteCoverage(row, distribution, summary, base.varieties, spacing, packaging)}
          varieties={base.varieties}
        />
      ) : null}

      {view === "distribuicao" ? <DistributionView expanded={expanded} fmtVolume={fmtVolume} rows={distribution.filter((row) => cultureOk(row.culture) && (!nucleus || row.nucleus === nucleus) && varietyOk(row.variety)).map((row) => ({ ...row, bags: volume(row.bags, row.culture), bagsToBuy: volume(row.bagsToBuy, row.culture) }))} toggle={toggle} unit={volumeUnit} /> : null}

      {view === "fechamentos" ? (
        <ClosingsView
          fmtVolume={fmtVolume}
          unit={volumeUnit}
          volume={volume}
          catalogRate={(variety) => catalogEntry(base.varieties, variety)?.seedsPerMeter ?? null}
          metrics={(row) => closingMetrics(row, base.varieties, spacing)}
          closings={closings.filter((row) => (!culture || (row.culture || "SOJA") === culture) && (!nucleus || row.nucleus === nucleus) && varietyOk(row.variety) && supplierOk(row.supplier))}
          editing={editing}
          expanded={expanded}
          nucleus={nucleus}
          onAdd={() => onChange({ seedClosings: [...closings, { id: newId("fechamento"), culture: culture || "SOJA", supplier: "", order: "", nucleus: nucleus || "", variety: "", bags: 0, delivered: null, seedsPerBag: packaging[culture || "SOJA"], bagPrice: null, freight: "CIF", dueDate: "", delivery: "", pickup: "", seller: "", sellerPhone: "", farm: "", seedsPerMeter: null }] })}
          onRemove={(id) => onChange({ seedClosings: closings.filter((row) => row.id !== id) })}
          setClosing={setClosing}
          summary={summary.filter((row) => cultureOk(row.culture) && varietyOk(row.variety) && (!nucleus || row.nuclei.some((item) => item.nucleus === nucleus)))}
          toggle={toggle}
        />
      ) : null}

      {view === "sobras" ? (
        <LeftoversView
          base={base}
          editing={editing}
          onAdd={() => onChange({ seedLeftovers: [...leftovers, { id: newId("sobra"), nucleus: nucleus || "", variety: "", kg: null, seedsPerMeter: null, thousandSeedWeight: defaultThousandSeedWeight, status: "Informada", note: "" }] })}
          onRemove={(id) => onChange({ seedLeftovers: leftovers.filter((row) => row.id !== id) })}
          rows={leftovers.filter((row) => (!nucleus || row.nucleus === nucleus) && varietyOk(row.variety) && (!culture || !row.variety || leftoverEstimate(row, base.varieties, spacing, packaging).culture === culture))}
          setLeftover={setLeftover}
        />
      ) : null}

      {view === "premissas" ? <PremisesView editing={editing} onChange={onChange} ownSeed={ownSeed} packaging={packaging} spacing={spacing} /> : null}

      <datalist id="sementes-variedades">{base.varieties.map((variety) => <option key={variety.name} value={variety.name} />)}</datalist>
      <datalist id="sementes-fazendas">{farms.map((item) => <option key={item} value={item} />)}</datalist>
      <datalist id="sementes-nucleos">{nuclei.map((item) => <option key={item} value={item} />)}</datalist>
    </section>
  );
}

// ------------------------------------------------------------- cotações

// ------------------------------------------------------------- premissas

const premiseRows: { culture: string; label: string; pack: string; usage: string }[] = [
  { culture: "SOJA", label: "Soja", pack: "bag", usage: "Sementes/ha = sem/m ÷ espaçamento × 10.000. Bags = sementes ÷ embalagem." },
  { culture: "ALGODÃO", label: "Algodão", pack: "saco", usage: "Sementes/ha = sem/m ÷ espaçamento × 10.000. Sacos = sementes ÷ embalagem." },
  { culture: "MILHO", label: "Milho", pack: "saco", usage: "Usa a população por hectare (POP.); o espaçamento fica só como referência." },
];
const seedCount = (value: number) => (value >= 1_000_000 ? `${decimal.format(value / 1_000_000)} milhões` : `${decimal.format(value / 1_000)} mil`);
const parsePackage = (text: string) => { const seeds = seedsPerBagOf(text.trim().replace(/\./g, ""), 0); return seeds >= 1_000 && seeds <= 100_000_000 ? seeds : null; };
const seedCode = (value: number) => (value >= 1_000_000 ? `${String(value / 1_000_000).replace(".", ",")}MM` : `${String(value / 1_000).replace(".", ",")}K`);

// Campo que só grava ao sair dele, para não brigar com o que está sendo digitado.
function PremiseInput({ label, onCommit, parse, text, value }: { label: string; onCommit: (value: number) => void; parse: (text: string) => number | null; text: (value: number) => string; value: number }) {
  return (
    <input
      aria-label={label}
      className="w-28 rounded-md border border-slate-300 px-2 py-1 text-right text-sm"
      defaultValue={text(value)}
      inputMode="decimal"
      key={`${label}-${value}`}
      onBlur={(event) => {
        const parsed = parse(event.target.value);
        if (parsed === null) event.target.value = text(value);
        else if (parsed !== value) onCommit(parsed);
      }}
    />
  );
}

function PremisesView({ editing, onChange, ownSeed, packaging, spacing }: { editing: boolean; onChange: (changes: Partial<SeedData>) => void; ownSeed: SeedData["seedOwnSeed"]; packaging: SeedData["seedPackaging"]; spacing: SeedData["seedSpacing"] }) {
  const parseMeters = (text: string) => { const meters = numberOrNull(text); return meters !== null && meters >= 0.1 && meters <= 3 ? meters : null; };
  return (
    <div className="mt-3 space-y-3">
      <p className="text-xs text-slate-500">
        Premissas usadas nos cálculos de sementes. Espaçamento em metros (0,10 a 3). Embalagem em sementes por bag/saco: aceita 5MM, 200K, 60K ou o número inteiro. Fechamentos e cotações com embalagem diferente são convertidos para esta. Desconta Sem. BE: a área marcada como SEM. BE no talhão sai do que precisa ser comprado. {editing ? "Altere e clique em Salvar para gravar junto com a base." : "Para alterar, entre em Editar."}
      </p>
      <div className="overflow-auto rounded-xl border border-slate-200">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-600"><tr>{["Cultura", "Espaçamento (m)", "Embalagem padrão", "Desconta Sem. BE", "Como é usado"].map((head) => <th className={th} key={head}>{head}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">
            {premiseRows.map((row) => (
              <tr key={row.culture}>
                <td className={`${td} font-medium`}>{row.label}</td>
                <td className="px-3 py-1.5">
                  {editing ? (
                    <PremiseInput label={`Espaçamento ${row.label}`} onCommit={(meters) => onChange({ seedSpacing: { ...spacing, [row.culture]: meters } })} parse={parseMeters} text={(value) => numText(value)} value={spacing[row.culture]} />
                  ) : (
                    <span className="tabular-nums">{decimal.format(spacing[row.culture])} m</span>
                  )}
                </td>
                <td className="px-3 py-1.5">
                  {editing ? (
                    <span className="flex items-center gap-2">
                      <PremiseInput label={`Embalagem ${row.label}`} onCommit={(seeds) => onChange({ seedPackaging: { ...packaging, [row.culture]: seeds } })} parse={parsePackage} text={seedCode} value={packaging[row.culture]} />
                      <span className="text-xs text-slate-500">{seedCount(packaging[row.culture])} por {row.pack}</span>
                    </span>
                  ) : (
                    <span className="tabular-nums">{seedCode(packaging[row.culture])} <span className="text-xs text-slate-500">({seedCount(packaging[row.culture])} por {row.pack})</span></span>
                  )}
                </td>
                <td className="px-3 py-1.5">
                  {editing ? (
                    <label className="flex items-center gap-1.5 text-xs">
                      <input aria-label={`Sem. BE ${row.label}`} checked={Boolean(ownSeed[row.culture])} onChange={(event) => onChange({ seedOwnSeed: { ...ownSeed, [row.culture]: event.target.checked } })} type="checkbox" />
                      {ownSeed[row.culture] ? "Sim" : "Não"}
                    </label>
                  ) : (
                    <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${ownSeed[row.culture] ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{ownSeed[row.culture] ? "Sim" : "Não"}</span>
                  )}
                </td>
                <td className={`${td} text-xs text-slate-600`}>{row.usage}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Colunas que o usuário liga e desliga na tabela de cotações (fica salvo no navegador).
type OptionalColumn = "semM" | "semHa" | "haBag" | "plannedArea" | "closedArea" | "missingArea" | "missingBags" | "totalValue";
const hectares = (value: number | null) => (value === null ? "—" : `${decimal.format(value)} ha`);
const optionalColumns: { key: OptionalColumn; label: string; help: string; show: (info: QuoteCoverage) => string }[] = [
  { key: "semM", label: "Sem/m", help: "Sementes por metro (da cotação ou do catálogo)", show: () => "" },
  { key: "semHa", label: "Sem/ha", help: "Sementes por hectare pelo espaçamento configurado", show: (info) => (info.seedsPerHa === null ? "—" : integer.format(info.seedsPerHa)) },
  { key: "haBag", label: "Ha/sc", help: "Hectares que um bag/saco da cotação planta", show: (info) => (info.haPerBag === null ? "—" : decimal.format(info.haPerBag)) },
  { key: "plannedArea", label: "Área planejada", help: "Área da variedade na base de talhões", show: (info) => hectares(info.plannedArea || null) },
  { key: "closedArea", label: "Área fechada", help: "Área coberta pelos fechamentos da variedade", show: (info) => hectares(info.closedArea) },
  { key: "missingArea", label: "Falta comprar (área)", help: "Área planejada ainda sem fechamento (sem a semente própria)", show: (info) => hectares(info.missingArea) },
  { key: "missingBags", label: "Falta comprar (sc/bag)", help: "O que falta, na embalagem desta cotação", show: (info) => (info.missingBags === null ? "—" : integer.format(info.missingBags)) },
  { key: "totalValue", label: "Valor total", help: "Falta comprar × custo do bag desta cotação (R$)", show: (info) => fmtMoney(info.totalValue) },
];
const shownColumnsKey = "agronexus.sementes.colunas";
function readShownColumns(): OptionalColumn[] {
  try {
    const saved = JSON.parse(window.localStorage.getItem(shownColumnsKey) || "null");
    if (Array.isArray(saved)) return saved.filter((item): item is OptionalColumn => optionalColumns.some((column) => column.key === item));
  } catch { /* sem armazenamento local */ }
  return ["semM"];
}

// Marca se a variedade tem área planejada na base de talhões.
function PlanFlag({ planned }: { planned: boolean }) {
  return planned ? (
    <span className="mt-0.5 block w-fit rounded bg-emerald-100 px-1 text-[10px] font-bold text-emerald-800">planejada</span>
  ) : (
    <span className="mt-0.5 block w-fit rounded bg-amber-100 px-1 text-[10px] font-bold text-amber-800">sem planejamento</span>
  );
}

function QuotesView({ analysis, catalogRate, coverage, editing, isPlanned, onAdd, onRemove, rate, setQuote, spacing, varieties }: { varieties: PlotBase["varieties"]; analysis: ReturnType<typeof analyzeQuotes>; catalogRate: (variety: string) => number | null; coverage: (row: ReturnType<typeof analyzeQuotes>[number]) => QuoteCoverage; isPlanned: (culture: string, variety: string) => boolean; editing: boolean; spacing: SeedData["seedSpacing"]; onAdd: () => void; onRemove: (id: string) => void; rate: number; setQuote: (id: string, changes: Partial<SeedQuote>) => void }) {
  const groups = new Map<string, typeof analysis>();
  for (const row of analysis) {
    const key = plainName(row.variety) || row.id;
    groups.set(key, [...(groups.get(key) || []), row]);
  }
  const [shown, setShown] = useState<OptionalColumn[]>(() => readShownColumns());
  const toggle = (column: OptionalColumn) => {
    const next = shown.includes(column) ? shown.filter((item) => item !== column) : [...shown, column];
    setShown(next);
    try { window.localStorage.setItem(shownColumnsKey, JSON.stringify(next)); } catch { /* sem armazenamento local */ }
  };
  const extras = optionalColumns.filter((column) => column.key !== "semM" && shown.includes(column.key));
  const showRate = editing || shown.includes("semM");
  // Três perguntas, três visões: qual variedade compensa mais (e o comparativo entre variedades),
  // o comparativo entre fornecedores, e a lista de todas as cotações (onde também se edita).
  const [lens, setLens] = useState<QuoteLens>("variedades");
  const byVariety = useMemo(() => compareVarieties(analysis, varieties), [analysis, varieties]);
  const bySupplier = useMemo(() => compareSuppliers(analysis, byVariety, varieties), [analysis, byVariety, varieties]);
  const showList = editing || lens === "cotacoes";
  return (
    <div className="mt-3 space-y-4">
      {!editing ? (
        <div aria-label="Visão das cotações" className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 w-fit" role="tablist">
          {quoteLenses.map(([key, label]) => (
            <button aria-selected={lens === key} className={`min-h-9 rounded-lg px-3 text-sm font-semibold ${lens === key ? "bg-white text-emerald-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`} key={key} onClick={() => setLens(key)} role="tab" type="button">{label}</button>
          ))}
        </div>
      ) : null}
      {!editing && lens === "variedades" ? <VarietyRanking isPlanned={isPlanned} items={byVariety} /> : null}
      {!editing && lens === "fornecedores" ? <SupplierMatrix comparison={bySupplier} isPlanned={isPlanned} items={byVariety} /> : null}
      <details className="text-xs text-slate-500">
        <summary className="cursor-pointer font-semibold text-slate-600">Como os custos são calculados</summary>
        <p className="mt-1">
          <strong>Custo hoje/ha</strong>: custo do bag trazido a hoje pela taxa de {decimal.format(rate * 100)}% a.m., dividido pelos hectares que o bag planta (sementes do bag ÷ sementes por hectare da variedade). É a medida usada para comparar variedades e fornecedores, porque considera prazo, embalagem e sem/m. <strong>Mais barato</strong>: menor custo total do bag (valor + frete quando FOB). <strong>Compensa mais</strong>: menor custo trazido a hoje — vencimento mais longo pesa a favor. <strong>Juros (prazo)</strong>: custo bag − custo hoje. Cotação em dólar é convertida pelo dólar informado; custos sempre em reais. Sementes por hectare usam o sem/m da cotação (ou do catálogo) e o espaçamento configurado (soja {decimal.format(spacing.SOJA)} m, algodão {decimal.format(spacing.ALGODÃO)} m); no milho, a população por hectare. Algodão e milho são cotados por saco.
        </p>
      </details>
      {showList ? (<>
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="font-semibold text-slate-600">Colunas opcionais:</span>
        {optionalColumns.map((column) => (
          <button aria-pressed={shown.includes(column.key)} className={`rounded-full border px-2 py-0.5 ${shown.includes(column.key) ? "border-emerald-700 bg-emerald-50 font-semibold text-emerald-800" : "border-slate-300 text-slate-600"}`} key={column.key} onClick={() => toggle(column.key)} title={column.help} type="button">
            {column.label}
          </button>
        ))}
      </div>
      {(() => {
        const overdue = analysis.filter((row) => (daysPastDue(row.dueDate) ?? -1) > 0).length;
        return overdue ? (
          <p className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900" role="status">
            <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
            {overdue === 1 ? "1 cotação está com o 1º vencimento já passado." : `${overdue} cotações estão com o 1º vencimento já passado.`} Atualize a data ou a cotação com o fornecedor; vencida, ela não tem juros de prazo a comparar.
          </p>
        ) : null;
      })()}
      <div className="max-h-[640px] overflow-auto rounded-xl border border-slate-200">
        <table className="w-full min-w-[1250px] text-sm">
          <thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-600"><tr>{["Variedade", "Fornecedor", "Status", ...(showRate ? ["Sem/m"] : []), "Moeda", "Valor bag", "Frete", "Frete/bag", "Custo bag (R$)", "Custo/ha", "1º venc.", "Juros (prazo)", "Custo hoje", ...extras.map((column) => column.label), "Local", ""].map((head, index) => <th className={th} key={`${head}-${index}`}>{head}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">
            {[...groups.values()].flat().map((row) => (
              <tr className={row.best ? "bg-emerald-50/60" : !isPlanned(row.culture, row.variety) ? "bg-amber-50/50" : undefined} key={row.id}>
                {editing ? (
                  <>
                    <td className={`border-l-4 px-1 py-0.5 ${isPlanned(row.culture, row.variety) ? "border-l-emerald-500" : "border-l-amber-400"}`}><input aria-label="Variedade" className={input} list="sementes-variedades" onChange={(event) => setQuote(row.id, { variety: event.target.value })} value={row.variety} />{row.variety ? <PlanFlag planned={isPlanned(row.culture, row.variety)} /> : null}</td>
                    <td className="px-1 py-0.5"><input aria-label="Fornecedor" className={input} onChange={(event) => setQuote(row.id, { supplier: event.target.value })} value={row.supplier} /></td>
                    <td className="px-1 py-0.5"><select aria-label="Status" className={input} onChange={(event) => setQuote(row.id, { status: event.target.value })} value={row.status}>{["COTAÇÃO", "FECHADO", row.status].filter((v, i, list) => list.indexOf(v) === i).map((item) => <option key={item} value={item}>{item || "—"}</option>)}</select></td>
                    <td className="px-1 py-0.5"><input aria-label="Sementes por metro" className={`${input} text-right`} inputMode="decimal" onChange={(event) => setQuote(row.id, { seedsPerMeter: numberOrNull(event.target.value) })} placeholder={catalogRate(row.variety) ? `${numText(catalogRate(row.variety))} (catálogo)` : ""} value={numText(row.seedsPerMeter)} /></td>
                    <td className="px-1 py-0.5"><select aria-label="Moeda" className={input} onChange={(event) => setQuote(row.id, { currency: event.target.value })} value={row.currency}><option value="BRL">R$</option><option value="USD">US$</option></select></td>
                    <td className="px-1 py-0.5"><input aria-label="Valor do bag" className={`${input} text-right`} inputMode="decimal" onChange={(event) => setQuote(row.id, { bagPrice: numberOrNull(event.target.value) })} value={numText(row.bagPrice)} /></td>
                    <td className="px-1 py-0.5"><select aria-label="Frete" className={input} onChange={(event) => setQuote(row.id, { freight: event.target.value })} value={row.freight}><option value="">—</option><option>CIF</option><option>FOB</option></select></td>
                    <td className="px-1 py-0.5"><input aria-label="Frete por bag" className={`${input} text-right`} disabled={row.freight !== "FOB"} inputMode="decimal" onChange={(event) => setQuote(row.id, { freightPerBag: numberOrNull(event.target.value) })} value={numText(row.freightPerBag)} /></td>
                  </>
                ) : (
                  <>
                    <td className={`${td} border-l-4 font-medium ${isPlanned(row.culture, row.variety) ? "border-l-emerald-500" : "border-l-amber-400"}`}>{row.variety}<PlanFlag planned={isPlanned(row.culture, row.variety)} /></td>
                    <td className={td}>{row.supplier}{row.note ? <span className="block text-[11px] text-slate-500">{row.note}</span> : null}</td>
                    <td className={td}>{row.status || "—"}</td>
                    {showRate ? <td className={num}>{row.rate === null ? "—" : decimal.format(row.rate)}</td> : null}
                    <td className={td}>{row.currency === "USD" ? "US$" : "R$"}</td>
                    <td className={num}>{fmtIn(row.bagPrice, row.currency)}</td>
                    <td className={td}>{row.freight || "—"}</td>
                    <td className={num}>{row.freight === "FOB" ? fmtIn(row.freightPerBag, row.currency) : "—"}</td>
                  </>
                )}
                <td className={num}>
                  {fmtMoney(row.totalBag)}
                  {row.cheapest ? <span className="ml-1 rounded bg-sky-100 px-1 text-[10px] font-bold text-sky-800">mais barato</span> : null}
                </td>
                <td className={num}>{fmtMoney(row.costPerHa)}</td>
                {(() => {
                  const days = daysPastDue(row.dueDate);
                  const late = days !== null && days > 0;
                  return editing ? (
                    <td className="px-1 py-0.5">
                      <input aria-describedby={late || days === 0 ? `venc-${row.id}` : undefined} aria-invalid={late || undefined} aria-label="Vencimento" className={`${input} ${late ? "border-rose-400 bg-rose-50 text-rose-900" : days === 0 ? "border-amber-400 bg-amber-50" : ""}`} onChange={(event) => setQuote(row.id, { dueDate: event.target.value })} type="date" value={row.dueDate} />
                      <span id={`venc-${row.id}`}><DueWarning days={days} /></span>
                    </td>
                  ) : (
                    <td className={`${td} ${late ? "bg-rose-50 font-semibold text-rose-800" : ""}`}>
                      {fmtDate(row.dueDate)}
                      <DueWarning days={days} />
                    </td>
                  );
                })()}
                <td className={num}><InterestCell row={row} /></td>
                <td className={num}>
                  {fmtMoney(row.presentBag)}
                  {row.best ? <span className="ml-1 rounded bg-emerald-100 px-1 text-[10px] font-bold text-emerald-800">compensa mais</span> : null}
                  {row.missing ? <span className="block text-[10px] font-semibold text-amber-700">{row.missing}</span> : null}
                </td>
                {extras.length ? (() => { const info = coverage(row); return extras.map((column) => <td className={num} key={column.key}>{column.show(info)}</td>); })() : null}
                {editing ? <td className="px-1 py-0.5"><input aria-label="Local de retirada" className={input} onChange={(event) => setQuote(row.id, { pickup: event.target.value })} value={row.pickup} /></td> : <td className={`${td} text-xs text-slate-600`}>{row.pickup || "—"}</td>}
                <td className="px-1">{editing ? <button aria-label={`Remover cotação ${row.supplier}`} className="px-1 text-slate-400 hover:text-rose-700" onClick={() => onRemove(row.id)} type="button">×</button> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing ? <button className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold" onClick={onAdd} type="button">+ Cotação</button> : null}
      </>) : null}
    </div>
  );
}

type QuoteLens = "variedades" | "fornecedores" | "cotacoes";
const quoteLenses: [QuoteLens, string][] = [["variedades", "Por variedade"], ["fornecedores", "Por fornecedor"], ["cotacoes", "Todas as cotações"]];
const perHa = (value: number | null) => (value === null ? "—" : `${money.format(value)}/ha`);
const pct = (value: number) => `${value > 0 ? "+" : ""}${decimal.format(value)}%`;

// Qual variedade compensa mais e o comparativo entre variedades, por cultura: cada variedade com a
// cotação que compensa mais, pelo custo hoje/ha, com barra proporcional e a diferença para a 1ª.
function VarietyRanking({ isPlanned, items }: { isPlanned: (culture: string, variety: string) => boolean; items: VarietyComparison[] }) {
  if (!items.length) return <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Nenhuma cotação nos filtros. Em edição, use “Carregar sementes da planilha” ou “+ Cotação”.</p>;
  const cultures = [...new Set(items.map((item) => item.culture))];
  return (
    <div className="space-y-4">
      {cultures.map((culture) => {
        const list = items.filter((item) => item.culture === culture);
        const ranked = list.filter((item) => item.rank !== null);
        const [first, second] = ranked;
        const max = Math.max(...ranked.map((item) => item.best?.presentPerHa ?? 0), 1);
        return (
          <section className="space-y-2" key={culture}>
            {first?.best ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <p className="text-xs font-bold uppercase tracking-wide text-emerald-800">Compensa mais · {culture.toLowerCase()}</p>
                <p className="mt-1 text-lg font-bold text-emerald-950">{first.variety} <span className="font-semibold">· {perHa(first.best.presentPerHa)} hoje</span></p>
                <p className="mt-0.5 text-sm text-emerald-900">
                  Com {first.best.supplier || "fornecedor sem nome"}{first.best.dueDate ? `, 1º vencimento em ${fmtDate(first.best.dueDate)}` : ""}.
                  {second?.diffPct ? ` ${decimal.format(second.diffPct)}% abaixo da 2ª colocada (${second.variety}, ${perHa(second.best?.presentPerHa ?? null)}).` : ranked.length === 1 ? " É a única variedade com cotação completa nesta cultura." : ""}
                </p>
                <DueWarning days={daysPastDue(first.best.dueDate)} />
              </div>
            ) : null}
            <div className="overflow-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[900px] text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-600">
                  <tr>
                    <th className={th}>#</th>
                    <th className={th}>Variedade</th>
                    <th className={th}>Melhor cotação</th>
                    <th className={`${th} w-[34%]`}>Custo hoje/ha</th>
                    <th className="px-2 py-2 text-right font-semibold">Acima da 1ª</th>
                    <th className={th}>Entre fornecedores</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {list.map((item) => {
                    const value = item.best?.presentPerHa ?? null;
                    const planned = isPlanned(item.culture, item.variety);
                    return (
                      <tr className={item.rank === 1 ? "bg-emerald-50/50" : undefined} key={item.key}>
                        <td className={`${td} border-l-4 font-bold tabular-nums ${planned ? "border-l-emerald-500" : "border-l-amber-400"}`}>{item.rank ?? "—"}</td>
                        <td className={`${td} font-medium`}>{item.variety}<PlanFlag planned={planned} /></td>
                        <td className={td}>
                          {item.best ? <span className="font-semibold">{item.best.supplier || "—"}</span> : <span className="text-slate-500">Sem cotação completa</span>}
                          {item.best ? <span className="block text-[11px] text-slate-500">bag {fmtMoney(item.best.totalBag)}{item.best.dueDate ? ` · venc. ${fmtDate(item.best.dueDate)}` : ""}</span> : null}
                          {item.best ? <DueWarning days={daysPastDue(item.best.dueDate)} /> : null}
                        </td>
                        <td className={td}>
                          {value !== null ? (
                            <div className="flex items-center gap-2">
                              <span className="w-28 shrink-0 text-right font-semibold tabular-nums">{perHa(value)}</span>
                              <span aria-hidden="true" className="h-2.5 flex-1">
                                <span className={`block h-full rounded-r ${item.rank === 1 ? "bg-emerald-700" : "bg-emerald-400"}`} style={{ width: `${Math.max(2, (value / max) * 100)}%` }} title={`${item.variety}: ${perHa(value)}`} />
                              </span>
                            </div>
                          ) : <span className="text-slate-500">{item.best?.missing || "Falta sem/m, preço ou vencimento"}</span>}
                        </td>
                        <td className={num}>{item.rank === 1 ? <span className="text-xs font-semibold text-emerald-800">compensa mais</span> : item.diffPerHa !== null && item.diffPct !== null ? <>{`+${money.format(item.diffPerHa)}/ha`}<span className="block text-[11px] text-slate-500">{pct(item.diffPct)}</span></> : "—"}</td>
                        <td className={td}>
                          {item.minPerHa !== null && item.maxPerHa !== null && item.minPerHa !== item.maxPerHa ? `${money.format(item.minPerHa)} a ${money.format(item.maxPerHa)}/ha` : item.minPerHa !== null ? perHa(item.minPerHa) : "—"}
                          <span className="block text-[11px] text-slate-500">{item.suppliers} fornecedor{item.suppliers === 1 ? "" : "es"} · {item.quotes} cotaç{item.quotes === 1 ? "ão" : "ões"}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
      <p className="text-xs text-slate-500">Ordem pelo custo hoje por hectare da cotação que compensa mais em cada variedade. A barra mostra esse custo; quanto menor, melhor.</p>
    </div>
  );
}

// Comparativo entre fornecedores: variedades nas linhas, fornecedores nas colunas, custo hoje/ha
// de cada um e quanto fica acima da cotação que compensa mais na variedade.
function SupplierMatrix({ comparison, isPlanned, items }: { comparison: SupplierComparison; isPlanned: (culture: string, variety: string) => boolean; items: VarietyComparison[] }) {
  const { suppliers, cells } = comparison;
  if (!items.length || !suppliers.length) return <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Nenhuma cotação com fornecedor nos filtros.</p>;
  const multi = new Set(items.map((item) => item.culture)).size > 1;
  return (
    <div className="space-y-2">
      <div className="overflow-auto rounded-xl border border-slate-200">
        <table className="text-sm">
          <thead className="bg-slate-50 text-xs text-slate-600">
            <tr>
              <th className="sticky left-0 z-10 min-w-[220px] bg-slate-50 px-3 py-2 text-left font-semibold uppercase">Variedade</th>
              {suppliers.map((supplier) => (
                <th className="min-w-[150px] px-3 py-2 text-right align-bottom" key={supplier.key}>
                  <span className="block font-semibold uppercase text-slate-800">{supplier.name}</span>
                  <span className="block font-normal normal-case text-slate-500">melhor em {supplier.wins} de {supplier.varieties}{supplier.avgAbovePct ? ` · média ${pct(supplier.avgAbovePct)}` : ""}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((item) => {
              const planned = isPlanned(item.culture, item.variety);
              return (
                <tr key={item.key}>
                  <th className={`sticky left-0 z-10 border-l-4 bg-white px-3 py-2 text-left font-medium ${planned ? "border-l-emerald-500" : "border-l-amber-400"}`} scope="row">
                    {item.variety}
                    <span className="block text-[11px] font-normal text-slate-500">{multi ? `${item.culture.toLowerCase()} · ` : ""}{planned ? "planejada" : "sem planejamento"}</span>
                  </th>
                  {suppliers.map((supplier) => {
                    const cell = cells[item.key]?.[supplier.key];
                    if (!cell) return <td className="px-3 py-2 text-right text-slate-400" key={supplier.key}>não cotou</td>;
                    const late = (daysPastDue(cell.quote.dueDate) ?? -1) > 0;
                    return (
                      <td className={`px-3 py-2 text-right tabular-nums ${cell.isBest ? "bg-emerald-50" : ""}`} key={supplier.key} title={`bag ${fmtMoney(cell.quote.totalBag)}${cell.quote.dueDate ? ` · venc. ${fmtDate(cell.quote.dueDate)}` : ""}`}>
                        <span className={`block font-semibold ${cell.isBest ? "text-emerald-900" : ""}`}>{perHa(cell.quote.presentPerHa)}</span>
                        <span className="block text-[11px] text-slate-500">bag {fmtMoney(cell.quote.totalBag)}</span>
                        {cell.isBest ? <span className="mt-0.5 inline-block rounded bg-emerald-100 px-1 text-[10px] font-bold text-emerald-800">compensa mais</span> : cell.abovePct !== null ? <span className="block text-[11px] font-semibold text-slate-700">{pct(cell.abovePct)}</span> : <span className="block text-[11px] text-amber-700">{cell.quote.missing}</span>}
                        {late ? <span className="block text-[10px] font-semibold text-rose-700">vencida</span> : null}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">Custo hoje por hectare de cada fornecedor na variedade; o percentual mostra quanto fica acima da cotação que compensa mais. No cabeçalho, em quantas variedades o fornecedor é o melhor e a média acima do melhor.</p>
    </div>
  );
}

// Juros embutidos pelo prazo: diferença entre o custo do bag e o custo trazido a hoje.
function InterestCell({ row }: { row: QuoteAnalysis | undefined }) {
  if (!row || row.interestPct === null) return <span className="text-slate-400">—</span>;
  return (
    <>
      {row.interestBag === null ? "—" : fmtMoney(row.interestBag)}
      <span className="block text-[10px] text-slate-500">{decimal.format(row.interestPct)}% · {decimal.format(row.months)} {row.months === 1 ? "mês" : "meses"}</span>
    </>
  );
}

// ------------------------------------------------------------- distribuição

function DistributionView({ expanded, fmtVolume, rows, toggle, unit }: { expanded: Set<string>; fmtVolume: (value: number) => string; rows: ReturnType<typeof seedDistribution>; toggle: (key: string) => void; unit: string }) {
  const groups = new Map<string, typeof rows>();
  for (const row of rows) groups.set(`${row.culture}|${row.variety}`, [...(groups.get(`${row.culture}|${row.variety}`) || []), row]);
  const total = rows.reduce((sum, row) => ({ area: sum.area + row.area, bags: sum.bags + row.bags, buy: sum.buy + row.bagsToBuy }), { area: 0, bags: 0, buy: 0 });
  const missingRate = rows.filter((row) => !row.seedsPerMeter);
  return (
    <div className="mt-3 space-y-2">
      <p className="text-xs text-slate-500">Bags/sacos = área × sementes/ha ÷ sementes por embalagem (definidas na aba Premissas). Soja usa o sem/m do talhão; algodão usa o catálogo; nas culturas marcadas nas Premissas, a área de Sem. BE sai do que precisa ser comprado; milho usa a população do talhão (POP.) ou do catálogo.</p>
      {missingRate.length ? <p className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">Sem sem/m ou população (não entram nos bags): {missingRate.map((row) => `${row.variety} · ${row.nucleus}`).join("; ")}.</p> : null}
      <div className="overflow-auto rounded-xl border border-slate-200">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-600"><tr>{["Variedade / núcleo", "Cultura", "Área (ha)", "Sem. BE (ha)", "Sem/m ou pop.", `Demanda (${unit})`, `A comprar (${unit})`].map((head) => <th className={th} key={head}>{head}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">
            {[...groups.entries()].map(([key, list]) => {
              const sum = list.reduce((acc, row) => ({ area: acc.area + row.area, own: acc.own + row.ownSeedArea, bags: acc.bags + row.bags, buy: acc.buy + row.bagsToBuy }), { area: 0, own: 0, bags: 0, buy: 0 });
              const open = expanded.has(`dist|${key}`);
              return (
                <Fragment key={key}>
                  <tr className="bg-emerald-50/50 font-semibold">
                    <td className={td}><button aria-expanded={open} className="text-left" onClick={() => toggle(`dist|${key}`)} type="button">{open ? "▾" : "▸"} {list[0].variety} <span className="text-xs font-normal text-slate-500">({list.length} núcleo{list.length === 1 ? "" : "s"})</span></button></td>
                    <td className={td}>{list[0].culture}</td>
                    <td className={num}>{whole.format(sum.area)}</td>
                    <td className={num}>{sum.own ? whole.format(sum.own) : "—"}</td>
                    <td className={num}>{list.length === 1 && list[0].seedsPerMeter ? decimal.format(list[0].seedsPerMeter) : "—"}</td>
                    <td className={num}>{fmtVolume(sum.bags)}</td>
                    <td className={num}>{fmtVolume(sum.buy)}</td>
                  </tr>
                  {open
                    ? list.map((row) => (
                        <tr key={`${key}|${row.nucleus}`}>
                          <td className={`${td} pl-8`}>{row.nucleus}</td>
                          <td className={td} />
                          <td className={num}>{whole.format(row.area)}</td>
                          <td className={num}>{row.ownSeedArea ? whole.format(row.ownSeedArea) : "—"}</td>
                          <td className={num}>{row.seedsPerMeter ? decimal.format(row.seedsPerMeter) : <span className="text-amber-700">sem sem/m</span>}</td>
                          <td className={num}>{fmtVolume(row.bags)}</td>
                          <td className={num}>{fmtVolume(row.bagsToBuy)}</td>
                        </tr>
                      ))
                    : null}
                </Fragment>
              );
            })}
            {rows.length ? (
              <tr className="border-t-2 border-slate-300 font-bold"><td className={td} colSpan={2}>Total</td><td className={num}>{whole.format(total.area)}</td><td /><td /><td className={num}>{fmtVolume(total.bags)}</td><td className={num}>{fmtVolume(total.buy)}</td></tr>
            ) : (
              <tr><td className="px-3 py-8 text-center text-slate-500" colSpan={7}>Nenhum talhão com variedade nos filtros.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ------------------------------------------------------------- fechamentos

function ClosingsView({ catalogRate, closings, editing, expanded, fmtVolume, metrics, nucleus, onAdd, onRemove, setClosing, summary, toggle, unit, volume }: {
  fmtVolume: (value: number) => string;
  unit: string;
  volume: (bags: number, culture: string) => number;
  catalogRate: (variety: string) => number | null;
  metrics: (row: SeedClosing) => ReturnType<typeof closingMetrics>;
  closings: SeedClosing[];
  editing: boolean;
  expanded: Set<string>;
  nucleus: string;
  onAdd: () => void;
  onRemove: (id: string) => void;
  setClosing: (id: string, changes: Partial<SeedClosing>) => void;
  summary: ReturnType<typeof closingSummary>;
  toggle: (key: string) => void;
}) {
  // Volumes convertidos para a embalagem escolhida; arredondando, cada núcleo sobe para o inteiro e a variedade soma os núcleos.
  const scoped = summary.map((row) => {
    const nuclei = row.nuclei.map((item) => ({ ...item, plannedBags: volume(item.plannedBags, row.culture), closedBags: volume(item.closedBags, row.culture), missingBags: volume(item.missingBags, row.culture) }));
    const visible = nucleus ? nuclei.filter((item) => item.nucleus === nucleus) : nuclei;
    const total = (field: "plannedBags" | "closedBags" | "missingBags") => Math.round(visible.reduce((sum, item) => sum + item[field], 0) * 100) / 100;
    return { ...row, nuclei, plannedBags: total("plannedBags"), closedBags: total("closedBags"), missingBags: total("missingBags") };
  });
  const totals = scoped.reduce((sum, row) => ({ planned: sum.planned + row.plannedBags, closed: sum.closed + row.closedBags, missing: sum.missing + row.missingBags }), { planned: 0, closed: 0, missing: 0 });
  const counts = scoped.reduce<Record<string, number>>((acc, row) => ({ ...acc, [row.status]: (acc[row.status] || 0) + 1 }), {});
  const cards: [string, string, string][] = [
    [`A comprar (${unit})`, fmtVolume(Math.round(totals.planned * 100) / 100), "slate"],
    [`Fechado (${unit})`, fmtVolume(Math.round(totals.closed * 100) / 100), "emerald"],
    [`Falta fechar (${unit})`, fmtVolume(Math.round(totals.missing * 100) / 100), totals.missing ? "rose" : "emerald"],
    ["Variedades", `${counts.Fechada || 0} fechadas · ${counts.Parcial || 0} parciais · ${counts["Não fechada"] || 0} sem fechamento`, "slate"],
  ];
  return (
    <div className="mt-3 space-y-4">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(([label, value, tone]) => (
          <div className={`rounded-xl border p-3 ${tone === "rose" ? "border-rose-200 bg-rose-50" : tone === "emerald" ? "border-emerald-200 bg-emerald-50" : "border-slate-200 bg-slate-50"}`} key={label}>
            <p className="text-xs font-semibold text-slate-600">{label}</p>
            <p className="mt-1 text-lg font-bold">{value}</p>
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-500">Planejado = bags a comprar da distribuição. Fechado = soma dos fechamentos abaixo, por variedade e núcleo. “Sem planejamento” indica fechamento de variedade que não está nos talhões.</p>
      <div className="overflow-auto rounded-xl border border-slate-200">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-600"><tr>{["Variedade / núcleo", "Cultura", `Planejado (${unit})`, `Fechado (${unit})`, "Falta fechar", "Situação", "Valor fechado"].map((head) => <th className={th} key={head}>{head}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">
            {scoped.map((row) => {
              const key = `fech|${row.culture}|${row.variety}`;
              const open = expanded.has(key);
              return (
                <Fragment key={key}>
                  <tr className="font-semibold">
                    <td className={td}><button aria-expanded={open} className="text-left" onClick={() => toggle(key)} type="button">{open ? "▾" : "▸"} {row.variety}</button></td>
                    <td className={td}>{row.culture}</td>
                    <td className={num}>{fmtVolume(row.plannedBags)}</td>
                    <td className={num}>{fmtVolume(row.closedBags)}</td>
                    <td className={`${num} ${row.missingBags ? "text-rose-700" : "text-emerald-700"}`}>{fmtVolume(row.missingBags)}</td>
                    <td className={td}><span className={`rounded-full px-2 py-0.5 text-xs font-bold ${statusTone[row.status]}`}>{row.status}</span></td>
                    <td className={num}>{row.closedValue ? money.format(row.closedValue) : "—"}</td>
                  </tr>
                  {open
                    ? row.nuclei
                        .filter((item) => !nucleus || item.nucleus === nucleus)
                        .map((item) => (
                          <tr className="text-slate-700" key={`${key}|${item.nucleus}`}>
                            <td className={`${td} pl-8`}>{item.nucleus}</td>
                            <td className={td} />
                            <td className={num}>{fmtVolume(item.plannedBags)}</td>
                            <td className={num}>{fmtVolume(item.closedBags)}</td>
                            <td className={`${num} ${item.missingBags ? "text-rose-700" : ""}`}>{fmtVolume(item.missingBags)}</td>
                            <td className={`${td} text-xs`}>{item.closedBags > item.plannedBags + 0.5 ? `fechado além: ${fmtVolume(Math.round((item.closedBags - item.plannedBags) * 100) / 100)} ${unit}` : ""}</td>
                            <td />
                          </tr>
                        ))
                    : null}
                </Fragment>
              );
            })}
            {!scoped.length ? <tr><td className="px-3 py-8 text-center text-slate-500" colSpan={7}>Nada planejado ou fechado nos filtros.</td></tr> : null}
          </tbody>
        </table>
      </div>

      <h3 className="pt-2 text-sm font-semibold">Fechamentos ({closings.length})</h3>
      <p className="text-xs text-slate-500">Sem/m vazio usa o catálogo. Sem/ha, área de plantio, ha/embalagem e custo/ha saem do sem/m, do espaçamento e da embalagem. Entregue mostra o andamento da logística.</p>
      <div className="max-h-[560px] overflow-auto rounded-xl border border-slate-200">
        <table className="w-full min-w-[1900px] text-sm">
          <thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-600"><tr>{["Fornecedor", "Pedido", "Fazenda", "Núcleo", "Variedade", "Qtd. emb.", "Entregue", "Tipo emb.", "Valor emb.", "Valor total", "Vencimento", "Data entrega", "Frete", "Local carregamento", "Vendedor", "Sem/m", "Sem/ha", "Área plantio", "Ha/emb.", "Custo/ha", ""].map((head, index) => <th className={th} key={`${head}-${index}`}>{head}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">
            {closings.map((row) => {
              const metric = metrics(row);
              const delivered = (
                <span className="block min-w-20">
                  {metric.deliveredShare === null ? null : (
                    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-slate-200"><span className={`block h-full ${metric.deliveredShare >= 1 ? "bg-emerald-600" : "bg-sky-500"}`} style={{ width: `${Math.round(metric.deliveredShare * 100)}%` }} /></span>
                  )}
                  {metric.deliveredShare === null ? null : <span className="text-[10px] text-slate-500">{Math.round(metric.deliveredShare * 100)}%{metric.deliveredShare >= 1 ? " · entregue" : ""}</span>}
                </span>
              );
              const computed = (
                <>
                  <td className={num}>{metric.seedsPerHa === null ? "—" : integer.format(metric.seedsPerHa)}</td>
                  <td className={num}>{metric.area === null ? "—" : `${decimal.format(metric.area)} ha`}</td>
                  <td className={num}>{metric.haPerBag === null ? "—" : decimal.format(metric.haPerBag)}</td>
                  <td className={num}>{fmtMoney(metric.costPerHa)}</td>
                </>
              );
              return editing ? (
                <tr key={row.id}>
                  <td className="px-1 py-0.5"><input aria-label="Fornecedor" className={input} onChange={(event) => setClosing(row.id, { supplier: event.target.value })} value={row.supplier} /></td>
                  <td className="px-1 py-0.5"><input aria-label="Pedido" className={input} onChange={(event) => setClosing(row.id, { order: event.target.value })} value={row.order} /></td>
                  <td className="px-1 py-0.5"><input aria-label="Fazenda" className={input} list="sementes-fazendas" onChange={(event) => setClosing(row.id, { farm: event.target.value })} value={row.farm} /></td>
                  <td className="px-1 py-0.5"><input aria-label="Núcleo" className={input} list="sementes-nucleos" onChange={(event) => setClosing(row.id, { nucleus: event.target.value })} value={row.nucleus} /></td>
                  <td className="px-1 py-0.5"><input aria-label="Variedade" className={input} list="sementes-variedades" onChange={(event) => setClosing(row.id, { variety: event.target.value })} value={row.variety} /></td>
                  <td className="px-1 py-0.5"><input aria-label="Quantidade de embalagens" className={`${input} text-right`} inputMode="decimal" onChange={(event) => setClosing(row.id, { bags: numberOrNull(event.target.value) ?? 0 })} value={numText(row.bags)} /></td>
                  <td className="px-1 py-0.5"><input aria-label="Entregue" className={`${input} text-right`} inputMode="decimal" onChange={(event) => setClosing(row.id, { delivered: numberOrNull(event.target.value) })} value={numText(row.delivered)} />{delivered}</td>
                  <td className="px-1 py-0.5"><PremiseInput label={`Tipo de embalagem ${row.order || row.variety}`} onCommit={(seeds) => setClosing(row.id, { seedsPerBag: seeds })} parse={parsePackage} text={seedCode} value={row.seedsPerBag} /></td>
                  <td className="px-1 py-0.5"><input aria-label="Valor da embalagem" className={`${input} text-right`} inputMode="decimal" onChange={(event) => setClosing(row.id, { bagPrice: numberOrNull(event.target.value) })} value={numText(row.bagPrice)} /></td>
                  <td className={num}>{fmtMoney(metric.totalValue)}</td>
                  <td className="px-1 py-0.5"><input aria-label="Vencimento" className={input} onChange={(event) => setClosing(row.id, { dueDate: event.target.value })} type="date" value={row.dueDate} /></td>
                  <td className="px-1 py-0.5"><input aria-label="Data de entrega" className={input} onChange={(event) => setClosing(row.id, { delivery: event.target.value })} value={row.delivery} /></td>
                  <td className="px-1 py-0.5"><select aria-label="Frete" className={input} onChange={(event) => setClosing(row.id, { freight: event.target.value })} value={row.freight}><option value="">—</option><option>CIF</option><option>FOB</option></select></td>
                  <td className="px-1 py-0.5"><input aria-label="Local de carregamento" className={input} onChange={(event) => setClosing(row.id, { pickup: event.target.value })} value={row.pickup} /></td>
                  <td className="px-1 py-0.5">
                    <input aria-label="Vendedor" className={input} onChange={(event) => setClosing(row.id, { seller: event.target.value })} placeholder="Nome" value={row.seller} />
                    <input aria-label="Contato do vendedor" className={`${input} mt-0.5`} inputMode="tel" onChange={(event) => setClosing(row.id, { sellerPhone: event.target.value })} placeholder="Telefone (opcional)" value={row.sellerPhone} />
                  </td>
                  <td className="px-1 py-0.5"><input aria-label="Sementes por metro" className={`${input} text-right`} inputMode="decimal" onChange={(event) => setClosing(row.id, { seedsPerMeter: numberOrNull(event.target.value) })} placeholder={catalogRate(row.variety) ? `${numText(catalogRate(row.variety))} (catálogo)` : ""} value={numText(row.seedsPerMeter)} /></td>
                  {computed}
                  <td className="px-1"><button aria-label={`Remover fechamento ${row.order || row.variety}`} className="px-1 text-slate-400 hover:text-rose-700" onClick={() => onRemove(row.id)} type="button">×</button></td>
                </tr>
              ) : (
                <tr key={row.id}>
                  <td className={td}>{row.supplier || "—"}</td>
                  <td className={td}>{row.order || "—"}</td>
                  <td className={td}>{row.farm || "—"}</td>
                  <td className={td}>{row.nucleus || "—"}</td>
                  <td className={`${td} font-medium`}>{row.variety}</td>
                  <td className={num}>{decimal.format(row.bags)}</td>
                  <td className={num}>{row.delivered === null ? "—" : decimal.format(row.delivered)}{delivered}</td>
                  <td className={td}>{seedCode(row.seedsPerBag)}</td>
                  <td className={num}>{fmtMoney(row.bagPrice)}</td>
                  <td className={num}>{fmtMoney(metric.totalValue)}</td>
                  <td className={td}>{fmtDate(row.dueDate)}</td>
                  <td className={td}>{row.delivery || "—"}</td>
                  <td className={td}>{row.freight || "—"}</td>
                  <td className={`${td} text-xs text-slate-600`}>{row.pickup || "—"}</td>
                  <td className={`${td} text-xs text-slate-600`}>
                    {row.seller || "—"}
                    {row.sellerPhone ? <a className="block text-emerald-800 underline" href={`tel:${row.sellerPhone.replace(/[^\d+]/g, "")}`}>{row.sellerPhone}</a> : null}
                  </td>
                  <td className={num}>{metric.rate === null ? "—" : decimal.format(metric.rate)}{row.seedsPerMeter === null && metric.rate !== null ? <span className="block text-[10px] text-slate-400">catálogo</span> : null}</td>
                  {computed}
                  <td />
                </tr>
              );
            })}
            {!closings.length ? <tr><td className="px-3 py-8 text-center text-slate-500" colSpan={21}>Nenhum fechamento nos filtros.</td></tr> : null}
          </tbody>
        </table>
      </div>
      {editing ? <button className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold" onClick={onAdd} type="button">+ Fechamento</button> : null}
    </div>
  );
}

// ------------------------------------------------------------- sobras

function LeftoversView({ base, editing, onAdd, onRemove, rows, setLeftover }: { base: PlotBase; editing: boolean; onAdd: () => void; onRemove: (id: string) => void; rows: SeedLeftover[]; setLeftover: (id: string, changes: Partial<SeedLeftover>) => void }) {
  const estimates = rows.map((row) => ({ row, estimate: leftoverEstimate(row, base.varieties, normalizeSpacing(base.seedSpacing), normalizePackaging(base.seedPackaging)) }));
  const totals = estimates.reduce((sum, { row, estimate }) => ({ kg: sum.kg + (row.kg || 0), ha: sum.ha + (estimate.hectares || 0), bags: sum.bags + estimate.bags }), { kg: 0, ha: 0, bags: 0 });
  const pending = rows.filter((row) => /CONFIRMAR/i.test(row.status)).length;
  const cards: [string, string][] = [
    ["Sobra informada", `${whole.format(totals.kg)} kg`],
    ["Equivale a", `${whole.format(totals.ha)} ha`],
    ["Em bags padrão", decimal.format(totals.bags)],
    ["A confirmar", `${pending} linha(s)`],
  ];
  return (
    <div className="mt-3 space-y-3">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(([label, value]) => (
          <div className={`rounded-xl border p-3 ${label === "A confirmar" && pending ? "border-amber-200 bg-amber-50" : "border-slate-200 bg-slate-50"}`} key={label}>
            <p className="text-xs font-semibold text-slate-600">{label}</p>
            <p className="mt-1 text-lg font-bold">{value}</p>
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-500">
        Preenchido conforme a comunicação das fazendas. Hectares e bags saem do peso: sementes = kg × 1.000.000 ÷ PMS (g), padrão {defaultThousandSeedWeight} g e editável por linha.{editing ? "" : " Para preencher, use Editar no topo da tela."}
      </p>
      <div className="overflow-auto rounded-xl border border-slate-200">
        <table className="w-full min-w-[980px] text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-600"><tr>{["Núcleo", "Variedade", "Kg", "PMS (g)", "Sem/m", "Hectares", "Bags", "Situação", "Observação", ""].map((head, index) => <th className={th} key={`${head}-${index}`}>{head}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">
            {estimates.map(({ row, estimate }) =>
              editing ? (
                <tr key={row.id}>
                  <td className="px-1 py-0.5"><input aria-label="Núcleo" className={input} list="sementes-nucleos" onChange={(event) => setLeftover(row.id, { nucleus: event.target.value })} value={row.nucleus} /></td>
                  <td className="px-1 py-0.5"><input aria-label="Variedade" className={input} list="sementes-variedades" onChange={(event) => setLeftover(row.id, { variety: event.target.value })} value={row.variety} /></td>
                  <td className="px-1 py-0.5"><input aria-label="Quilos" className={`${input} text-right`} inputMode="decimal" onChange={(event) => setLeftover(row.id, { kg: numberOrNull(event.target.value) })} value={numText(row.kg)} /></td>
                  <td className="px-1 py-0.5"><input aria-label="PMS em gramas" className={`${input} text-right`} inputMode="decimal" onChange={(event) => setLeftover(row.id, { thousandSeedWeight: numberOrNull(event.target.value) ?? defaultThousandSeedWeight })} value={numText(row.thousandSeedWeight)} /></td>
                  <td className="px-1 py-0.5"><input aria-label="Sementes por metro" className={`${input} text-right`} inputMode="decimal" onChange={(event) => setLeftover(row.id, { seedsPerMeter: numberOrNull(event.target.value) })} placeholder={estimate.rate ? numText(estimate.rate) : ""} value={numText(row.seedsPerMeter)} /></td>
                  <td className={num}>{estimate.hectares === null ? "—" : decimal.format(estimate.hectares)}</td>
                  <td className={num}>{decimal.format(estimate.bags)}</td>
                  <td className="px-1 py-0.5"><select aria-label="Situação" className={input} onChange={(event) => setLeftover(row.id, { status: event.target.value })} value={row.status}>{["Informada", "A confirmar", "Sem sobra", "Transferida", row.status].filter((v, i, list) => v && list.indexOf(v) === i).map((item) => <option key={item}>{item}</option>)}</select></td>
                  <td className="px-1 py-0.5"><input aria-label="Observação" className={input} onChange={(event) => setLeftover(row.id, { note: event.target.value })} value={row.note} /></td>
                  <td className="px-1"><button aria-label={`Remover sobra ${row.nucleus} ${row.variety}`} className="px-1 text-slate-400 hover:text-rose-700" onClick={() => onRemove(row.id)} type="button">×</button></td>
                </tr>
              ) : (
                <tr key={row.id}>
                  <td className={td}>{row.nucleus || "—"}</td>
                  <td className={`${td} font-medium`}>{row.variety || "—"}</td>
                  <td className={num}>{row.kg ? whole.format(row.kg) : "—"}</td>
                  <td className={num}>{decimal.format(row.thousandSeedWeight)}</td>
                  <td className={num}>{estimate.rate ? decimal.format(estimate.rate) : "—"}</td>
                  <td className={num}>{estimate.hectares === null ? "—" : decimal.format(estimate.hectares)}</td>
                  <td className={num}>{row.kg ? decimal.format(estimate.bags) : "—"}</td>
                  <td className={td}><span className={`rounded-full px-2 py-0.5 text-xs font-bold ${/CONFIRMAR/i.test(row.status) ? "bg-amber-100 text-amber-900" : row.kg ? "bg-emerald-100 text-emerald-900" : "bg-slate-100 text-slate-700"}`}>{row.status || "—"}</span></td>
                  <td className={`${td} text-xs text-slate-600`}>{row.note || "—"}</td>
                  <td />
                </tr>
              ),
            )}
            {!rows.length ? <tr><td className="px-3 py-8 text-center text-slate-500" colSpan={10}>Nenhuma sobra informada nos filtros.</td></tr> : null}
          </tbody>
        </table>
      </div>
      {editing ? <button className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold" onClick={onAdd} type="button">+ Sobra</button> : null}
    </div>
  );
}
