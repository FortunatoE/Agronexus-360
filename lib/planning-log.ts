// Log de alterações do planejamento: compara duas versões salvas (de um manejo
// ou da base de talhões) e descreve o que mudou, em frases curtas.
import { describeCondition, describeRecipe, noOption, type Positioning } from "@/lib/herbicide-positioning";
import { describeCoverage } from "@/lib/manejo-coverage";
import type { ManejoApplication, ManejoDesign } from "@/lib/manejo-parse";
import { plotColumns, type BasePlot, type BaseVariety, type PlotBase } from "@/lib/plot-base";

const maxChanges = 80;
const fmt = (value: unknown) => {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "number") return String(Math.round(value * 1e6) / 1e6).replace(".", ",");
  if (typeof value === "boolean") return value ? "Sim" : "Não";
  return String(value);
};
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const appLabel = (application: Pick<ManejoApplication, "label" | "timing" | "dae">) => {
  const when = application.timing || (application.dae !== null && application.dae !== undefined ? `${application.dae} DAE` : "");
  return `${application.label}${when ? ` (${when})` : ""}`;
};

function limit(changes: string[]) {
  return changes.length > maxChanges ? [...changes.slice(0, maxChanges), `… e mais ${changes.length - maxChanges} alteração(ões)`] : changes;
}

function diffPositioning(before: Positioning | undefined, after: Positioning | undefined, changes: string[]) {
  if (!before || !after) return;
  const optionName = (positioning: Positioning, stageKey: string, id: string | undefined) => {
    if (!id) return "automática";
    if (id === noOption) return "não aplicar";
    return positioning.stages.find((stage) => stage.key === stageKey)?.options.find((option) => option.id === id)?.name ?? id;
  };
  for (const stage of after.stages) {
    const old = before.stages.find((item) => item.key === stage.key);
    if (!old) {
      changes.push(`Etapa incluída: ${stage.label}`);
      continue;
    }
    if (old.label !== stage.label) changes.push(`Etapa renomeada: ${old.label} → ${stage.label}`);
    if (old.dae !== stage.dae || old.timing !== stage.timing) changes.push(`${stage.label} · DAE: ${fmt(old.dae ?? old.timing)} → ${fmt(stage.dae ?? stage.timing)}`);
    for (const option of stage.options) {
      const prev = old.options.find((item) => item.id === option.id);
      if (!prev) {
        changes.push(`${stage.label} · opção incluída: ${option.name} (${describeRecipe(option)}; ${describeCondition(option.when)})`);
        continue;
      }
      if (prev.name !== option.name) changes.push(`${stage.label} · opção renomeada: ${prev.name} → ${option.name}`);
      if (!same(prev.when, option.when)) changes.push(`${stage.label} · ${option.name} · condição: ${describeCondition(prev.when)} → ${describeCondition(option.when)}`);
      const products = new Set([...prev.products, ...option.products].map((item) => item.product));
      for (const product of products) {
        const a = prev.products.find((item) => item.product === product)?.dose;
        const b = option.products.find((item) => item.product === product)?.dose;
        if (a === b) continue;
        if (a === undefined) changes.push(`${stage.label} · ${option.name} · produto incluído: ${product} ${fmt(b)}`);
        else if (b === undefined) changes.push(`${stage.label} · ${option.name} · produto retirado: ${product}`);
        else changes.push(`${stage.label} · ${option.name} · ${product}: ${fmt(a)} → ${fmt(b)}`);
      }
    }
    if (old.options.map((item) => item.id).filter((id) => stage.options.some((option) => option.id === id)).join() !== stage.options.map((item) => item.id).filter((id) => old.options.some((option) => option.id === id)).join()) {
      changes.push(`${stage.label} · ordem das opções alterada`);
    }
    for (const option of old.options) if (!stage.options.some((item) => item.id === option.id)) changes.push(`${stage.label} · opção retirada: ${option.name}`);
  }
  for (const stage of before.stages) if (!after.stages.some((item) => item.key === stage.key)) changes.push(`Etapa retirada: ${stage.label}`);
  const plots = new Set([...Object.keys(before.overrides), ...Object.keys(after.overrides)]);
  for (const plot of [...plots].sort()) {
    for (const stage of after.stages) {
      const a = before.overrides[plot]?.[stage.key];
      const b = after.overrides[plot]?.[stage.key];
      if (a === b) continue;
      changes.push(`Talhão ${plot} · ${stage.label}: ${optionName(before, stage.key, a)} → ${optionName(after, stage.key, b)}`);
    }
  }
}

// O que mudou entre duas versões de um manejo (before = null: criação).
export function diffDesign(before: ManejoDesign | null, after: ManejoDesign, deleted = false): string[] {
  if (deleted) return ["Manejo excluído"];
  if (!before) return [`Manejo criado: ${after.culture} · ${after.family} · ${after.name}`];
  const changes: string[] = [];
  for (const [key, label] of [["name", "Nome"], ["culture", "Cultura"], ["family", "Família"], ["note", "Observação"]] as const) {
    if (before[key] !== after[key]) changes.push(`${label}: ${fmt(before[key])} → ${fmt(after[key])}`);
  }
  if (!same(before.coverage, after.coverage)) changes.push(`Abrangência: ${describeCoverage(before.coverage)} → ${describeCoverage(after.coverage)}`);
  if (after.format !== "posicionamento") {
    for (const application of after.applications) {
      const old = before.applications.find((item) => item.key === application.key);
      if (!old) changes.push(`Aplicação incluída: ${appLabel(application)}`);
      else {
        if (old.label !== application.label) changes.push(`Aplicação renomeada: ${old.label} → ${application.label}`);
        if (old.dae !== application.dae || old.timing !== application.timing) changes.push(`${application.label} · DAE: ${fmt(old.dae ?? old.timing)} → ${fmt(application.dae ?? application.timing)}`);
        if (old.unit !== application.unit) changes.push(`${application.label} · unidade: ${old.unit} → ${application.unit}`);
      }
    }
    for (const application of before.applications) if (!after.applications.some((item) => item.key === application.key)) changes.push(`Aplicação retirada: ${appLabel(application)}`);
    const id = (product: { group: string; product: string }) => `${product.group}|${product.product}`;
    for (const product of after.products) {
      const old = before.products.find((item) => id(item) === id(product));
      if (!old) {
        changes.push(`Produto incluído: ${product.product} (${product.group})`);
        continue;
      }
      for (const application of after.applications) {
        const a = old.doses[application.key];
        const b = product.doses[application.key];
        if (a !== b) changes.push(`${product.product} · ${appLabel(application)}: ${fmt(a)} → ${fmt(b)}`);
      }
    }
    for (const product of before.products) if (!after.products.some((item) => id(item) === id(product))) changes.push(`Produto retirado: ${product.product} (${product.group})`);
  }
  const plotsBefore = new Set(before.plots.map((plot) => plot.plot));
  const plotsAfter = new Set(after.plots.map((plot) => plot.plot));
  const added = [...plotsAfter].filter((plot) => !plotsBefore.has(plot));
  const removed = [...plotsBefore].filter((plot) => !plotsAfter.has(plot));
  if (added.length) changes.push(`Talhões incluídos na lista: ${added.join(", ")}`);
  if (removed.length) changes.push(`Talhões retirados da lista: ${removed.join(", ")}`);
  const varAdded = after.varieties.filter((item) => !before.varieties.includes(item));
  const varRemoved = before.varieties.filter((item) => !after.varieties.includes(item));
  if (varAdded.length) changes.push(`Variedades incluídas: ${varAdded.join(", ")}`);
  if (varRemoved.length) changes.push(`Variedades retiradas: ${varRemoved.join(", ")}`);
  diffPositioning(before.positioning, after.positioning, changes);
  return limit(changes.length ? changes : ["Salvo sem alterações de conteúdo"]);
}

// O que mudou entre duas versões da base de talhões e variedades.
export function diffPlotBase(before: PlotBase | null, after: PlotBase): string[] {
  if (!before) return [`Base criada: ${after.plots.length} talhões, ${after.varieties.length} variedades`];
  const changes: string[] = [];
  const key = (plot: BasePlot) => plot.id || plot.plot;
  const beforeById = new Map(before.plots.map((plot) => [key(plot), plot]));
  const afterIds = new Set(after.plots.map(key));
  for (const plot of after.plots) {
    const old = beforeById.get(key(plot));
    if (!old) {
      changes.push(`Talhão incluído: ${plot.plot} (${plot.nucleus}, ${plot.farm}, ${fmt(plot.area)} ha)`);
      continue;
    }
    for (const column of plotColumns) {
      if (!same(old[column.key], plot[column.key])) changes.push(`${plot.plot} · ${column.label}: ${fmt(old[column.key])} → ${fmt(plot[column.key])}`);
    }
  }
  for (const plot of before.plots) if (!afterIds.has(key(plot))) changes.push(`Talhão retirado: ${plot.plot} (${plot.nucleus}, ${fmt(plot.area)} ha)`);
  const vKey = (variety: BaseVariety) => variety.name.toUpperCase();
  for (const variety of after.varieties) {
    const old = before.varieties.find((item) => vKey(item) === vKey(variety));
    if (!old) {
      changes.push(`Variedade incluída no catálogo: ${variety.name}`);
      continue;
    }
    for (const [field, label] of [["nameBJ", "Padrão BJ"], ["culture", "Cultura"], ["tech", "Tecnologia"], ["seedsPerMeter", "Sem/m"], ["sts", "STS"], ["cycle", "Ciclo"]] as const) {
      if (!same(old[field], variety[field])) changes.push(`Catálogo · ${variety.name} · ${label}: ${fmt(old[field])} → ${fmt(variety[field])}`);
    }
  }
  for (const variety of before.varieties) if (!after.varieties.some((item) => vKey(item) === vKey(variety))) changes.push(`Variedade retirada do catálogo: ${variety.name}`);
  // Sementes: contagem e alterações por lista (o detalhe fica nas versões).
  for (const [field, label] of [["seedQuotes", "Cotações de semente"], ["seedClosings", "Fechamentos de semente"], ["seedLeftovers", "Sobras de semente"]] as const) {
    const old = before[field] || [];
    const now = after[field] || [];
    if (!same(old, now)) changes.push(`${label}: ${old.length} → ${now.length} linha(s)${old.length === now.length ? " (valores alterados)" : ""}`);
  }
  for (const [culture, label] of [["SOJA", "soja"], ["ALGODÃO", "algodão"], ["MILHO", "milho"]] as const) {
    const old = before.seedSpacing?.[culture];
    const now = after.seedSpacing?.[culture];
    if (old !== undefined && now !== undefined && old !== now) changes.push(`Espaçamento ${label}: ${fmt(old)} → ${fmt(now)} m`);
    const oldPack = before.seedPackaging?.[culture];
    const newPack = after.seedPackaging?.[culture];
    if (oldPack !== undefined && newPack !== undefined && oldPack !== newPack) changes.push(`Embalagem ${label}: ${fmt(oldPack)} → ${fmt(newPack)} sementes`);
    const oldOwn = before.seedOwnSeed?.[culture];
    const newOwn = after.seedOwnSeed?.[culture];
    if (oldOwn !== undefined && newOwn !== undefined && oldOwn !== newOwn) changes.push(`Sem. BE ${label}: ${newOwn ? "passa a descontar" : "deixa de descontar"} a área de semente própria`);
  }
  return limit(changes.length ? changes : ["Salvo sem alterações de conteúdo"]);
}
