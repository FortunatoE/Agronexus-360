// Posicionamento de herbicida talhão a talhão: cada etapa (toco, rebrota,
// dessecação, pré, pós…) tem opções de receita com uma condição sobre o
// contexto do talhão (cultura e tecnologia da safra anterior, tecnologia da
// soja plantada). A primeira opção que atende é a escolhida; o coordenador
// pode trocar talhão a talhão. Usado pela tela e pelo servidor.
import type { BasePlot, PlotBase } from "@/lib/plot-base";

export type PositionCondition = { prevCrop: string[]; prevTech: string[]; soyTech: string[] };
export type PositionProduct = { group: string; product: string; dose: number };
export type PositionOption = { id: string; name: string; when: PositionCondition; products: PositionProduct[] };
export type PositionStage = { key: string; label: string; timing: string; dae: number | null; options: PositionOption[] };
// overrides[TALHÃO][etapa] = id da opção, ou "nenhum" para não aplicar.
export type Positioning = { stages: PositionStage[]; overrides: Record<string, Record<string, string>> };

export const noOption = "nenhum";
export const noPreviousCrop = "SEM SAFRINHA";
export const conditionLabels: Record<keyof PositionCondition, string> = { prevCrop: "Cultura anterior", prevTech: "Tecnologia anterior", soyTech: "Tecnologia da soja" };

const clean = (value: unknown, max = 80) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const plain = (value: unknown) => clean(value).normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
const round = (value: number) => Math.round(value * 1e6) / 1e6;

export class PositioningValidationError extends Error {
  name = "PositioningValidationError";
}

// Cultura da safrinha anterior a partir do sistema anterior ("SOJA + ALGODÃO" → "ALGODÃO").
export function previousCrop(plot: Pick<BasePlot, "prevSystem">) {
  const system = plain(plot.prevSystem);
  if (/ALGOD/.test(system)) return "ALGODÃO";
  if (/MILHETO/.test(system)) return "MILHETO";
  if (/MILHO/.test(system)) return "MILHO";
  if (/BRACH/.test(system)) return "BRACHIARIA";
  if (/CAPIM|MOMBA/.test(system)) return "CAPIM";
  return noPreviousCrop;
}

export const plotContext = (plot: BasePlot) => ({ prevCrop: previousCrop(plot), prevTech: clean(plot.prevTech, 20) || "—", soyTech: clean(plot.soyTech, 20) || "—" });
export type PlotContext = ReturnType<typeof plotContext>;
export const plotKey = (plot: Pick<BasePlot, "plot">) => plain(plot.plot);

export function matchesCondition(when: PositionCondition, context: PlotContext) {
  return (Object.keys(conditionLabels) as (keyof PositionCondition)[]).every((key) => !when[key].length || when[key].some((value) => plain(value) === plain(context[key])));
}

export function describeCondition(when: PositionCondition) {
  if (when.soyTech.includes("(somente manual)")) return "Só por escolha manual";
  const parts = (Object.keys(conditionLabels) as (keyof PositionCondition)[]).filter((key) => when[key].length).map((key) => `${conditionLabels[key]}: ${when[key].join(", ")}`);
  return parts.join(" · ") || "Padrão (todos os talhões)";
}

export const describeRecipe = (option: Pick<PositionOption, "products">) => option.products.map((item) => `${item.product} ${String(item.dose).replace(".", ",")}`).join(" + ") || "—";

// Talhões que entram no posicionamento: os que têm soja na safra.
export const positioningPlots = (base: PlotBase) => base.plots.filter((plot) => clean(plot.soy) && clean(plot.soy) !== "0");

export type StageChoice = { optionId: string | null; automaticId: string | null; manual: boolean };

export function chooseStage(stage: PositionStage, plot: BasePlot, overrides: Positioning["overrides"]): StageChoice {
  const automatic = stage.options.find((option) => matchesCondition(option.when, plotContext(plot)))?.id ?? null;
  // Ajuste manual vale só para o talhão ajustado; talhão novo ou dividido depois segue a regra pelo próprio contexto da base.
  const manual = overrides[plotKey(plot)]?.[stage.key];
  if (manual === noOption) return { optionId: null, automaticId: automatic, manual: true };
  if (manual && stage.options.some((option) => option.id === manual)) return { optionId: manual, automaticId: automatic, manual: manual !== automatic };
  return { optionId: automatic, automaticId: automatic, manual: false };
}

export function planPositioning(positioning: Positioning, base: PlotBase) {
  return positioningPlots(base).map((plot) => ({
    plot,
    context: plotContext(plot),
    choices: Object.fromEntries(positioning.stages.map((stage) => [stage.key, chooseStage(stage, plot, positioning.overrides)])) as Record<string, StageChoice>,
  }));
}

// Volume por produto: dose × área dos talhões que receberam cada opção.
export function positioningVolumes(positioning: Positioning, base: PlotBase) {
  const plan = planPositioning(positioning, base);
  const totals = new Map<string, { group: string; product: string; volume: number; byStage: Record<string, number>; byNucleus: Record<string, number> }>();
  for (const row of plan) {
    for (const stage of positioning.stages) {
      const option = stage.options.find((item) => item.id === row.choices[stage.key]?.optionId);
      for (const item of option?.products || []) {
        const key = `${plain(item.group)}|${plain(item.product)}`;
        const current = totals.get(key) || { group: item.group, product: item.product, volume: 0, byStage: {}, byNucleus: {} };
        const volume = item.dose * row.plot.area;
        current.volume = round(current.volume + volume);
        current.byStage[stage.key] = round((current.byStage[stage.key] || 0) + volume);
        current.byNucleus[row.plot.nucleus] = round((current.byNucleus[row.plot.nucleus] || 0) + volume);
        totals.set(key, current);
      }
    }
  }
  return [...totals.values()].sort((a, b) => a.group.localeCompare(b.group) || b.volume - a.volume);
}

export function optionUsage(positioning: Positioning, base: PlotBase) {
  const usage = new Map<string, { plots: number; area: number; manual: number }>();
  for (const row of planPositioning(positioning, base)) {
    for (const stage of positioning.stages) {
      const choice = row.choices[stage.key];
      const key = `${stage.key}|${choice.optionId ?? noOption}`;
      const current = usage.get(key) || { plots: 0, area: 0, manual: 0 };
      current.plots += 1;
      current.area = round(current.area + row.plot.area);
      if (choice.manual) current.manual += 1;
      usage.set(key, current);
    }
  }
  return usage;
}

const list = (value: unknown) => [...new Set((Array.isArray(value) ? value : []).map((item) => clean(item, 40)).filter(Boolean))].slice(0, 100);

export function normalizePositioning(input: unknown): Positioning {
  const value = (input && typeof input === "object" ? input : {}) as Partial<Positioning>;
  const stageKeys = new Set<string>();
  const stages: PositionStage[] = (Array.isArray(value.stages) ? value.stages : []).slice(0, 30).map((stage, index) => {
    let key = clean(stage?.key, 40) || `e${index}`;
    while (stageKeys.has(key)) key = `${key}_`;
    stageKeys.add(key);
    const optionIds = new Set<string>();
    const options: PositionOption[] = (Array.isArray(stage?.options) ? stage.options : []).slice(0, 40).map((option, optionIndex) => {
      let id = clean(option?.id, 40) || `o${optionIndex}`;
      while (optionIds.has(id) || id === noOption) id = `${id}_`;
      optionIds.add(id);
      const seen = new Set<string>();
      const products = (Array.isArray(option?.products) ? option.products : []).slice(0, 40).map((item) => {
        const dose = Number(String(item?.dose ?? "").replace(",", "."));
        return { group: clean(item?.group, 40) || "Herbicida", product: clean(item?.product).toLocaleUpperCase("pt-BR"), dose: Number.isFinite(dose) && dose > 0 ? round(dose) : 0 };
      }).filter((item) => {
        const productKey = plain(item.product);
        if (!item.product || !item.dose || seen.has(productKey)) return false;
        seen.add(productKey);
        return true;
      });
      const when = (option?.when || {}) as Partial<PositionCondition>;
      return { id, name: clean(option?.name, 80) || `Opção ${optionIndex + 1}`, when: { prevCrop: list(when.prevCrop), prevTech: list(when.prevTech), soyTech: list(when.soyTech) }, products };
    });
    const dae = stage?.dae === null || stage?.dae === undefined || String(stage.dae).trim() === "" ? null : Number(stage.dae);
    return { key, label: clean(stage?.label, 80) || `Etapa ${index + 1}`, timing: clean(stage?.timing, 60), dae: dae !== null && Number.isFinite(dae) ? Math.round(dae) : null, options };
  });
  const overrides: Positioning["overrides"] = {};
  for (const [plot, choices] of Object.entries(value.overrides || {}).slice(0, 5000)) {
    const kept: Record<string, string> = {};
    for (const [stageKey, optionId] of Object.entries(choices || {})) {
      const stage = stages.find((item) => item.key === stageKey);
      if (stage && (optionId === noOption || stage.options.some((option) => option.id === optionId))) kept[stageKey] = String(optionId);
    }
    if (Object.keys(kept).length) overrides[plain(plot)] = kept;
  }
  if (!stages.length) throw new PositioningValidationError("O posicionamento precisa de ao menos uma etapa.");
  return { stages, overrides };
}

// Exportação no formato da planilha: talhão a talhão, opção e doses de cada etapa.
export function positioningExport(positioning: Positioning, base: PlotBase) {
  const plan = planPositioning(positioning, base);
  const optionOf = (stage: PositionStage, id: string | null) => stage.options.find((option) => option.id === id);
  const plots = plan.map((row) => {
    const line: Record<string, string | number> = {
      NUCLEO: row.plot.nucleus, FAZENDA: row.plot.farm, TL: row.plot.plot, AREA: row.plot.area,
      "CULTURA SAFRA ANTERIOR": row.plot.prevSystem, "VARIEDADE SAFRA ANTERIOR": row.plot.prevSafrinha, "TEC ANTERIOR": row.plot.prevTech,
      SOJA: row.plot.soy, TEC2: row.plot.soyTech,
    };
    for (const stage of positioning.stages) {
      const option = optionOf(stage, row.choices[stage.key].optionId);
      line[stage.label] = option ? `${option.name}${row.choices[stage.key].manual ? " (ajustado)" : ""}` : "—";
    }
    return line;
  });
  const doses = plan.flatMap((row) => positioning.stages.flatMap((stage) => (optionOf(stage, row.choices[stage.key].optionId)?.products || []).map((item) => ({
    NUCLEO: row.plot.nucleus, TL: row.plot.plot, AREA: row.plot.area, Etapa: stage.label, Momento: stage.timing, Opção: optionOf(stage, row.choices[stage.key].optionId)?.name || "", Grupo: item.group, Produto: item.product, Dose: item.dose, Volume: round(item.dose * row.plot.area),
  }))));
  const rules = positioning.stages.flatMap((stage) => stage.options.map((option, index) => ({ Etapa: stage.label, Momento: stage.timing, Prioridade: index + 1, Opção: option.name, Condição: describeCondition(option.when), Receita: describeRecipe(option) })));
  return { plots, doses, rules, volumes: positioningVolumes(positioning, base).map((item) => ({ Grupo: item.group, Produto: item.product, Volume: item.volume, ...Object.fromEntries(Object.entries(item.byNucleus).sort()) })) };
}

// Colunas de produto de cada etapa: todos os produtos que aparecem em alguma opção, na ordem em que surgem.
export function stageProducts(stage: PositionStage) {
  const seen = new Map<string, string>();
  for (const option of stage.options) for (const item of option.products) if (!seen.has(plain(item.product))) seen.set(plain(item.product), item.product);
  return [...seen.values()];
}

export function doseIn(stage: PositionStage, optionId: string | null, product: string) {
  const option = stage.options.find((item) => item.id === optionId);
  return option?.products.find((item) => plain(item.product) === plain(product))?.dose ?? null;
}

// Planilha no formato dos coordenadores: talhão nas linhas; nas colunas DAE → etapa → produto; doses nas células.
export function positioningSheet(positioning: Positioning, base: PlotBase) {
  const context = ["NUCLEO", "FAZENDA", "TL", "AREA", "CULTURA", "CULTURA SAFRA ANTERIOR", "VARIEDADE SAFRA ANTERIOR", "SOJA", "TEC2"];
  const columns = positioning.stages.flatMap((stage) => stageProducts(stage).map((product) => ({ stage, product })));
  const blank = context.map(() => "");
  const header: (string | number)[][] = [
    [...blank.slice(0, -1), "DAE", ...columns.map(({ stage }) => (stage.dae ?? stage.timing) || "")],
    [...blank.slice(0, -1), "ETAPA", ...columns.map(({ stage }) => stage.label)],
    [...context, ...columns.map(({ product }) => product)],
  ];
  const rows = planPositioning(positioning, base).map((row) => [
    row.plot.nucleus, row.plot.farm, row.plot.plot, row.plot.area, row.plot.system, row.plot.prevSystem, row.plot.prevSafrinha, row.plot.soy, row.plot.soyTech,
    ...columns.map(({ stage, product }) => doseIn(stage, row.choices[stage.key].optionId, product) ?? ""),
  ]);
  return [...header, ...rows];
}

// ---------- Copiar e colar (linha, etapa ou coluna de um talhão para outros) ----------
export type CopyMode = "linha" | "etapa" | "coluna";
export type CopyRequest = { source: string; targets: string[]; mode: CopyMode; stageKey?: string; product?: string };
export const manualOnly: PositionCondition = { prevCrop: [], prevTech: [], soyTech: ["(somente manual)"] };

const recipeKey = (products: PositionProduct[]) => products.map((item) => `${plain(item.product)}:${item.dose}`).sort().join("|");

// Atribui a opção (ou "não aplicar") ao talhão numa etapa; se for igual à automática, tira o ajuste manual.
function assign(positioning: Positioning, plot: BasePlot, stage: PositionStage, optionId: string | null) {
  const key = plotKey(plot);
  const automatic = chooseStage(stage, plot, {}).optionId;
  const current = { ...(positioning.overrides[key] || {}) };
  if (optionId === automatic) delete current[stage.key];
  else current[stage.key] = optionId ?? noOption;
  if (Object.keys(current).length) positioning.overrides[key] = current;
  else delete positioning.overrides[key];
}

export function copyPositioning(positioning: Positioning, base: PlotBase, request: CopyRequest) {
  const next: Positioning = structuredClone(positioning);
  const plots = positioningPlots(base);
  const byKey = new Map(plots.map((plot) => [plotKey(plot), plot]));
  const source = byKey.get(plain(request.source));
  if (!source) return { positioning: next, changed: 0, created: 0 };
  const targets = request.targets.map((code) => byKey.get(plain(code))).filter((plot): plot is BasePlot => Boolean(plot) && plotKey(plot as BasePlot) !== plotKey(source));
  const stages = request.mode === "linha" ? next.stages : next.stages.filter((stage) => stage.key === request.stageKey);
  let changed = 0;
  let created = 0;
  for (const stage of stages) {
    const sourceChoice = chooseStage(stage, source, next.overrides).optionId;
    for (const plot of targets) {
      const before = chooseStage(stage, plot, next.overrides).optionId;
      if (request.mode !== "coluna") {
        if (before === sourceChoice) continue;
        assign(next, plot, stage, sourceChoice);
        changed += 1;
        continue;
      }
      // Coluna: muda só a dose de um produto na receita do talhão (reaproveita ou cria uma opção "ajuste").
      const product = request.product || "";
      const sourceItem = stage.options.find((option) => option.id === sourceChoice)?.products.find((item) => plain(item.product) === plain(product));
      const option = stage.options.find((item) => item.id === before);
      const products = (option?.products || []).filter((item) => plain(item.product) !== plain(product));
      if (sourceItem) products.push({ ...sourceItem });
      if (recipeKey(products) === recipeKey(option?.products || [])) continue;
      let target = products.length ? stage.options.find((item) => recipeKey(item.products) === recipeKey(products)) : undefined;
      if (products.length && !target) {
        target = {
          id: `aj${stage.options.length + 1}-${created + 1}`,
          name: `${option?.name ?? "Ajuste"} · ${sourceItem ? `${sourceItem.product} ${String(sourceItem.dose).replace(".", ",")}` : `sem ${product}`}`,
          when: structuredClone(manualOnly),
          products,
        };
        stage.options.push(target);
        created += 1;
      }
      assign(next, plot, stage, target?.id ?? null);
      changed += 1;
    }
  }
  return { positioning: next, changed, created };
}
