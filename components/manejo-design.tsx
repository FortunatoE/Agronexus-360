"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { designArea, hectareDose, productVolume, type ManejoApplication, type ManejoDesign, type ManejoPlot, type ManejoProduct } from "@/lib/manejo-parse";
import { designGrid, designPlotRows, designRows, sheetName, type StoredDesign } from "@/lib/manejo-model";
import { coverageGaps, coverageModes, coverageOptions, describeCoverage, normalizeCoverage, resolveCoverage, type Coverage, type CoverageGap, type ResolvedCoverage } from "@/lib/manejo-coverage";
import type { BasePlot, PlotBase } from "@/lib/plot-base";
import { positioningSheet, type Positioning } from "@/lib/herbicide-positioning";
import { HerbicidePositioning } from "@/components/herbicide-positioning";
import { PlanningLog } from "@/components/planning-log";
import { ChevronDown } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

type DraftProduct = Omit<ManejoProduct, "doses"> & { doses: Record<string, number | string> };
type Draft = Omit<StoredDesign, "products"> & { products: DraftProduct[] };
type Version = { revision: number; deleted: boolean; updatedBy: string; updatedAt: string; design: ManejoDesign };

// Filtros da lista de manejos: campos do talhão (pela base de talhões). Tecnologia e variedade são as
// da cultura de cada manejo; os demais ficam em "Filtros avançados".
type PlanFilterKey = "tech" | "variety" | "nucleus" | "farm" | "plot" | "system" | "soyManejo" | "prevSystem" | "prevSafrinha" | "prevTech";
const planFilterFields: { key: PlanFilterKey; label: string; basic?: boolean; multi?: boolean; value: (plot: ManejoPlot | null, base: BasePlot | undefined) => string }[] = [
  { key: "tech", label: "Tecnologia", basic: true, value: (plot, base) => plot?.tech ?? base?.soyTech ?? "" },
  { key: "variety", label: "Variedade", basic: true, value: (plot, base) => plot?.variety ?? base?.soy ?? "" },
  { key: "nucleus", label: "Núcleo", value: (plot, base) => plot?.nucleus ?? base?.nucleus ?? "" },
  { key: "farm", label: "Fazenda", value: (plot, base) => plot?.farm ?? base?.farm ?? "" },
  { key: "plot", label: "Talhão", value: (plot, base) => plot?.plot ?? base?.plot ?? "" },
  { key: "system", label: "Sistema", value: (_plot, base) => base?.system ?? "" },
  { key: "soyManejo", label: "Manejo da soja", multi: true, value: (_plot, base) => base?.soyManejo ?? "" },
  { key: "prevSystem", label: "Cultura safra anterior", value: (_plot, base) => base?.prevSystem ?? "" },
  { key: "prevSafrinha", label: "Variedade safra anterior", value: (_plot, base) => base?.prevSafrinha ?? "" },
  { key: "prevTech", label: "Tecnologia safra anterior", value: (_plot, base) => base?.prevTech ?? "" },
];
const splitMulti = (value: string) => value.split("+").map((item) => item.trim()).filter(Boolean);
export type PlanFocus = { match: (plot: ManejoPlot | null, base: BasePlot | undefined) => boolean; label: string };

const cultureOrder = ["Soja", "Soja regenerativa", "Algodão", "Milho", "Várias culturas"];
const familyOrder = ["Manejo", "Herbicida", "Fungicida", "Nematicida", "TS e sulco"];
// O manejo geral posiciona inseticida, fertilizante foliar e adjuvante juntos, na mesma receita.
const familyLabels: Record<string, string> = { Manejo: "Inseticida, fert. foliar e adjuvante" };
const familyLabel = (family: string) => familyLabels[family] || family;
const groupOrder = ["Herbicida", "Fungicida", "Inseticida", "Nematicida", "TS e sulco", "Fert foliar", "Adjuvante", "Regulador", "Desfolha"];
const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
const dose = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
const whole = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const formatLabels: Record<ManejoDesign["format"], string> = { receita: "Receita", talhao: "Por talhão", variedade: "Por variedade", tratamento: "TS e sulco", posicionamento: "Posicionamento por talhão" };
const orderOf = (list: string[], value: string) => (list.indexOf(value) < 0 ? 99 : list.indexOf(value));
const input = "min-h-9 rounded-lg border border-slate-300 px-2 py-1 text-sm";
// Alvos de no mínimo 36 px no computador e 44 px no celular.
const primaryButton = "inline-flex min-h-9 items-center justify-center rounded-xl bg-emerald-800 px-4 text-sm font-bold text-white disabled:opacity-60 max-sm:min-h-11";
const secondaryButton = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold disabled:opacity-60 max-sm:min-h-11";
const primarySmall = "inline-flex min-h-9 items-center rounded-lg bg-emerald-800 px-3 text-sm font-bold text-white disabled:opacity-60 max-sm:min-h-11";
// Badges das variedades: cor pela tecnologia e área nos talhões do manejo, maior área primeiro.
const plainText = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
const techTones: [RegExp, string][] = [
  [/I2X/, "border-violet-200 bg-violet-50 text-violet-900"],
  [/IPRO/, "border-sky-200 bg-sky-50 text-sky-900"],
  [/\bCE\b|ENLIST|E3/, "border-amber-200 bg-amber-50 text-amber-900"],
  [/RR|XTEND/, "border-orange-200 bg-orange-50 text-orange-900"],
  [/CONV/, "border-slate-300 bg-slate-50 text-slate-800"],
];
function techTone(tech: string) {
  const key = plainText(tech);
  return techTones.find(([pattern]) => pattern.test(key))?.[1] || "border-emerald-200 bg-emerald-50 text-emerald-900";
}
function varietyBadges(varieties: string[], plots: { variety: string; tech: string; area: number }[]) {
  return varieties
    .map((name) => {
      const key = plainText(name).replace(/[^A-Z0-9]/g, "");
      const matched = plots.filter((plot) => plainText(plot.variety).replace(/[^A-Z0-9]/g, "") === key);
      const tech = matched.find((plot) => plot.tech)?.tech || techTones.map(([pattern]) => plainText(name).match(pattern)?.[0]).find(Boolean) || "";
      return { name, tech, area: matched.reduce((sum, plot) => sum + plot.area, 0) };
    })
    .sort((a, b) => b.area - a.area || a.name.localeCompare(b.name, "pt-BR"));
}

const secondarySmall = "inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold disabled:opacity-60 max-sm:min-h-11";
const smallButton = "min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold max-sm:min-h-11";
const menuItem = "min-h-9 max-sm:min-h-11";
const selectClass = "min-h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm font-normal max-sm:min-h-11";

async function api<T>(query = "", body?: object): Promise<T> {
  const response = await fetch(`/api/imports?kind=manejo${query}`, body
    ? { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    : { credentials: "include" });
  const result = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(result.error || "Não foi possível acessar o planejamento de manejo.");
  return result;
}

const toDraft = (design: StoredDesign | ManejoDesign, base?: StoredDesign): Draft => ({
  ...(base || (design as StoredDesign)),
  ...structuredClone(design),
  id: base?.id ?? design.id,
  revision: base?.revision ?? (design as StoredDesign).revision ?? 0,
  source: base?.source ?? (design as StoredDesign).source ?? "",
  updatedBy: base?.updatedBy ?? (design as StoredDesign).updatedBy ?? "",
  updatedAt: base?.updatedAt ?? (design as StoredDesign).updatedAt ?? "",
});

function parseDose(value: number | string | undefined) {
  const n = typeof value === "number" ? value : Number(String(value ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// Draft → manejo para cálculo e exportação (doses como número).
const fromDraft = (draft: Draft): StoredDesign => ({
  ...draft,
  products: draft.products.map((product) => {
    const doses = Object.fromEntries(Object.entries(product.doses).map(([key, value]) => [key, parseDose(value)]).filter(([, value]) => (value as number) > 0)) as Record<string, number>;
    const values = Object.values(doses);
    return { ...product, doses, total: values.reduce((sum, value) => sum + value, 0), applications: values.length };
  }),
});

async function exportBook(designs: StoredDesign[], fileName: string, base: PlotBase | null = null) {
  const XLSX = await import("xlsx");
  const book = XLSX.utils.book_new();
  const used = new Set<string>(["lista", "talhões"]);
  for (const design of designs) {
    // Posicionamento: a planilha talhão a talhão (precisa da base de talhões).
    if (design.format === "posicionamento") {
      if (base && design.positioning) XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(positioningSheet(design.positioning, base)), sheetName(`${design.culture.slice(0, 4)} ${design.name}`, used));
      continue;
    }
    const sheet = XLSX.utils.aoa_to_sheet(designGrid(design));
    sheet["!cols"] = [{ wch: 14 }, { wch: 26 }];
    XLSX.utils.book_append_sheet(book, sheet, sheetName(designs.length === 1 ? "Manejo" : `${design.culture.slice(0, 4)} ${design.name}`, used));
  }
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(designs.flatMap(designRows)), "Lista");
  const plots = designs.flatMap(designPlotRows);
  if (plots.length) XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(plots), "Talhões");
  XLSX.writeFile(book, fileName);
}

const draftStorageKey = "agronexus:manejo-rascunho";
type SavedDraft = { draft: Draft; baseline: string };
// Rascunho não salvo desta aba (a tela só monta no navegador, depois do login).
function readSavedDraft(): SavedDraft | null {
  try {
    const saved = JSON.parse(globalThis.sessionStorage?.getItem(draftStorageKey) || "null") as Partial<SavedDraft> | null;
    return saved?.draft ? { draft: saved.draft, baseline: saved.baseline || "" } : null;
  } catch {
    // Rascunho ilegível ou armazenamento bloqueado: segue sem recuperar.
    return null;
  }
}

const slug = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function ManejoDesignView({ isAdmin }: { isAdmin: boolean }) {
  const [designs, setDesigns] = useState<StoredDesign[] | null>(null);
  const [error, setError] = useState("");
  const [savedDraft] = useState(readSavedDraft);
  const [notice, setNotice] = useState(savedDraft ? `A edição não salva de “${savedDraft.draft.name}” foi recuperada. Salve ou cancele.` : "");
  const [culture, setCulture] = useState("");
  const [group, setGroup] = useState("Todos");
  // Foco em uma tecnologia e/ou variedade: só os manejos que cobrem talhões com ela (pela base de talhões).
  const [planFilters, setPlanFilters] = useState<Partial<Record<PlanFilterKey | "product", string>>>({});
  const [showAdvanced, setShowAdvanced] = useState(false);
  // Manejos abertos: clique abre um; Ctrl+clique (⌘ no Mac) soma ou tira da seleção.
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [draft, setDraft] = useState<Draft | null>(savedDraft?.draft ?? null);
  const [busy, setBusy] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [plotBase, setPlotBase] = useState<PlotBase | null>(null);
  // A tela só aparece depois que a base de talhões responde (ou falha): sem isso, áreas e o aviso de
  // "base indisponível" piscavam enquanto ela carregava.
  const [baseLoaded, setBaseLoaded] = useState(false);
  // Edição em andamento: o rascunho fica guardado na aba (sessionStorage) para não se perder ao trocar
  // de tela no menu ou recarregar; Cancelar pergunta antes de descartar o que mudou.
  const [draftBaseline, setDraftBaseline] = useState(savedDraft?.baseline ?? "");
  const openDraft = (next: Draft) => {
    setDraft(next);
    setDraftBaseline(JSON.stringify(next));
  };
  const dirty = draft !== null && JSON.stringify(draft) !== draftBaseline;

  useEffect(() => {
    try {
      if (draft && dirty) sessionStorage.setItem(draftStorageKey, JSON.stringify({ draft, baseline: draftBaseline }));
      else sessionStorage.removeItem(draftStorageKey);
    } catch {
      // Sem armazenamento (cota, modo privado): o aviso ao sair da página ainda protege.
    }
  }, [draft, dirty, draftBaseline]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // Exclusão recente que ainda pode ser desfeita pelo aviso.
  const [undo, setUndo] = useState<{ id: string; revision: number; name: string } | null>(null);
  const say = (text: string) => {
    setNotice(text);
    setUndo(null);
  };
  // Aviso de sucesso some sozinho (com Desfazer, fica um pouco mais).
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => {
      setNotice("");
      setUndo(null);
    }, undo ? 10000 : 6000);
    return () => window.clearTimeout(timer);
  }, [notice, undo]);

  const cancelDraft = () => {
    if (dirty && draft && !window.confirm(`Descartar as alterações em “${draft.name}”? Elas não foram salvas.`)) return;
    setDraft(null);
    setError("");
  };

  const reload = useCallback(async () => {
    const result = await api<{ designs: StoredDesign[] }>();
    setDesigns(result.designs);
    return result.designs;
  }, []);

  useEffect(() => {
    let alive = true;
    api<{ designs: StoredDesign[] }>()
      .then((result) => alive && setDesigns(result.designs))
      .catch((reason) => alive && setError(reason instanceof Error ? reason.message : "Falha ao carregar."));
    // Base de talhões: abrangência e áreas dos manejos (sem ela, usa os talhões gravados no manejo).
    fetch("/api/imports?kind=talhoes", { credentials: "include" })
      .then((response) => (response.ok ? (response.json() as Promise<{ base?: PlotBase | null }>) : null))
      .then((result) => alive && setPlotBase(result?.base ?? null))
      .catch(() => undefined)
      .finally(() => alive && setBaseLoaded(true));
    return () => {
      alive = false;
    };
  }, []);

  // Talhões listados por manejos irmãos (mesma cultura e família): uma divisão não é herdada se outro manejo a lista.
  const resolved = useMemo(() => {
    const listed = (design: StoredDesign) => (normalizeCoverage(design.coverage).mode === "lista" ? design.plots.map((plot) => plot.plot.trim().toUpperCase()) : []);
    return new Map((designs || []).map((design) => {
      const claimed = new Set((designs || []).filter((other) => other.id !== design.id && other.culture === design.culture && other.family === design.family).flatMap(listed));
      return [design.id, resolveCoverage(design, plotBase, claimed)];
    }));
  }, [designs, plotBase]);
  const rawOf = (design: StoredDesign) => designs?.find((item) => item.id === design.id) || design;
  const sorted = useMemo(
    () => [...(designs || [])].map((design) => ({ ...design, plots: resolved.get(design.id)?.plots ?? design.plots })).sort((a, b) => orderOf(familyOrder, a.family) - orderOf(familyOrder, b.family) || a.family.localeCompare(b.family) || (a.sheet || "").localeCompare(b.sheet || "") || a.name.localeCompare(b.name, "pt-BR", { numeric: true })),
    [designs, resolved],
  );
  const cultures = [...new Set(sorted.map((design) => design.culture))].sort((a, b) => orderOf(cultureOrder, a) - orderOf(cultureOrder, b) || a.localeCompare(b));
  const activeCulture = cultures.includes(culture) ? culture : cultures[0] || "";
  const inCulture = sorted.filter((design) => design.culture === activeCulture);
  // Filtro por manejo (família), como os coordenadores planejam: herbicida, fungicida… separados.
  const groups = [...new Set(inCulture.map((design) => design.family))].sort((a, b) => orderOf(familyOrder, a) - orderOf(familyOrder, b) || a.localeCompare(b));
  const activeGroup = group === "Todos" || groups.includes(group) ? group : "Todos";
  const inFamily = inCulture.filter((design) => activeGroup === "Todos" || design.family === activeGroup);
  const baseByCode = useMemo(() => new Map((plotBase?.plots || []).map((plot) => [plot.plot.trim().toUpperCase(), plot])), [plotBase]);
  const baseOf = (plot: ManejoPlot) => baseByCode.get(plot.plot.trim().toUpperCase());
  const activePlotFilters = planFilterFields.filter((field) => planFilters[field.key]);
  const fieldMatches = (field: (typeof planFilterFields)[number], plot: ManejoPlot | null, base: BasePlot | undefined) => {
    const wanted = planFilters[field.key] || "";
    const value = field.value(plot, base);
    return field.multi ? splitMulti(value).includes(wanted) : value === wanted;
  };
  const plotMatches = (plot: ManejoPlot | null, base: BasePlot | undefined, skip?: PlanFilterKey) => activePlotFilters.every((field) => field.key === skip || fieldMatches(field, plot, base));
  const productsOf = (design: StoredDesign) => [...design.products.map((product) => product.product), ...(design.positioning?.stages.flatMap((stage) => stage.options.flatMap((option) => option.products.map((item) => item.product))) || [])];
  const focusPlots = (design: StoredDesign) => design.plots.filter((plot) => plotMatches(plot, baseOf(plot)));
  const visible = inFamily.filter((design) => (!activePlotFilters.length || focusPlots(design).length) && (!planFilters.product || productsOf(design).includes(planFilters.product)));
  const sortedOptions = (values: string[]) => [...new Set(values.filter((value) => value && value !== "0"))].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
  // Opções de cada campo consideram os outros filtros já escolhidos.
  const optionsFor = (field: (typeof planFilterFields)[number]) => sortedOptions(inFamily.flatMap((design) => design.plots.filter((plot) => plotMatches(plot, baseOf(plot), field.key)).flatMap((plot) => (field.multi ? splitMulti(field.value(plot, baseOf(plot))) : [field.value(plot, baseOf(plot))]))));
  const productOptions = sortedOptions(inFamily.filter((design) => !activePlotFilters.length || focusPlots(design).length).flatMap(productsOf));
  const filterLabel = [...activePlotFilters.map((field) => `${field.label}: ${planFilters[field.key]}`), ...(planFilters.product ? [`Produto: ${planFilters.product}`] : [])].join(" · ");
  const focus: PlanFocus | null = activePlotFilters.length ? { match: (plot, base) => plotMatches(plot, base ?? (plot ? baseOf(plot) : undefined)), label: activePlotFilters.map((field) => planFilters[field.key]).join(" · ") } : null;
  const setPlanFilter = (key: PlanFilterKey | "product", value: string) => { setPlanFilters({ ...planFilters, [key]: value }); setSelectedIds([]); };
  const advancedCount = planFilterFields.filter((field) => !field.basic && planFilters[field.key]).length + (planFilters.product ? 1 : 0);
  // Cobertura: talhões da cultura que nenhum manejo da família cobre, e famílias que faltam na cultura.
  const gaps = plotBase ? coverageGaps(sorted, plotBase, activeCulture).filter((gap) => activeGroup === "Todos" || gap.family === activeGroup) : [];
  const familiesHere = new Set(inCulture.map((design) => design.family));
  const missingFamilies = activeGroup === "Todos" && plotBase && activeCulture !== "Várias culturas"
    ? [...new Set(sorted.filter((design) => design.culture !== "Várias culturas").map((design) => design.family))].filter((family) => !familiesHere.has(family)).sort((a, b) => orderOf(familyOrder, a) - orderOf(familyOrder, b))
    : [];
  const chosen = selectedIds.map((id) => visible.find((design) => design.id === id)).filter((design): design is StoredDesign => Boolean(design));
  const selectedList = chosen.length ? chosen : visible.slice(0, 1);
  // Abre junto (caixa na lista ou Ctrl+clique) ou tira da seleção; sempre fica ao menos um aberto.
  const toggleOpen = (id: string) => {
    const current = selectedList.map((item) => item.id);
    const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
    setSelectedIds(next.length ? next : [id]);
  };
  const families = [...new Set([...familyOrder, ...sorted.map((design) => design.family)])];
  const productNames = [...new Set(sorted.flatMap((design) => design.products.map((product) => product.product)))].sort();
  const allGroups = [...new Set([...groupOrder, ...sorted.flatMap((design) => design.products.map((product) => product.group))])];

  async function save(next: Draft) {
    setBusy(true);
    setError("");
    try {
      const result = await api<{ id: string; revision: number }>("", { action: "save", design: next, baseRevision: next.revision || undefined });
      await reload();
      setCulture(next.culture);
      setSelectedIds([result.id]);
      setDraft(null);
      say(`“${next.name}” salvo (versão ${result.revision}).`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao salvar.");
    } finally {
      setBusy(false);
    }
  }

  async function savePositioning(design: StoredDesign, positioning: Positioning) {
    setBusy(true);
    setError("");
    try {
      const result = await api<{ id: string; revision: number }>("", { action: "save", design: { ...rawOf(design), positioning }, baseRevision: rawOf(design).revision });
      await reload();
      say(`“${design.name}” salvo (versão ${result.revision}).`);
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao salvar.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function remove(design: StoredDesign) {
    if (!window.confirm(`Excluir o manejo “${design.name}”? Ele continua no histórico de versões.`)) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ revision: number }>("", { action: "delete", id: design.id, baseRevision: design.revision });
      await reload();
      setSelectedIds([]);
      say(`“${design.name}” excluído.`);
      setUndo({ id: design.id, revision: result.revision, name: design.name });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao excluir.");
    } finally {
      setBusy(false);
    }
  }

  async function undoDelete() {
    if (!undo) return;
    const target = undo;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ id: string; revision: number }>("", { action: "restore", id: target.id, baseRevision: target.revision });
      await reload();
      setSelectedIds([result.id]);
      say(`“${target.name}” restaurado (versão ${result.revision}).`);
    } catch (reason) {
      setUndo(null);
      setError(reason instanceof Error ? reason.message : "Falha ao desfazer a exclusão.");
    } finally {
      setBusy(false);
    }
  }

  const chooseCulture = (item: string) => {
    setCulture(item);
    setGroup("Todos");
    setSelectedIds([]);
    setPlanFilters({});
  };

  const startNew = () => openDraft({ id: "", revision: 0, source: "", updatedBy: "", updatedAt: "", culture: activeCulture || "Soja", family: "Manejo", name: "Novo manejo", format: "receita", sheet: "", note: "", applications: [{ key: "n0", label: "Aplicação 1", timing: "", dae: null, unit: "dose/ha" }], products: [], plots: [], varieties: [] });

  return (
    <section className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-2xl text-sm text-slate-600">Desenho por cultura e família, com histórico de versões. Não altera o planejamento importado do SAP.</p>
          <div className="flex flex-wrap gap-2">
            <button aria-expanded={showLog} className={secondaryButton} onClick={() => setShowLog(!showLog)} type="button">Histórico de alterações</button>
            {sorted.length ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className={secondaryButton} type="button">Exportar<ChevronDown aria-hidden="true" className="size-4" /></button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {inCulture.length ? <DropdownMenuItem className={menuItem} onSelect={() => void exportBook(inCulture, `desenho-manejo-${slug(activeCulture)}.xlsx`, plotBase)}>Manejos de {activeCulture}</DropdownMenuItem> : null}
                  <DropdownMenuItem className={menuItem} onSelect={() => void exportBook(sorted, "desenho-manejo-completo.xlsx", plotBase)}>Todos os manejos</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
            {isAdmin ? <button className={primaryButton} disabled={busy || Boolean(draft)} onClick={startNew} type="button">Novo manejo</button> : null}
          </div>
        </div>
        {error && !draft ? <p className="mt-3 rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p> : null}
        {notice && !error ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900" role="status">
            <span>{notice}</span>
            {undo ? <button className="min-h-9 rounded-lg border border-emerald-700 bg-white px-3 text-sm font-bold max-sm:min-h-11" disabled={busy} onClick={() => void undoDelete()} type="button">Desfazer</button> : null}
          </div>
        ) : null}
      </section>
      {showLog ? <PlanningLog initialSource="manejo" onClose={() => setShowLog(false)} /> : null}

      {(designs === null || !baseLoaded) && !error ? <LoadingSkeleton /> : null}
      {!baseLoaded ? null : designs && !designs.length && !draft ? (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">Nenhum manejo cadastrado ainda.</section>
      ) : null}

      {!baseLoaded ? null : draft ? (
        <DesignEditor
          allGroups={allGroups}
          busy={busy}
          dirty={dirty}
          draft={draft}
          error={error}
          families={families}
          cultures={[...new Set([...cultureOrder, ...cultures])]}
          onCancel={cancelDraft}
          onChange={setDraft}
          onSave={() => void save(draft)}
          plotBase={plotBase}
          productNames={productNames}
        />
      ) : cultures.length ? (
        <>
          <div
            aria-label="Cultura"
            className="flex flex-wrap gap-1 border-b border-slate-200"
            onKeyDown={(event) => {
              if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
              event.preventDefault();
              const index = cultures.indexOf(activeCulture);
              const next = cultures[(index + (event.key === "ArrowRight" ? 1 : -1) + cultures.length) % cultures.length];
              chooseCulture(next);
              event.currentTarget.querySelector<HTMLButtonElement>(`[data-culture="${CSS.escape(next)}"]`)?.focus();
            }}
            role="tablist"
          >
            {cultures.map((item) => (
              <button
                aria-selected={item === activeCulture}
                className={`-mb-px min-h-11 border-b-2 px-4 text-sm font-bold ${item === activeCulture ? "border-emerald-700 text-emerald-900" : "border-transparent text-slate-600 hover:text-slate-900"}`}
                data-culture={item}
                key={item}
                onClick={() => chooseCulture(item)}
                role="tab"
                tabIndex={item === activeCulture ? 0 : -1}
                type="button"
              >
                {item}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2" aria-label="Manejo">
            {["Todos", ...groups].map((item) => (
              <button
                aria-pressed={item === activeGroup}
                className={`min-h-9 rounded-full px-3 text-sm font-semibold max-sm:min-h-11 ${item === activeGroup ? "bg-emerald-100 text-emerald-900 ring-1 ring-emerald-700" : "border border-slate-300 bg-white text-slate-600"}`}
                key={item}
                onClick={() => { setGroup(item); setSelectedIds([]); }}
                type="button"
              >
                {item === "Todos" ? "Todos" : familyLabel(item)}
              </button>
            ))}
          </div>
          <div className="grid gap-2" aria-label="Filtros dos manejos">
            <div className="flex flex-wrap items-end gap-2">
              {planFilterFields.filter((field) => field.basic).map((field) => (
                <label className="grid gap-1 text-xs font-semibold" key={field.key}>
                  {field.label}
                  <select className={`max-w-[260px] ${selectClass}`} onChange={(event) => setPlanFilter(field.key, event.target.value)} value={planFilters[field.key] || ""}>
                    <option value="">Todas</option>
                    {optionsFor(field).map((item) => <option key={item}>{item}</option>)}
                  </select>
                </label>
              ))}
              <button aria-expanded={showAdvanced} className={`min-h-9 rounded-lg border px-3 text-sm font-semibold max-sm:min-h-11 ${advancedCount ? "border-emerald-700 bg-emerald-50 text-emerald-900" : "border-slate-300"}`} onClick={() => setShowAdvanced(!showAdvanced)} type="button">
                Filtros avançados{advancedCount ? ` (${advancedCount})` : ""}
              </button>
              {filterLabel ? <button className={smallButton} onClick={() => setPlanFilters({})} type="button">Limpar filtros</button> : null}
              <span className="pb-1.5 text-xs text-slate-500">{filterLabel ? `${visible.length} manejo(s) · ${filterLabel}` : "Filtre pelos talhões da base (tecnologia e variedade da cultura de cada manejo)."}</span>
            </div>
            {showAdvanced ? (
              <div className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-white p-3">
                {planFilterFields.filter((field) => !field.basic).map((field) => (
                  <label className="grid gap-1 text-xs font-semibold" key={field.key}>
                    {field.label}
                    <select className={`max-w-[220px] ${selectClass}`} onChange={(event) => setPlanFilter(field.key, event.target.value)} value={planFilters[field.key] || ""}>
                      <option value="">Todos</option>
                      {optionsFor(field).map((item) => <option key={item}>{item}</option>)}
                    </select>
                  </label>
                ))}
                <label className="grid gap-1 text-xs font-semibold">
                  Produto (manejos que usam)
                  <select className={`max-w-[220px] ${selectClass}`} onChange={(event) => setPlanFilter("product", event.target.value)} value={planFilters.product || ""}>
                    <option value="">Todos</option>
                    {productOptions.map((item) => <option key={item}>{item}</option>)}
                  </select>
                </label>
              </div>
            ) : null}
          </div>

          {gaps.length || missingFamilies.length ? <CoveragePanel culture={activeCulture} gaps={gaps} missingFamilies={missingFamilies} /> : null}

          <div className="grid gap-4 xl:grid-cols-[300px_minmax(0,1fr)]">
            <nav aria-label="Manejos" className="grid max-h-[760px] content-start gap-3 overflow-y-auto pr-1">
              {[...new Set(visible.map((design) => design.family))].map((family) => (
                <div key={family}>
                  <p className="px-1 pb-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">{familyLabel(family)}</p>
                  <ul className="grid gap-1.5">
                    {visible.filter((design) => design.family === family).map((design) => {
                      const area = designArea(design);
                      const active = selectedList.some((item) => item.id === design.id);
                      return (
                        <li className="relative" key={design.id}>
                          <button
                            aria-current={active ? "true" : undefined}
                            className={`w-full rounded-xl border p-3 pr-12 text-left text-sm ${active ? "border-emerald-700 bg-emerald-50" : "border-slate-200 bg-white hover:border-slate-300"}`}
                            onClick={(event) => (event.ctrlKey || event.metaKey ? toggleOpen(design.id) : setSelectedIds([design.id]))}
                            type="button"
                          >
                            <span className="font-semibold">{design.name}</span>
                            <span className="block text-xs text-slate-500">
                              {design.format === "posicionamento" ? `${design.applications.length} etapas · posicionamento por talhão` : `${design.applications.length} aplicação(ões) · ${design.products.length} produto(s)`}
                              {design.plots.length ? ` · ${design.plots.length} talhões · ${whole.format(area)} ha` : ""}
                              {focus ? <span className="block font-semibold text-emerald-800">Na seleção: {focusPlots(design).length} talhões · {whole.format(focusPlots(design).reduce((sum, plot) => sum + plot.area, 0))} ha</span> : null}
                              {design.format === "variedade" ? ` · ${design.varieties.length} variedade(s)` : ""}
                            </span>
                          </button>
                          <label className="absolute right-0.5 top-0.5 flex size-11 cursor-pointer items-center justify-center" title="Abrir junto com os outros marcados">
                            <input aria-label={`Abrir “${design.name}” junto com os outros`} checked={active} className="size-4 accent-emerald-800" onChange={() => toggleOpen(design.id)} type="checkbox" />
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
              {!visible.length ? (
                <div className="grid justify-items-start gap-2 text-sm text-slate-500">
                  <p>{filterLabel ? "Nenhum manejo com esses filtros." : activeGroup === "Todos" ? "Nenhum manejo nesta cultura." : `Nenhum manejo de ${familyLabel(activeGroup).toLowerCase()} nesta cultura.`}</p>
                  {filterLabel ? <button className={smallButton} onClick={() => setPlanFilters({})} type="button">Limpar filtros</button> : null}
                </div>
              ) : null}
            </nav>
            <div className="grid min-w-0 content-start gap-4">
              {selectedList.length > 1 ? <p className="text-xs text-slate-500">{selectedList.length} manejos abertos, um abaixo do outro. Marque ou desmarque a caixa na lista para incluir ou tirar; clicar no nome volta a um só.</p> : null}
              {selectedList.map((item) => item.format === "posicionamento" ? (
                <HerbicidePositioning base={plotBase} busy={busy} design={rawOf(item)} focus={focus} isAdmin={isAdmin} key={item.id} onSave={(positioning) => savePositioning(item, positioning)} />
              ) : (
                <DesignDetail
                  busy={busy}
                  coverage={resolved.get(item.id)}
                  focus={focus}
                  design={item}
                  group="Todos"
                  isAdmin={isAdmin}
                  key={item.id}
                  onDelete={() => void remove(item)}
                  onDuplicate={() => openDraft({ ...toDraft(rawOf(item)), id: "", revision: 0, name: `${item.name} (cópia)`, source: "" })}
                  onEdit={(version) => openDraft(version ? toDraft(version, rawOf(item)) : toDraft(rawOf(item)))}
                />
              ))}
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}

function DesignDetail({ busy, coverage, design, focus, group, isAdmin, onDelete, onDuplicate, onEdit }: {
  busy: boolean;
  coverage?: ResolvedCoverage;
  focus?: PlanFocus | null;
  design: StoredDesign;
  group: string;
  isAdmin: boolean;
  onDelete: () => void;
  onDuplicate: () => void;
  onEdit: (version?: ManejoDesign) => void;
}) {
  const [showPlots, setShowPlots] = useState(false);
  // Filtros da lista de talhões do manejo.
  const [plotFilter, setPlotFilter] = useState<{ nucleus: string; farm: string; plot: string; tech: string; variety: string }>({ nucleus: "", farm: "", plot: "", tech: "", variety: "" });
  const [expanded, setExpanded] = useState(false);
  const [versions, setVersions] = useState<Version[] | null>(null);
  // Tela cheia: Esc fecha.
  useEffect(() => {
    if (!expanded) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setExpanded(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);
  const [versionError, setVersionError] = useState("");
  // Com filtro de tecnologia/variedade, área, volume, núcleos e talhões mostram só a seleção.
  const scopedPlots = focus ? design.plots.filter((plot) => focus.match(plot, undefined)) : design.plots;
  const area = designArea({ plots: scopedPlots });
  const products = design.products.filter((product) => group === "Todos" || product.group === group);
  const applications = design.applications.filter((application) => products.some((product) => (product.doses[application.key] || 0) > 0));
  const byGroup = [...new Set(products.map((product) => product.group))].sort((a, b) => orderOf(groupOrder, a) - orderOf(groupOrder, b));
  const nuclei = [...scopedPlots.reduce((map, plot) => {
    const current = map.get(plot.nucleus) || { plots: 0, area: 0 };
    map.set(plot.nucleus, { plots: current.plots + 1, area: current.area + plot.area });
    return map;
  }, new Map<string, { plots: number; area: number }>())].sort((a, b) => b[1].area - a[1].area);
  const units = [...new Set(applications.map((application) => application.unit))];
  // Avisos de abrangência juntos num só bloco recolhível.
  const coverageNotes = [
    ...(!coverage?.fromBase ? ["Base de talhões indisponível: talhões e áreas são os gravados no manejo."] : []),
    ...(coverage?.missing.length ? [`Talhões que não estão na base: ${coverage.missing.join(", ")}.`] : []),
    ...(coverage?.unusedValues.length ? [`Sem talhão na base hoje: ${coverage.unusedValues.join(", ")}.`] : []),
  ];

  async function toggleVersions() {
    if (versions) return setVersions(null);
    try {
      setVersions((await api<{ versions: Version[] }>(`&history=${encodeURIComponent(design.id)}`)).versions);
    } catch (reason) {
      setVersionError(reason instanceof Error ? reason.message : "Falha ao carregar versões.");
    }
  }

  return (
    <article className={expanded ? "fixed inset-0 z-50 overflow-auto bg-white p-5" : "min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"} aria-label={`Manejo ${design.name}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{design.culture} · {design.family} · {formatLabels[design.format]}</p>
          <h3 className="mt-1 text-lg font-semibold">{design.name}</h3>
          {design.note ? <p className="mt-1 text-sm text-slate-700">{design.note}</p> : null}
          <p className="mt-1 text-sm text-slate-700">Abrangência: <span className="font-semibold">{describeCoverage(design.coverage)}</span></p>
          {focus ? <p className="mt-1 inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900">Mostrando só {focus.label}: {scopedPlots.length} de {design.plots.length} talhões</p> : null}
          {coverageNotes.length ? (
            <details className="mt-1 text-xs text-amber-800">
              <summary className="cursor-pointer font-semibold">{coverageNotes.length === 1 ? "1 aviso" : `${coverageNotes.length} avisos`} de abrangência</summary>
              <ul className="mt-1 list-disc pl-4">{coverageNotes.map((note) => <li key={note}>{note}</li>)}</ul>
            </details>
          ) : null}
          <p className="mt-1 text-xs text-slate-500" title={design.source ? `Origem: ${design.source}` : undefined}>
            Versão {design.revision} · {design.updatedBy}{design.updatedAt ? ` em ${dateTime.format(new Date(design.updatedAt))}` : ""}
          </p>
        </div>
        <dl className="grid grid-cols-3 gap-3 text-sm">
          <div><dt className="text-xs text-slate-500">Aplicações</dt><dd className="font-semibold tabular-nums">{applications.length}</dd></div>
          <div><dt className="text-xs text-slate-500">Talhões{focus ? " (seleção)" : ""}</dt><dd className="font-semibold tabular-nums">{scopedPlots.length || "—"}</dd></div>
          <div><dt className="text-xs text-slate-500">Área</dt><dd className="font-semibold tabular-nums">{area ? `${whole.format(area)} ha` : "—"}</dd></div>
        </dl>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {isAdmin ? <button className={primarySmall} disabled={busy} onClick={() => onEdit()} type="button">Editar</button> : null}
        <button aria-pressed={expanded} className={secondarySmall} onClick={() => setExpanded(!expanded)} type="button">{expanded ? "Sair da tela cheia (Esc)" : "Expandir"}</button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button aria-label={`Mais ações de ${design.name}`} className={secondarySmall} type="button">Mais<ChevronDown aria-hidden="true" className="size-4" /></button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {isAdmin ? <DropdownMenuItem className={menuItem} disabled={busy} onSelect={onDuplicate}>Duplicar</DropdownMenuItem> : null}
            <DropdownMenuItem className={menuItem} onSelect={() => void exportBook([design], `manejo-${slug(design.culture)}-${slug(design.name)}.xlsx`)}>Exportar este manejo</DropdownMenuItem>
            <DropdownMenuItem className={menuItem} onSelect={() => void toggleVersions()}>{versions ? "Ocultar versões" : "Ver versões"}</DropdownMenuItem>
            {isAdmin ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem className={menuItem} disabled={busy} onSelect={onDelete} variant="destructive">Excluir</DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {versionError ? <p className="mt-2 text-sm text-rose-800">{versionError}</p> : null}
      {versions ? (
        <ul className="mt-3 grid gap-1 rounded-xl border border-slate-200 p-3 text-sm" aria-label="Versões">
          {versions.map((version) => (
            <li className="flex flex-wrap items-center justify-between gap-2" key={version.revision}>
              <span>
                <strong>Versão {version.revision}</strong> · {version.updatedBy} · {dateTime.format(new Date(version.updatedAt))}
                {version.revision === design.revision ? <span className="ml-1 text-xs text-emerald-800">(atual)</span> : null}
                <span className="block text-xs text-slate-500">{version.design.products.length} produtos · {version.design.applications.length} aplicações · {version.design.plots.length} talhões</span>
              </span>
              {isAdmin && version.revision !== design.revision ? (
                <button className={smallButton} onClick={() => onEdit(version.design)} type="button">Restaurar (abre a edição)</button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {products.length ? (
        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-600">
              <tr>
                <th className="sticky left-0 z-10 min-w-[180px] bg-slate-50 px-3 py-2 text-left font-semibold uppercase">Produto</th>
                <th className="bg-slate-100 px-3 py-2 text-right font-semibold uppercase">Total/ha</th>
                <th className="bg-slate-100 px-3 py-2 text-right font-semibold uppercase">Nº</th>
                {area ? <th className="bg-slate-100 px-3 py-2 text-right font-semibold uppercase">Volume</th> : null}
                {applications.map((application) => (
                  <th className="min-w-[84px] px-2 py-2 text-center align-bottom font-semibold" key={application.key} scope="col">
                    {application.label}
                    {application.timing ? <span className="block font-normal text-slate-500">{application.timing}</span> : null}
                    {units.length > 1 ? <span className="block font-normal text-slate-600">{application.unit}</span> : null}
                  </th>
                ))}
              </tr>
            </thead>
            {byGroup.map((name) => (
              <tbody className="divide-y divide-slate-100" key={name}>
                {byGroup.length > 1 ? (
                  <tr><th className="sticky left-0 bg-slate-100 px-3 py-1.5 text-left text-xs font-bold uppercase text-slate-600" colSpan={applications.length + (area ? 4 : 3)} scope="rowgroup">{name}</th></tr>
                ) : null}
                {products.filter((product) => product.group === name).map((product) => {
                  const perHectare = hectareDose(product, applications);
                  const volume = productVolume(product, applications, area);
                  return (
                    <tr key={`${product.group}-${product.product}`}>
                      <th className="sticky left-0 z-10 bg-white px-3 py-2 text-left font-medium" scope="row">{product.product}</th>
                      <td className="bg-slate-50 px-3 py-2 text-right font-semibold tabular-nums">{perHectare ? dose.format(perHectare) : "—"}</td>
                      <td className="bg-slate-50 px-3 py-2 text-right tabular-nums">{product.applications}</td>
                      {area ? <td className="bg-slate-50 px-3 py-2 text-right font-semibold tabular-nums">{volume !== null ? whole.format(volume) : "—"}</td> : null}
                      {applications.map((application) => {
                        const value = product.doses[application.key];
                        return <td className={`px-2 py-2 text-center tabular-nums ${value ? "bg-emerald-50 font-semibold text-emerald-950" : "text-slate-300"}`} key={application.key}>{value ? dose.format(value) : "·"}</td>;
                      })}
                    </tr>
                  );
                })}
              </tbody>
            ))}
          </table>
        </div>
      ) : (
        <p className="mt-4 text-sm text-slate-500">Nenhum produto {group === "Todos" ? "" : "deste grupo "}neste manejo.</p>
      )}
      <p className="mt-2 text-xs text-slate-500">
        Doses {units.includes("dose/100 kg") ? "por hectare e, no tratamento de semente, por 100 kg de semente" : "por hectare"}.
        {area ? " Volume = soma das doses por hectare × área dos talhões." : " Sem talhões cadastrados neste manejo, por isso não há volume."}
      </p>

      {design.varieties.length ? (
        <section className="mt-4">
          <h4 className="text-sm font-semibold">{design.format === "variedade" ? "Variedades que seguem este manejo" : "Variedades nos talhões"}</h4>
          <ul className="mt-2 flex flex-wrap gap-2" aria-label="Variedades">
            {varietyBadges(design.varieties, scopedPlots).map((item) => (
              <li className={`inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold ${techTone(item.tech)}`} key={item.name} title={item.tech ? `Tecnologia ${item.tech}` : undefined}>
                {item.name}
                {item.tech && !plainText(item.name).includes(plainText(item.tech)) ? <span className="text-xs font-medium opacity-75">{item.tech}</span> : null}
                {item.area ? <span className="text-xs font-medium opacity-75">· {Math.round(item.area).toLocaleString("pt-BR")} ha</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {scopedPlots.length ? (
        <section className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold">Abrangência por núcleo</h4>
            <button aria-expanded={showPlots} className="text-sm font-semibold text-emerald-800" onClick={() => setShowPlots(!showPlots)} type="button">
              {showPlots ? "Ocultar talhões" : `Ver ${scopedPlots.length} talhões`}
            </button>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {nuclei.map(([nucleus, info]) => (
              <span className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm" key={nucleus}>
                <strong>{nucleus}</strong> · {info.plots} talhões · {whole.format(info.area)} ha
              </span>
            ))}
          </div>
          {showPlots ? (() => {
            const term = plotFilter.plot.trim().toLocaleUpperCase("pt-BR");
            const keep = (plot: ManejoPlot, skip?: string) =>
              (skip === "nucleus" || !plotFilter.nucleus || plot.nucleus === plotFilter.nucleus) &&
              (skip === "farm" || !plotFilter.farm || plot.farm === plotFilter.farm) &&
              (skip === "tech" || !plotFilter.tech || plot.tech === plotFilter.tech) &&
              (skip === "variety" || !plotFilter.variety || plot.variety === plotFilter.variety) &&
              (!term || plot.plot.toLocaleUpperCase("pt-BR").includes(term));
            const listed = scopedPlots.filter((plot) => keep(plot));
            const choices = (key: "nucleus" | "farm" | "tech" | "variety") => [...new Set(scopedPlots.filter((plot) => keep(plot, key)).map((plot) => plot[key]).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
            const active = Object.values(plotFilter).some(Boolean);
            return (
            <>
            <div className="mt-2 flex flex-wrap items-end gap-2" aria-label="Filtros dos talhões">
              {([["nucleus", "Núcleo"], ["farm", "Fazenda"], ["tech", "Tecnologia"], ["variety", "Variedade"]] as const).map(([key, label]) => (
                <label className="grid gap-1 text-xs font-semibold" key={key}>
                  {label}
                  <select className="max-w-[200px] rounded-lg border border-slate-300 px-2 py-1 text-xs font-normal" onChange={(event) => setPlotFilter({ ...plotFilter, [key]: event.target.value })} value={plotFilter[key]}>
                    <option value="">Todos</option>
                    {choices(key).map((item) => <option key={item}>{item}</option>)}
                  </select>
                </label>
              ))}
              <label className="grid gap-1 text-xs font-semibold">
                Talhão
                <input className="w-28 rounded-lg border border-slate-300 px-2 py-1 text-xs font-normal" onChange={(event) => setPlotFilter({ ...plotFilter, plot: event.target.value })} placeholder="Ex.: AV-1" value={plotFilter.plot} />
              </label>
              {active ? <button className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold" onClick={() => setPlotFilter({ nucleus: "", farm: "", plot: "", tech: "", variety: "" })} type="button">Limpar</button> : null}
              <span className="pb-1 text-xs text-slate-500">{listed.length} talhões · {whole.format(listed.reduce((sum, plot) => sum + plot.area, 0))} ha</span>
            </div>
            <div className="mt-2 max-h-[360px] overflow-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-600">
                  <tr>{["Núcleo", "Fazenda", "Talhão", "Área (ha)", "Variedade", "Tecnologia"].map((head) => <th className="px-3 py-2 font-semibold" key={head}>{head}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {listed.map((plot, index) => (
                    <tr key={`${plot.nucleus}-${plot.plot}-${index}`}>
                      <td className="px-3 py-1.5">{plot.nucleus}</td>
                      <td className="px-3 py-1.5">{plot.farm}</td>
                      <td className="px-3 py-1.5 font-medium">{plot.plot}</td>
                      <td className="px-3 py-1.5 tabular-nums">{whole.format(plot.area)}</td>
                      <td className="px-3 py-1.5">{plot.variety || "—"}</td>
                      <td className="px-3 py-1.5">{plot.tech || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
            );
          })() : null}
        </section>
      ) : null}
    </article>
  );
}

function DesignEditor({ allGroups, busy, cultures, dirty, draft, error, families, onCancel, onChange, onSave, plotBase, productNames }: {
  allGroups: string[];
  busy: boolean;
  dirty: boolean;
  error: string;
  cultures: string[];
  draft: Draft;
  families: string[];
  onCancel: () => void;
  onChange: (draft: Draft) => void;
  onSave: () => void;
  plotBase: PlotBase | null;
  productNames: string[];
}) {
  const [showPlots, setShowPlots] = useState(draft.plots.length > 0 && draft.plots.length <= 40);
  const rule = normalizeCoverage(draft.coverage);
  const setRule = (changes: Partial<Coverage>) => set({ coverage: { ...rule, ...changes } });
  const options = [...new Set([...coverageOptions(plotBase, rule), ...rule.values])];
  const covered = resolveCoverage({ plots: draft.plots, coverage: rule }, plotBase);
  const set = (changes: Partial<Draft>) => onChange({ ...draft, ...changes });
  const setApplication = (key: string, changes: Partial<ManejoApplication>) => set({ applications: draft.applications.map((application) => (application.key === key ? { ...application, ...changes } : application)) });
  const setProduct = (index: number, changes: Partial<DraftProduct>) => set({ products: draft.products.map((product, i) => (i === index ? { ...product, ...changes } : product)) });
  const setPlot = (index: number, changes: Partial<ManejoPlot>) => set({ plots: draft.plots.map((plot, i) => (i === index ? { ...plot, ...changes } : plot)) });
  const preview = { ...fromDraft(draft), plots: covered.plots };
  const area = designArea(preview);
  const addApplication = () => {
    let n = draft.applications.length;
    while (draft.applications.some((application) => application.key === `n${n}`)) n += 1;
    set({ applications: [...draft.applications, { key: `n${n}`, label: `Aplicação ${draft.applications.length + 1}`, timing: "", dae: null, unit: "dose/ha" }] });
  };
  const removeApplication = (key: string) => {
    const used = draft.products.some((product) => parseDose(product.doses[key]) > 0);
    if (used && !window.confirm("Esta aplicação tem doses preenchidas. Remover mesmo assim?")) return;
    set({ applications: draft.applications.filter((application) => application.key !== key), products: draft.products.map((product) => ({ ...product, doses: Object.fromEntries(Object.entries(product.doses).filter(([k]) => k !== key)) })) });
  };
  // Remover produto com doses preenchidas pede confirmação, como já acontece ao remover uma aplicação.
  const removeProduct = (index: number) => {
    const product = draft.products[index];
    const hasDoses = Object.values(product.doses).some((value) => parseDose(value) > 0);
    if (hasDoses && !window.confirm(`Remover “${product.product || "este produto"}” e as doses preenchidas?`)) return;
    set({ products: draft.products.filter((_, i) => i !== index) });
  };
  const sortByDae = () => set({ applications: [...draft.applications].sort((a, b) => (a.dae ?? 99999) - (b.dae ?? 99999)) });
  const duplicates = draft.products.filter((product, index) => product.product.trim() && draft.products.findIndex((other) => other.product.trim().toUpperCase() === product.product.trim().toUpperCase() && other.group.trim().toLowerCase() === product.group.trim().toLowerCase()) !== index);

  return (
    <form
      aria-label="Editar manejo"
      className="grid min-w-0 gap-4 rounded-2xl border border-emerald-300 bg-white p-5 shadow-sm [&>*]:min-w-0"
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">{draft.id ? `Editando: ${draft.name}` : "Novo manejo"}</h3>
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-xs text-slate-500">{draft.id ? `Baseado na versão ${draft.revision}. Ao salvar, vira a versão ${draft.revision + 1}.` : "Será criado ao salvar."}</p>
          <button className={smallButton} onClick={() => void exportBook([preview], `manejo-${slug(draft.culture)}-${slug(draft.name)}.xlsx`)} type="button">Exportar como está</button>
        </div>
      </div>
      <datalist id="manejo-cultures">{cultures.map((item) => <option key={item} value={item} />)}</datalist>
      <datalist id="manejo-families">{families.map((item) => <option key={item} value={item} />)}</datalist>
      <datalist id="manejo-groups">{allGroups.map((item) => <option key={item} value={item} />)}</datalist>
      <datalist id="manejo-products">{productNames.map((item) => <option key={item} value={item} />)}</datalist>
      <div className="grid gap-3 md:grid-cols-4">
        <label className="grid gap-1 text-sm font-semibold">Nome<input className={input} maxLength={120} onChange={(event) => set({ name: event.target.value })} required value={draft.name} /></label>
        <label className="grid gap-1 text-sm font-semibold">Cultura<input className={input} list="manejo-cultures" maxLength={60} onChange={(event) => set({ culture: event.target.value })} required value={draft.culture} /></label>
        <label className="grid gap-1 text-sm font-semibold">Família<input className={input} list="manejo-families" maxLength={40} onChange={(event) => set({ family: event.target.value })} value={draft.family} /></label>
        <label className="grid gap-1 text-sm font-semibold">Observação<input className={input} maxLength={300} onChange={(event) => set({ note: event.target.value })} value={draft.note} /></label>
      </div>

      <section>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold">Produtos e doses</h4>
          <div className="flex gap-2">
            <button className={smallButton} onClick={sortByDae} type="button">Ordenar aplicações por DAE</button>
            <button className={smallButton} onClick={addApplication} type="button">+ Aplicação</button>
          </div>
        </div>
        <div className="mt-2 overflow-x-auto rounded-xl border border-slate-200">
          <table className="text-sm">
            <thead className="bg-slate-50 text-xs text-slate-600">
              <tr>
                <th className="sticky left-0 z-10 bg-slate-50 px-2 py-2 text-left font-semibold">Grupo</th>
                <th className="px-2 py-2 text-left font-semibold">Produto</th>
                <th className="bg-slate-100 px-2 py-2 text-right font-semibold">Total/ha</th>
                {draft.applications.map((application) => (
                  <th className="min-w-[120px] px-1 py-2 align-top font-normal" key={application.key}>
                    <div className="grid gap-1">
                      <input aria-label="Nome da aplicação" className={`${input} font-semibold`} onChange={(event) => setApplication(application.key, { label: event.target.value })} value={application.label} />
                      <div className="flex gap-1">
                        <input aria-label="DAE" className={`${input} w-16`} onChange={(event) => {
                          const raw = event.target.value.trim();
                          const dae = raw === "" ? null : Number(raw);
                          setApplication(application.key, { dae: dae !== null && Number.isFinite(dae) ? dae : null, timing: dae !== null && Number.isFinite(dae) ? `${dae} DAE` : application.timing.replace(/^-?\d+ DAE$/, "") });
                        }} placeholder="DAE" step={1} type="number" value={application.dae ?? ""} />
                        <select aria-label="Unidade" className={`${input} px-1`} onChange={(event) => setApplication(application.key, { unit: event.target.value })} value={application.unit}>
                          <option value="dose/ha">/ha</option>
                          <option value="dose/100 kg">/100 kg</option>
                        </select>
                        <button aria-label={`Remover ${application.label}`} className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-lg text-slate-500 hover:bg-rose-50 hover:text-rose-700" onClick={() => removeApplication(application.key)} type="button">×</button>
                      </div>
                    </div>
                  </th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {draft.products.map((product, index) => (
                <tr key={index}>
                  <td className="sticky left-0 z-10 bg-white px-1 py-1"><input aria-label="Grupo" className={`${input} w-32`} list="manejo-groups" onChange={(event) => setProduct(index, { group: event.target.value })} value={product.group} /></td>
                  <td className="px-1 py-1"><input aria-label="Produto" className={`${input} w-48`} list="manejo-products" onChange={(event) => setProduct(index, { product: event.target.value })} value={product.product} /></td>
                  <td className="bg-slate-50 px-2 py-1 text-right font-semibold tabular-nums">{dose.format(hectareDose(preview.products[index], preview.applications)) || "—"}</td>
                  {draft.applications.map((application) => (
                    <td className="px-1 py-1" key={application.key}>
                      <input
                        aria-label={`Dose de ${product.product || "produto"} em ${application.label}`}
                        className={`${input} w-full text-center ${parseDose(product.doses[application.key]) ? "bg-emerald-50 font-semibold" : ""}`}
                        inputMode="decimal"
                        onChange={(event) => setProduct(index, { doses: { ...product.doses, [application.key]: event.target.value } })}
                        value={product.doses[application.key] === undefined || product.doses[application.key] === 0 ? "" : String(product.doses[application.key]).replace(".", ",")}
                      />
                    </td>
                  ))}
                  <td className="px-1"><button aria-label={`Remover ${product.product || "produto"}`} className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-lg text-slate-500 hover:bg-rose-50 hover:text-rose-700" onClick={() => removeProduct(index)} type="button">×</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button className={`mt-2 ${smallButton}`} onClick={() => set({ products: [...draft.products, { group: draft.products.at(-1)?.group || draft.family, product: "", doses: {}, total: 0, applications: 0 }] })} type="button">+ Produto</button>
        {duplicates.length ? <p className="mt-2 text-sm text-rose-800">Produto repetido no mesmo grupo: {duplicates.map((product) => product.product).join(", ")}.</p> : null}
        <p className="mt-1 text-xs text-slate-500">Dose em branco ou zero = produto não aplicado naquela aplicação. Use vírgula ou ponto para decimais.</p>
      </section>

      <section>
        <label className="grid gap-1 text-sm font-semibold">
          Variedades (uma por linha)
          <textarea className={`${input} min-h-[70px] font-normal`} onChange={(event) => set({ varieties: event.target.value.split("\n") })} value={draft.varieties.join("\n")} />
        </label>
      </section>

      <section className="grid gap-3 rounded-xl border border-slate-200 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold">Abrangência ({covered.plots.length} talhões · {whole.format(area)} ha)</h4>
          {!plotBase ? <span className="text-xs text-amber-800">Base de talhões indisponível: a prévia usa os talhões gravados.</span> : null}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm font-semibold">
            Regra
            <select className={input} onChange={(event) => setRule({ mode: event.target.value as Coverage["mode"], values: [], ...(event.target.value === "manejoSoja" ? { crop: "soja" as const } : {}) })} value={rule.mode}>
              {coverageModes.map((item) => <option key={item.mode} value={item.mode}>{item.label}</option>)}
            </select>
          </label>
          {rule.mode !== "manejoSoja" ? (
            <label className="grid gap-1 text-sm font-semibold">
              Cultura do talhão
              <select className={input} onChange={(event) => setRule({ crop: event.target.value as Coverage["crop"], values: rule.mode === "lista" ? rule.values : [] })} value={rule.crop}>
                <option value="soja">Soja (safra)</option>
                <option value="safrinha">Safrinha</option>
              </select>
            </label>
          ) : null}
          <p className="max-w-md pb-1 text-xs text-slate-500">{coverageModes.find((item) => item.mode === rule.mode)?.help}</p>
        </div>
        {rule.mode !== "lista" && options.length ? (
          <fieldset>
            <legend className="text-xs font-semibold text-slate-600">{rule.mode === "variedade" ? "Variedades" : rule.mode === "tecnologia" ? "Tecnologias" : rule.mode === "cultura" ? "Cultura da safrinha" : "Manejos"}</legend>
            <div className="mt-1 flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">
              {options.map((option) => (
                <label className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs ${rule.values.includes(option) ? "border-emerald-700 bg-emerald-50" : "border-slate-300"}`} key={option}>
                  <input checked={rule.values.includes(option)} onChange={() => setRule({ values: rule.values.includes(option) ? rule.values.filter((item) => item !== option) : [...rule.values, option] })} type="checkbox" />
                  {option}
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}
        {rule.mode === "lista" ? (
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <button aria-expanded={showPlots} className={smallButton} onClick={() => setShowPlots(!showPlots)} type="button">{showPlots ? "Ocultar talhões" : "Editar talhões"}</button>
              <button className={smallButton} onClick={() => { setShowPlots(true); set({ plots: [...draft.plots, { nucleus: "", farm: "", plot: "", area: 0, variety: "", tech: "" }] }); }} type="button">+ Talhão</button>
              <span className="text-xs text-slate-500">Informe o código do talhão; núcleo, fazenda, área, variedade e tecnologia vêm da base.</span>
            </div>
            {covered.missing.length ? <p className="mt-1 text-xs text-amber-800">Não encontrados na base: {covered.missing.join(", ")}.</p> : null}
            {showPlots ? (
              <div className="mt-2 max-h-[360px] overflow-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[620px] text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-600">
                    <tr>{["Talhão", "Núcleo", "Fazenda", "Área (ha)", "Variedade", ""].map((head) => <th className="px-2 py-2 text-left font-semibold" key={head}>{head}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {draft.plots.map((plot, index) => {
                      const found = plotBase?.plots.find((item) => item.plot.trim().toUpperCase() === plot.plot.trim().toUpperCase());
                      return (
                        <tr key={index}>
                          <td className="px-1 py-1"><input aria-label="Talhão" className={`${input} w-24`} list="manejo-plots" onChange={(event) => setPlot(index, { plot: event.target.value })} value={plot.plot} /></td>
                          <td className="px-2 py-1">{found?.nucleus || plot.nucleus || "—"}</td>
                          <td className="px-2 py-1">{found?.farm || plot.farm || "—"}</td>
                          <td className="px-2 py-1 tabular-nums">{whole.format(found?.area ?? plot.area)}</td>
                          <td className="px-2 py-1">{(rule.crop === "soja" ? found?.soy : found?.safrinha) || plot.variety || "—"}</td>
                          <td className="px-1"><button aria-label={`Remover talhão ${plot.plot}`} className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-lg text-slate-500 hover:bg-rose-50 hover:text-rose-700" onClick={() => set({ plots: draft.plots.filter((_, i) => i !== index) })} type="button">×</button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : null}
            <datalist id="manejo-plots">{(plotBase?.plots || []).map((item) => <option key={item.id} value={item.plot}>{`${item.nucleus} · ${item.farm} · ${item.area} ha`}</option>)}</datalist>
          </div>
        ) : null}
      </section>

      <div className="sticky bottom-0 z-20 -mx-5 -mb-5 grid gap-2 rounded-b-2xl border-t border-slate-200 bg-white/95 px-5 py-3 backdrop-blur">
        {error ? <p className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p> : null}
        <div className="flex flex-wrap items-center gap-2">
          <button className={primaryButton} disabled={busy || duplicates.length > 0} type="submit">{busy ? "Salvando…" : "Salvar"}</button>
          <button className={secondaryButton} disabled={busy} onClick={onCancel} type="button">Cancelar</button>
          <span className="text-xs text-slate-500">{duplicates.length ? "Corrija o produto repetido para salvar." : dirty ? "Alterações não salvas." : "Nenhuma alteração."}</span>
        </div>
      </div>
    </form>
  );
}

// Esqueleto da lista e do detalhe enquanto os manejos e a base de talhões carregam.
function LoadingSkeleton() {
  return (
    <div aria-busy="true" className="grid gap-4 xl:grid-cols-[300px_minmax(0,1fr)]" role="status">
      <span className="sr-only">Carregando manejos e base de talhões…</span>
      <div className="grid content-start gap-2">
        {[0, 1, 2, 3].map((item) => <div className="h-16 animate-pulse rounded-xl bg-slate-100 motion-reduce:animate-none" key={item} />)}
      </div>
      <div className="h-80 animate-pulse rounded-2xl bg-slate-100 motion-reduce:animate-none" />
    </div>
  );
}

// Talhões e variedades da cultura que não estão em nenhum manejo de cada família (pela base de talhões).
function CoveragePanel({ culture, gaps, missingFamilies }: { culture: string; gaps: CoverageGap[]; missingFamilies: string[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const withGaps = gaps.filter((gap) => gap.missing.length);
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="Cobertura dos manejos">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Cobertura dos manejos · {culture}</h3>
        <span className="text-xs text-slate-500">Talhões da cultura na base de Talhões e variedades que nenhum manejo da família cobre.</span>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {[...gaps].sort((a, b) => orderOf(familyOrder, a.family) - orderOf(familyOrder, b.family)).map((gap) => {
          const missingArea = Math.round((gap.total.area - gap.covered.area) * 100) / 100;
          const complete = !gap.missing.length;
          // Parte da área da cultura já coberta por algum manejo da família (motiva a fechar o que falta).
          const percent = complete ? 100 : gap.total.area > 0 ? Math.min(99, Math.floor((gap.covered.area / gap.total.area) * 100)) : 0;
          return (
            <button
              aria-expanded={open === gap.family}
              className={`rounded-xl border px-3 py-2 text-left text-xs ${complete ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-300 bg-amber-50 text-amber-950"} ${open === gap.family ? "ring-2 ring-amber-500" : ""}`}
              disabled={complete}
              key={gap.family}
              onClick={() => setOpen(open === gap.family ? null : gap.family)}
              type="button"
            >
              <strong className="block">{familyLabel(gap.family)}</strong>
              <span className="block">{complete ? `Todos os ${gap.total.plots} talhões cobertos` : `${percent}% da área coberta · faltam ${gap.missing.length} talhão(ões), ${whole.format(missingArea)} ha`}</span>
              <span aria-hidden="true" className="mt-1.5 block h-1.5 w-full min-w-40 overflow-hidden rounded-full bg-white">
                <span className={`block h-full rounded-full ${complete ? "bg-emerald-600" : "bg-amber-500"}`} style={{ width: `${percent}%` }} />
              </span>
              {!complete ? <span className="mt-1 block text-amber-900">{gap.byVariety.length} variedade(s) · ver quais</span> : null}
            </button>
          );
        })}
        {missingFamilies.map((family) => (
          <span className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-900" key={family}>
            <strong className="block">{familyLabel(family)}</strong>
            Nenhum manejo nesta cultura
          </span>
        ))}
      </div>
      {withGaps.filter((gap) => gap.family === open).map((gap) => (
        <div className="mt-3 overflow-x-auto rounded-xl border border-amber-200" key={gap.family}>
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-amber-50 text-xs uppercase text-amber-900">
              <tr>{["Variedade", "Tecnologia", "Talhões sem manejo", "Área (ha)"].map((head) => <th className="px-3 py-2 font-semibold" key={head}>{head}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {gap.byVariety.map((item) => (
                <tr key={`${item.variety}|${item.tech}`}>
                  <td className="px-3 py-1.5 font-medium">{item.variety}</td>
                  <td className="px-3 py-1.5">{item.tech}</td>
                  <td className="px-3 py-1.5 text-xs text-slate-700">{item.plots.join(", ")}</td>
                  <td className="px-3 py-1.5 tabular-nums">{whole.format(item.area)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="bg-amber-50/50 px-3 py-1.5 text-xs text-amber-900">Para cobrir: inclua a variedade ou a tecnologia na regra de um manejo de {familyLabel(gap.family).toLowerCase()} (Editar › Abrangência), crie um manejo novo, ou confira se o nome da variedade na base é o mesmo do manejo.</p>
        </div>
      ))}
    </section>
  );
}
