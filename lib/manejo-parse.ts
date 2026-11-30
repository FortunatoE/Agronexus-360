// Planejamento de manejo: leitura das planilhas dos coordenadores (MANEJO SOJA,
// HERBICIDA SOJA, FUNGICIDA ALGODAO, TS e SULCO…). Não se relaciona com o
// planejamento importado do SAP: é o desenho a ser seguido.
//
// Três formatos, reconhecidos pelos cabeçalhos (as colunas mudam de posição):
// - receita: GRUPO | PRODUTO | … | APLIC. 01…  (dose/ha por aplicação, DAE na linha de cima)
// - talhão: NUCLEO | FAZENDA | TL | AREA | … produtos (dose/ha por talhão, etapa na linha de cima)
// - variedade: VARIEDADE | TEC | produtos marcados com "X" (dose e etapa nas linhas de cima)
// e ainda TS/biológicos (dose por 100 kg de semente e dose no sulco).
import type * as XLSXModule from "xlsx";
import type { Coverage } from "@/lib/manejo-coverage";
import type { Positioning } from "@/lib/herbicide-positioning";

type XLSX = typeof XLSXModule;
type Cell = string | number | boolean | Date | null | undefined;
type Grid = Cell[][];

export type ManejoFormat = "receita" | "talhao" | "variedade" | "tratamento" | "posicionamento";
export type ManejoApplication = { key: string; label: string; timing: string; dae: number | null; unit: string };
export type ManejoProduct = { group: string; product: string; doses: Record<string, number>; total: number; applications: number };
export type ManejoPlot = { nucleus: string; farm: string; plot: string; area: number; variety: string; tech: string };
export type ManejoDesign = {
  id: string;
  culture: string;
  family: string;
  name: string;
  format: ManejoFormat;
  sheet: string;
  applications: ManejoApplication[];
  products: ManejoProduct[];
  plots: ManejoPlot[];
  varieties: string[];
  note: string;
  // Regra de abrangência ligada à base de talhões (ausente = lista de talhões).
  coverage?: Coverage;
  // Posicionamento talhão a talhão (formato "posicionamento", ex.: herbicida soja).
  positioning?: Positioning;
};
export type ManejoFile = { key: string; fileName: string; culture: string; family: string; designs: ManejoDesign[]; warnings: string[] };

const plain = (value: unknown) =>
  String(value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toUpperCase();
const text = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").trim();
function num(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const raw = text(value).replace(/\./g, "").replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(raw)) return null;
  return Number(raw);
}
const round = (value: number) => Math.round(value * 1e6) / 1e6;

// Grupo: só a primeira letra maiúscula ("FERT FOLIAR" vira "Fert foliar").
const groupAliases: Record<string, string> = { FUNGICIDAS: "FUNGICIDA", HERBICIDAS: "HERBICIDA", INSETICIDAS: "INSETICIDA", ADJUVANTES: "ADJUVANTE", "ADUBO FOLIAR": "FERT FOLIAR", "FERT. FOLIAR": "FERT FOLIAR" };
const groupLabel = (value: string) => {
  const key = plain(value);
  const lower = (groupAliases[key] || text(value)).toLocaleLowerCase("pt-BR");
  return lower.charAt(0).toLocaleUpperCase("pt-BR") + lower.slice(1);
};

// "DESSECAÇÃO PLANTIO (SOJA)" vira "Dessecação plantio (soja)"; termos com dígito ficam como estão.
function titleCase(value: string) {
  const words = text(value).split(" ").map((word) => (/\d/.test(word) ? word : word.toLocaleLowerCase("pt-BR")));
  const sentence = words.join(" ");
  return sentence.charAt(0).toLocaleUpperCase("pt-BR") + sentence.slice(1);
}
// Nome de aba: siglas curtas (STP, B3RF) ficam em maiúsculas.
function sheetLabel(value: string) {
  const clean = text(value);
  return /\d/.test(clean) || (clean.length <= 5 && clean === clean.toLocaleUpperCase("pt-BR")) ? clean : titleCase(clean);
}

export function manejoFileKey(fileName: string) {
  const base = String(fileName).split(/[\\/]/).pop() || "";
  return plain(base.replace(/\.(xlsx|xlsm|xls)$/i, ""));
}

export function isManejoFileName(fileName: string) {
  const base = String(fileName).split(/[\\/]/).pop() || "";
  if (base.startsWith("~$") || !/\.(xlsx|xlsm)$/i.test(base)) return false;
  return /^(MANEJO|HERBICIDA|FUNGICIDA|TS E SULCO|COUNTER)\b/.test(manejoFileKey(base));
}

export function manejoFileMeta(fileName: string) {
  const key = manejoFileKey(fileName);
  const culture = /SOJA|REGENERATIV/.test(key) ? "Soja" : /ALGOD/.test(key) ? "Algodão" : /MILHO/.test(key) ? "Milho" : "Várias culturas";
  const family = /^HERBICIDA/.test(key) ? "Herbicida" : /^FUNGICIDA/.test(key) ? "Fungicida" : /^TS E SULCO/.test(key) ? "TS e sulco" : /^COUNTER/.test(key) ? "Nematicida" : "Manejo";
  return { key, culture, family };
}

// Lê só a área preenchida (algumas abas têm milhares de colunas vazias formatadas).
function gridOf(xlsx: XLSX, sheet: XLSXModule.WorkSheet): Grid {
  let maxR = -1;
  let maxC = -1;
  for (const address of Object.keys(sheet)) {
    if (address.startsWith("!")) continue;
    const cell = sheet[address] as XLSXModule.CellObject;
    if (cell?.v === undefined || cell.v === null || cell.v === "") continue;
    const { r, c } = xlsx.utils.decode_cell(address);
    if (r > maxR) maxR = r;
    if (c > maxC) maxC = c;
  }
  if (maxR < 0) return [];
  return xlsx.utils.sheet_to_json<Cell[]>(sheet, { header: 1, raw: true, defval: null, blankrows: true, range: { s: { r: 0, c: 0 }, e: { r: maxR, c: maxC } } });
}

const rowText = (row: Cell[] | undefined) => (row || []).map(plain);
const isEmptyRow = (row: Cell[] | undefined) => !row || row.every((cell) => text(cell) === "");
const findCol = (headers: string[], test: (header: string) => boolean, from = 0) => headers.findIndex((header, index) => index >= from && test(header));

function timingOf(value: Cell) {
  const n = num(value);
  if (n !== null) return { timing: `${n} DAE`, dae: n };
  const label = text(value);
  const match = plain(label).match(/(-?\d+)\s*DA[EP]/);
  return { timing: label, dae: match ? Number(match[1]) : null };
}

// Etapa de cada coluna: o rótulo mais próximo à esquerda numa linha de etapas (células mescladas).
function stageAt(row: Cell[] | undefined, column: number, from: number) {
  if (!row || !row.slice(from).some((cell) => text(cell) && num(cell) === null)) return null;
  for (let c = column; c >= from; c -= 1) if (text(row[c]) && num(row[c]) === null) return { column: c, label: text(row[c]) };
  return null;
}

// PREMISSA: nome da coluna na planilha → nome do produto (Atributo→Produto, Produto→Material, Material→Sistema).
function premissaOf(xlsx: XLSX, workbook: XLSXModule.WorkBook) {
  const names = new Map<string, string>();
  const types = new Map<string, string>();
  const name = workbook.SheetNames.find((sheetName) => plain(sheetName) === "PREMISSA");
  if (!name) return { names, types };
  const grid = gridOf(xlsx, workbook.Sheets[name]);
  const headers = rowText(grid[0]);
  for (const [from, to] of [["ATRIBUTO", "PRODUTO"], ["PRODUTO", "MATERIAL"], ["MATERIAL", "SISTEMA"]]) {
    const c = headers.indexOf(from);
    if (c < 0 || headers[c + 1] !== to) continue;
    for (const row of grid.slice(1)) if (text(row[c]) && text(row[c + 1])) names.set(plain(row[c]), text(row[c + 1]));
  }
  const productCol = headers.indexOf("PRODUTO");
  if (productCol >= 0 && /^TIPO/.test(headers[productCol + 1] || "")) {
    for (const row of grid.slice(1)) if (text(row[productCol])) types.set(plain(row[productCol]), text(row[productCol + 1]) || "TS");
  }
  return { names, types };
}

const productName = (header: Cell, names: Map<string, string>) => {
  const key = plain(header);
  const found = names.get(key) || names.get(key.replace(/\d+$/, "").trim());
  return (found || text(header).replace(/\d+$/, "").replace(/\.$/, "").trim()).toLocaleUpperCase("pt-BR");
};

function addDose(products: Map<string, ManejoProduct>, group: string, product: string, key: string, dose: number) {
  const id = `${plain(group)}|${plain(product)}`;
  const current = products.get(id) || { group, product, doses: {}, total: 0, applications: 0 };
  current.doses[key] = round((current.doses[key] || 0) + dose);
  products.set(id, current);
}

function finishProducts(products: Map<string, ManejoProduct>) {
  return [...products.values()]
    .map((product) => {
      const values = Object.values(product.doses).filter((dose) => dose > 0);
      return { ...product, total: round(values.reduce((sum, dose) => sum + dose, 0)), applications: values.length };
    })
    .filter((product) => product.applications > 0);
}

const usedApplications = (applications: ManejoApplication[], products: ManejoProduct[]) =>
  applications.filter((application) => products.some((product) => (product.doses[application.key] || 0) > 0));

// ---------- Receita: GRUPO | PRODUTO | TOTAL | N° APLIC. | APLIC. 01… ----------
function parseRecipe(grid: Grid, headerRow: number) {
  const headers = rowText(grid[headerRow]);
  const groupCol = headers.indexOf("GRUPO");
  const productCol = headers.indexOf("PRODUTO");
  const fixedEnd = Math.max(groupCol, productCol, findCol(headers, (h) => h === "TOTAL"), findCol(headers, (h) => /^N. APLIC/.test(h)));
  const timingRow = grid[headerRow - 1];
  const applications: ManejoApplication[] = [];
  const columns: { col: number; key: string }[] = [];
  headers.forEach((header, col) => {
    if (col <= fixedEnd || !header) return;
    const above = timingRow?.[col];
    const isGeneric = /^APLIC/.test(header);
    const timing = timingOf(above);
    const key = `a${col}`;
    applications.push({ key, label: isGeneric && timing.dae === null && timing.timing ? titleCase(timing.timing) : titleCase(text(grid[headerRow][col])), timing: isGeneric && timing.dae === null ? "" : timing.timing, dae: timing.dae, unit: "dose/ha" });
    columns.push({ col, key });
  });
  const products = new Map<string, ManejoProduct>();
  let blank = 0;
  for (let r = headerRow + 1; r < grid.length; r += 1) {
    const row = grid[r];
    if (isEmptyRow(row)) {
      if (++blank >= 5) break;
      continue;
    }
    blank = 0;
    if (plain(row[productCol]) === "PRODUTO") break;
    const product = text(row[productCol]);
    if (!product) continue;
    const group = groupLabel(text(row[groupCol]) || "Sem grupo");
    for (const { col, key } of columns) {
      const dose = num(row[col]);
      if (dose && dose > 0) addDose(products, group, product.toLocaleUpperCase("pt-BR"), key, dose);
    }
  }
  const list = finishProducts(products);
  return { applications: usedApplications(applications, list), products: list };
}

// ---------- TS / biológicos: GRUPO | PRODUTO | ATIVO | DOSE P/ 100 KG | DOSE SULCO HA ----------
function parseTreatment(grid: Grid) {
  const products = new Map<string, ManejoProduct>();
  let cols: { group: number; product: number; seed: number; furrow: number } | null = null;
  for (const row of grid) {
    const headers = rowText(row);
    if (headers.includes("PRODUTO") && headers.some((h) => /100 ?KG/.test(h))) {
      cols = { group: headers.indexOf("GRUPO"), product: headers.indexOf("PRODUTO"), seed: findCol(headers, (h) => /100 ?KG/.test(h)), furrow: findCol(headers, (h) => /SULCO/.test(h)) };
      continue;
    }
    if (!cols || !text(row[cols.product])) continue;
    const group = "TS e sulco";
    const product = text(row[cols.product]).toLocaleUpperCase("pt-BR");
    const seed = num(row[cols.seed]);
    const furrow = cols.furrow >= 0 ? num(row[cols.furrow]) : null;
    if (seed && seed > 0) addDose(products, group, product, "ts", seed);
    if (furrow && furrow > 0) addDose(products, group, product, "sulco", furrow);
  }
  const list = finishProducts(products);
  const applications = usedApplications([
    { key: "ts", label: "Tratamento de semente", timing: "", dae: null, unit: "dose/100 kg" },
    { key: "sulco", label: "Sulco", timing: "", dae: null, unit: "dose/ha" },
  ], list);
  return { applications, products: list };
}

// ---------- Talhão: NUCLEO | FAZENDA | TL | AREA | … | produtos ----------
const descriptive = /^(NUCLEO|FAZENDA|TL|TALHAO|AREA.*|CULTURA.*|VARIEDADE.*|SOJA \d.*|SAFRINHA.*|MILHO \d.*|ALGODAO \d.*|TEC\d*|STS\??|POP\.?|SEM\. ?BE|SEM ?\/ ?M|VOLUME\d*|.*\bVOLUME\b.*|VALOR|PRODUTOS?|TIPO\??|NUCLEO BJ|VARIEDADE BJ|OBS.*)$/;
const doseUnit = /^(KG|LT|L|G|ML)\s*\/\s*(HA|100 ?KG)$/;

type PlotRow = { plot: ManejoPlot; doses: { stage: string; product: string; dose: number }[] };

function plotColumns(headers: string[]) {
  return {
    nucleus: headers.indexOf("NUCLEO"),
    farm: headers.indexOf("FAZENDA"),
    plot: findCol(headers, (h) => h === "TL" || h === "TALHAO"),
    area: headers.indexOf("AREA"),
    variety: findCol(headers, (h) => /^(SOJA|MILHO|ALGODAO) \d+ ?\/ ?\d+$/.test(h) || h === "VARIEDADE"),
    tech: findCol(headers, (h) => /^TEC\d*$/.test(h)),
  };
}

function plotOf(row: Cell[], cols: ReturnType<typeof plotColumns>): ManejoPlot | null {
  const plot = text(row[cols.plot]);
  const area = num(row[cols.area]);
  if (!plot || !text(row[cols.nucleus]) || area === null) return null;
  return {
    nucleus: text(row[cols.nucleus]),
    farm: text(row[cols.farm]),
    plot,
    area,
    variety: cols.variety >= 0 ? text(row[cols.variety]) : "",
    tech: cols.tech >= 0 ? text(row[cols.tech]) : "",
  };
}

function parsePlots(grid: Grid, headerRow: number, premissa: ReturnType<typeof premissaOf>) {
  const headers = rowText(grid[headerRow]);
  const cols = plotColumns(headers);
  const body = grid.slice(headerRow + 1);
  // Coluna de produto: cabeçalho não descritivo com alguma dose numérica.
  const productCols: { col: number; doseCol: number; header: Cell; unit: string }[] = [];
  headers.forEach((header, col) => {
    if (col <= cols.area || !header || descriptive.test(header) || doseUnit.test(header)) return;
    const next = headers[col + 1] || "";
    if (doseUnit.test(next)) {
      productCols.push({ col, doseCol: col + 1, header: grid[headerRow][col], unit: /100/.test(plain(next)) ? "dose/100 kg" : "dose/ha" });
      return;
    }
    if (body.some((row) => (num(row[col]) || 0) !== 0)) productCols.push({ col, doseCol: col, header: grid[headerRow][col], unit: "dose/ha" });
  });
  const stageRow = grid[headerRow - 1];
  const offsetRow = grid[headerRow - 2];
  const firstProduct = productCols[0]?.col ?? 0;
  const stages = new Map<string, ManejoApplication>();
  const stageOf = (col: number, header: Cell, unit: string) => {
    const suffix = unit === "dose/ha" ? "" : `-${unit}`;
    const type = premissa.types.get(plain(header));
    if (type) {
      const isSeed = plain(type) === "TS";
      const key = `t-${plain(type)}${suffix}`;
      if (!stages.has(key)) stages.set(key, { key, label: isSeed ? "Tratamento de semente" : titleCase(type), timing: "", dae: null, unit: isSeed ? "dose/100 kg" : unit });
      return key;
    }
    const stage = stageAt(stageRow, col, firstProduct);
    if (!stage) {
      const key = `s${suffix}`;
      if (!stages.has(key)) stages.set(key, { key, label: unit === "dose/ha" ? "Aplicação" : "Tratamento de semente", timing: "", dae: null, unit });
      return key;
    }
    const key = `s${stage.column}${suffix}`;
    if (!stages.has(key)) {
      const offset = num(offsetRow?.[stage.column]);
      const raw = text(offsetRow?.[stage.column]);
      stages.set(key, { key, label: titleCase(stage.label), timing: offset !== null ? `${offset} DAE` : /^[\d\s/]+$/.test(raw) ? `${raw} DAE` : raw, dae: offset, unit });
    }
    return key;
  };
  const columnStage = productCols.map((column) => ({ ...column, stage: stageOf(column.col, column.header, column.unit), product: productName(column.header, premissa.names) }));
  const rows: PlotRow[] = [];
  for (const row of body) {
    const plot = plotOf(row, cols);
    if (!plot) continue;
    const doses = columnStage
      .map((column) => ({ stage: column.stage, product: column.product, dose: num(row[column.doseCol]) || 0 }))
      .filter((entry) => entry.dose > 0);
    rows.push({ plot, doses });
  }
  return { rows, stages: [...stages.values()], productCount: productCols.length };
}

// Coberturas especiais (ex.: AREA APHELENCHOIDES, AREA REGENERATIVA) numa aba PLANEJAMENTO sem produtos.
function parseCoverage(grid: Grid, headerRow: number) {
  const headers = rowText(grid[headerRow]);
  const cols = plotColumns(headers);
  const specials = headers.map((header, col) => ({ col, name: header.match(/^AREA (.+)$/)?.[1] || "" })).filter((item) => item.name);
  const byName = new Map<string, ManejoPlot[]>(specials.map((item) => [item.name, []]));
  const standard: ManejoPlot[] = [];
  for (const row of grid.slice(headerRow + 1)) {
    const plot = plotOf(row, cols);
    if (!plot) continue;
    const special = specials.find((item) => (num(row[item.col]) || 0) > 0);
    if (special) byName.get(special.name)?.push({ ...plot, area: num(row[special.col]) || 0 });
    else standard.push(plot);
  }
  return { standard, byName };
}

// ---------- Variedade: VARIEDADE | TEC | produtos com "X" ----------
function parseVarieties(grid: Grid, headerRow: number, premissa: ReturnType<typeof premissaOf>) {
  const headers = rowText(grid[headerRow]);
  const varietyCol = headers.indexOf("VARIEDADE");
  const techCol = headers.indexOf("TEC");
  const first = Math.max(varietyCol, techCol) + 1;
  const doseRow = grid[headerRow - 1];
  const stageRow = grid[headerRow - 2];
  const applications = new Map<string, ManejoApplication>();
  const columns: { col: number; stage: string; product: string; dose: number }[] = [];
  for (let col = first; col < headers.length; col += 1) {
    if (!headers[col]) continue;
    const stage = stageAt(stageRow, col, first);
    const key = stage ? `s${stage.column}` : "s";
    if (!applications.has(key)) {
      const timing = timingOf(stage?.label ?? "");
      const label = stage ? titleCase(text(stage.label).replace(/\s*\(.*\)\s*$/, "")) : "Aplicação";
      applications.set(key, { key, label, timing: timing.dae !== null ? `${timing.dae} DAE` : "", dae: timing.dae, unit: "dose/ha" });
    }
    columns.push({ col, stage: key, product: productName(grid[headerRow][col], premissa.names), dose: num(doseRow?.[col]) || 0 });
  }
  const groups = new Map<string, { varieties: string[]; techs: Set<string>; marked: typeof columns }>();
  for (const row of grid.slice(headerRow + 1)) {
    const variety = text(row[varietyCol]);
    if (!variety) continue;
    const marked = columns.filter((column) => plain(row[column.col]) === "X");
    const signature = marked.map((column) => column.col).join(",");
    const group = groups.get(signature) || { varieties: [], techs: new Set<string>(), marked };
    group.varieties.push(variety);
    if (text(row[techCol])) group.techs.add(text(row[techCol]));
    groups.set(signature, group);
  }
  return { applications: [...applications.values()], groups: [...groups.values()] };
}

function headerRowWhere(grid: Grid, test: (headers: string[]) => boolean, maxRows = 15) {
  for (let r = 0; r < Math.min(grid.length, maxRows); r += 1) if (test(rowText(grid[r]))) return r;
  return -1;
}

const skippedSheet = /^(PREMISSA|RESUMO|DETALHES.*|AVALIACAO.*|DIN_.*|ESTOQUE|APLICADO|PRODUTOS-SAFRA|OBSERVACOES|PLANILHA\d*)$/;

export function parseManejoWorkbook(xlsx: XLSX, data: ArrayBuffer | Uint8Array, fileName: string): ManejoFile {
  const workbook = xlsx.read(data, { type: "array" });
  const meta = manejoFileMeta(fileName);
  const premissa = premissaOf(xlsx, workbook);
  const designs: ManejoDesign[] = [];
  const warnings: string[] = [];
  const coverages: ReturnType<typeof parseCoverage>[] = [];
  const hidden = new Set((workbook.Workbook?.Sheets || []).filter((sheet) => sheet.Hidden).map((sheet) => sheet.name));
  const base = (sheet: string, name: string, format: ManejoFormat): Omit<ManejoDesign, "applications" | "products" | "plots" | "varieties"> => ({
    id: `${meta.key}::${sheet}::${name}`,
    culture: meta.culture,
    family: meta.family,
    name,
    format,
    sheet,
    note: "",
  });

  for (const sheetName of workbook.SheetNames) {
    if (hidden.has(sheetName) || skippedSheet.test(plain(sheetName))) continue;
    const grid = gridOf(xlsx, workbook.Sheets[sheetName]);
    if (!grid.length) continue;

    const recipeRow = headerRowWhere(grid, (h) => h.includes("GRUPO") && h.includes("PRODUTO") && h.some((x) => /^APLIC|^PRE PLANTIO|^PRE EMERG/.test(x)));
    if (recipeRow >= 0) {
      const parsed = parseRecipe(grid, recipeRow);
      // A soja tem três manejos: Padrão, Aphelenchoides (aba própria) e Regenerativo (arquivo próprio).
      const name = sheetLabel(text(sheetName).replace(/^MANEJO\b/i, "").replace(/_/g, " ").trim()) || (/REGENERATIV/.test(meta.key) ? "Regenerativo" : "Padrão");
      if (parsed.products.length) designs.push({ ...base(sheetName, name, "receita"), ...parsed, plots: [], varieties: [] });
      else warnings.push(`${sheetName}: receita sem doses preenchidas.`);
      continue;
    }
    if (headerRowWhere(grid, (h) => h.includes("PRODUTO") && h.some((x) => /100 ?KG/.test(x))) >= 0) {
      const parsed = parseTreatment(grid);
      // TS e biológicos ficam com a família "TS e sulco", não com o manejo geral.
      if (parsed.products.length) designs.push({ ...base(sheetName, /REGENERATIV/.test(meta.key) ? "TS e biológicos (regenerativo)" : "TS e biológicos", "tratamento"), family: "TS e sulco", ...parsed, plots: [], varieties: [] });
      continue;
    }
    const varietyRow = headerRowWhere(grid, (h) => h.includes("VARIEDADE") && h.includes("TEC") && !h.includes("TL"));
    if (varietyRow >= 2) {
      const parsed = parseVarieties(grid, varietyRow, premissa);
      parsed.groups.forEach((group, index) => {
        const products = new Map<string, ManejoProduct>();
        for (const column of group.marked) if (column.dose > 0) addDose(products, meta.family, column.product, column.stage, column.dose);
        const list = finishProducts(products);
        const name = group.varieties.length === 1 ? group.varieties[0] : `${group.varieties[0]} e mais ${group.varieties.length - 1}`;
        designs.push({
          ...base(sheetName, `${name}`, "variedade"),
          id: `${meta.key}::${sheetName}::v${index}`,
          applications: usedApplications(parsed.applications, list),
          products: list,
          plots: [],
          varieties: group.varieties,
          note: [...group.techs].join(", "),
        });
      });
      continue;
    }
    const plotRow = headerRowWhere(grid, (h) => h.includes("NUCLEO") && h.includes("AREA") && (h.includes("TL") || h.includes("TALHAO")));
    if (plotRow >= 0) {
      const parsed = parsePlots(grid, plotRow, premissa);
      if (!parsed.productCount) {
        const coverage = parseCoverage(grid, plotRow);
        if (coverage.byName.size) coverages.push(coverage);
        continue;
      }
      // Talhões com as mesmas doses formam uma variante do manejo.
      const variants = new Map<string, PlotRow[]>();
      let empty = 0;
      for (const row of parsed.rows) {
        if (!row.doses.length) {
          empty += 1;
          continue;
        }
        const signature = row.doses.map((entry) => `${entry.stage}|${entry.product}|${entry.dose}`).sort().join(";");
        variants.set(signature, [...(variants.get(signature) || []), row]);
      }
      const ordered = [...variants.values()].sort((a, b) => b.reduce((s, r) => s + r.plot.area, 0) - a.reduce((s, r) => s + r.plot.area, 0));
      const techLabel = (rows: PlotRow[]) => {
        const techs = [...new Set(rows.map((row) => row.plot.tech).filter(Boolean))];
        if (techs.length === 1) return techs[0];
        const products = [...new Set(rows[0].doses.map((entry) => entry.product))];
        return products.length <= 2 ? products.join(" + ") : "Variante";
      };
      const labels = ordered.map(techLabel);
      const seen = new Map<string, number>();
      ordered.forEach((rows, index) => {
        const products = new Map<string, ManejoProduct>();
        for (const entry of rows[0].doses) addDose(products, meta.family, entry.product, entry.stage, entry.dose);
        const list = finishProducts(products);
        const label = labels[index];
        const count = (seen.get(label) || 0) + 1;
        seen.set(label, count);
        const repeated = labels.filter((item) => item === label).length > 1;
        designs.push({
          ...base(sheetName, repeated ? `${label} · ${String.fromCharCode(64 + Math.min(count, 26))}` : label, "talhao"),
          id: `${meta.key}::${sheetName}::t${index}`,
          applications: usedApplications(parsed.stages, list),
          products: list,
          plots: rows.map((row) => row.plot),
          varieties: [...new Set(rows.map((row) => row.plot.variety).filter(Boolean))],
          note: "",
        });
      });
      if (empty) warnings.push(`${sheetName}: ${empty} talhão(ões) sem nenhuma dose.`);
      continue;
    }
    warnings.push(`${sheetName}: aba não reconhecida.`);
  }

  // Abrangência das receitas a partir da aba PLANEJAMENTO.
  const recipes = designs.filter((design) => design.format === "receita");
  for (const coverage of coverages) {
    const specials = [...coverage.byName.entries()];
    if (recipes.length === 1 && specials.length === 1) {
      recipes[0].plots = specials[0][1];
      recipes[0].note = `Área ${specials[0][0].toLocaleLowerCase("pt-BR")}`;
      continue;
    }
    for (const recipe of recipes) {
      const special = specials.find(([name]) => plain(recipe.name).slice(0, 6) === name.slice(0, 6));
      if (special) {
        recipe.plots = special[1];
        recipe.note = `Área ${special[0].toLocaleLowerCase("pt-BR")}`;
      } else if (recipe.name === "Padrão") {
        recipe.plots = coverage.standard;
        recipe.note = specials.length ? `Talhões sem área ${specials.map(([name]) => name.toLocaleLowerCase("pt-BR")).join(" / ")}` : "";
      }
    }
  }
  if (!designs.length) warnings.push("Nenhum manejo reconhecido no arquivo.");
  return { ...meta, fileName: String(fileName).split(/[\\/]/).pop() || fileName, designs, warnings };
}

// Volume de um produto num manejo: soma das doses × área dos talhões (quando a dose é por hectare).
export function designArea(design: Pick<ManejoDesign, "plots">) {
  return round(design.plots.reduce((sum, plot) => sum + plot.area, 0));
}
// Dose por hectare somada nas aplicações (tratamento de semente fica fora).
export function hectareDose(product: ManejoProduct, applications: ManejoApplication[]) {
  return round(applications.filter((application) => application.unit === "dose/ha").reduce((sum, application) => sum + (product.doses[application.key] || 0), 0));
}
export function productVolume(product: ManejoProduct, applications: ManejoApplication[], area: number) {
  const dose = hectareDose(product, applications);
  return dose > 0 && area > 0 ? round(dose * area) : null;
}
