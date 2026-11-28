import { normalizeMaterial, type DimensionBundle } from "./material-dimension";
import { headerKey, productFor, quantityFor, readPendingOrderDetails, readText, standardQuantity, type OperationalRow } from "./reconciliation";
import { sapItemHeaders, sapLotHeaders, sapOrderHeaders, sapTransitDestinationHeaders, sapUnitHeaders } from "./sap-logistics-fields.mjs";

export function sapIdentifier(value: string) {
  const key = normalizeMaterial(value);
  return /^\d+$/.test(key) ? key.replace(/^0+(?=\d)/, "") : key;
}

export function logisticsUnit(value: string) {
  const unit = normalizeMaterial(value);
  const aliases: Record<string, string> = { LT: "L", LTR: "L", KGM: "KG", UND: "UN", UNID: "UN" };
  return aliases[unit] || unit;
}

export function pendingSapQuantity(row: OperationalRow) {
  return readPendingOrderDetails(row).remaining ?? quantityFor(row, "pending");
}

type PendingLine = { reference: string; physicalMaterial: string; row: OperationalRow };

/**
 * Concilia cada linha de pedido pendente com a MB5T antes dos visuais.
 * O saldo em trânsito só é descontado da própria linha SAP compatível,
 * nunca apenas pelo nome do material.
 */
export function matchPendingTransitRows(
  pendingRows: OperationalRow[],
  inTransit: OperationalRow[],
  bundle?: DimensionBundle,
) {
  return matchPendingTransit(
    pendingRows.map((row) => ({
      reference: readText(row, ...sapOrderHeaders, "Documento", "Doc. compra"),
      physicalMaterial: readText(
        row,
        "Descrição Material",
        "Descricao Material",
        "Produto solicitado",
        "Material solicitado",
        "Texto material",
        "Texto breve material",
        "Produto",
      ),
      row,
    })),
    inTransit,
    bundle
      ? {
          pendingQuantity: (row) => {
            const product = productFor(row, "pending", bundle);
            return standardQuantity(row, "pending", product, bundle);
          },
          transitQuantity: (row) => {
            const product = productFor(row, "transit", bundle);
            return standardQuantity(row, "transit", product, bundle);
          },
        }
      : undefined,
  );
}

export function matchPendingTransit(
  pending: PendingLine[],
  inTransit: OperationalRow[],
  quantities?: {
    pendingQuantity?: (row: OperationalRow) => number;
    transitQuantity?: (row: OperationalRow) => number;
  },
) {
  const orders = new Map<string, Array<{
    row: OperationalRow; item: string; material: string; code: string; destination: string; unit: string; quantity: number;
  }>>();
  for (const { reference, physicalMaterial, row } of pending) {
    const order = sapIdentifier(reference);
    const quantity = quantities?.pendingQuantity?.(row) ?? pendingSapQuantity(row);
    if (!order || quantity <= 0) continue;
    const lines = orders.get(order) || [];
    lines.push({
      row, quantity,
      item: sapIdentifier(readPendingOrderDetails(row).item || readText(row, ...sapItemHeaders)),
      material: normalizeMaterial(physicalMaterial),
      code: sapIdentifier(readText(row, "Material", "Código material", "MAT")),
      destination: sapIdentifier(readText(row, "Centro", "CEN")),
      unit: logisticsUnit(readText(row, ...sapUnitHeaders)),
    });
    orders.set(order, lines);
  }

  const transitByRow = new Map<OperationalRow, number>();
  for (const row of inTransit) {
    const lines = orders.get(sapIdentifier(readText(row, ...sapOrderHeaders, "Documento")));
    let amount = quantities?.transitQuantity?.(row) ?? quantityFor(row, "transit");
    if (!lines || amount <= 0 || ["X", "S", "SIM", "TRUE"].includes(headerKey(readText(row, "Eliminado?", "Cancelado")))) continue;
    const item = sapIdentifier(readPendingOrderDetails(row).item || readText(row, ...sapItemHeaders));
    const code = sapIdentifier(readText(row, "Material", "Código material", "MAT"));
    const material = normalizeMaterial(readText(row, "Texto breve material", "Descrição material", "Insumo", "Produto"));
    const destination = sapIdentifier(readText(row, ...sapTransitDestinationHeaders));
    const unit = logisticsUnit(readText(row, ...sapUnitHeaders));
    const matches = lines.filter((line) => {
      if (item && line.item && item !== line.item) return false;
      if (unit && line.unit && unit !== line.unit) return false;
      if (destination && line.destination && destination !== line.destination) return false;
      if (code && line.code) return code === line.code;
      return !material || !line.material || material === line.material;
    });
    const exact = item ? matches.filter((line) => line.item === item) : [];
    const candidates = exact.length ? exact : matches;
    if (candidates.length !== 1 && !exact.length) continue;
    for (const line of candidates) {
      const alreadyMatched = transitByRow.get(line.row) || 0;
      const allocated = Math.min(amount, line.quantity - alreadyMatched);
      transitByRow.set(line.row, alreadyMatched + allocated);
      amount -= allocated;
      if (amount <= 0) break;
    }
  }
  return transitByRow;
}

const webLotHeaders = ["Lote Bravo", "Lote Web", "Lote"];
const webProductHeaders = ["Descrição Produto", "Insumo Web", "Produto Web", "Material Web", "Produto"];

export type LogisticsSapLotOption = {
  available: number;
  center: string;
  expiry: string;
  locations: string[];
  lot: string;
  product: string;
};

/**
 * Retorna os lotes ainda disponíveis na ZMM_BATCH para o material que está
 * sendo faturado. A escolha do lote acontece apenas após a WebAgil definir a
 * solicitação: nesta etapa o usuário enxerga o saldo físico SAP sem precisar
 * digitar ou adivinhar o lote.
 */
export function logisticsSapLotsForItem(
  sapStock: OperationalRow[],
  line: {
    lot: string; product: string; sapLot?: string; sapCode?: string; sapProduct?: string; center?: string;
  },
  item: {
    product: string; productCode: string; standardProduct?: string; requestProduct?: string; adjustmentRequired?: boolean;
  },
): LogisticsSapLotOption[] {
  const code = sapIdentifier(line.sapCode || item.productCode);
  const products = new Set(
    [
      line.sapProduct,
      item.product,
      item.standardProduct,
      !item.adjustmentRequired ? item.requestProduct : "",
      line.product,
    ]
      .map(normalizeMaterial)
      .filter(Boolean),
  );
  // O WebAgil usa hífens no lote (ex.: 010-25-25600), enquanto a BATCH
  // traz somente os dígitos (0102525600). sapIdentifier normaliza as duas
  // grafias para a mesma chave, permitindo destacar o lote correto.
  const preferredLot = sapIdentifier(line.sapLot || line.lot || "");
  const lotsByCode = new Map<string, LogisticsSapLotOption>();
  const lotsByName = new Map<string, LogisticsSapLotOption>();

  for (const row of sapStock) {
    const lot = readText(row, ...sapLotHeaders);
    const product = readText(row, "Texto breve material", "Descrição material", "Insumo", "Produto");
    const stockCode = sapIdentifier(readText(row, "Material", "CD MAT", "Código material"));
    if (!lot) continue;

    const available = quantityFor(row, "stock");
    if (available <= 0) continue;
    const center = readText(row, "Centro", "CEN");
    const warehouse = [
      readText(row, "Nome Est.Esp.", "Nome Est Esp", "Armazém", "Armazem"),
      readText(row, "Local Est.Esp.", "Local Est Esp", "Cidade"),
    ]
      .filter(Boolean)
      .join(" — ") || center || "Local não informado";
    const codeMatches = Boolean(code && stockCode === code);
    const nameMatches = products.has(normalizeMaterial(product));
    // A descrição é uma contingência apenas se o código do SAP não retornar
    // nenhuma linha. Ela permite ler cadastros WebAgil incompletos sem trocar
    // o material de uma conciliação que já possui código SAP válido.
    if (!codeMatches && !nameMatches) continue;
    const lots = codeMatches ? lotsByCode : lotsByName;
    const current = lots.get(lot);
    if (current) {
      current.available += available;
      if (!current.locations.includes(warehouse)) current.locations.push(warehouse);
      continue;
    }
    lots.set(lot, {
      available,
      center,
      expiry: readText(row, "Dt. Validade", "Dt Validade", "Data de validade", "Validade"),
      locations: [warehouse],
      lot,
      product,
    });
  }

  const matchingLots = [
    ...(lotsByCode.size ? lotsByCode : lotsByName).values(),
  ];

  return matchingLots.sort((left, right) => {
    const preferred = Number(sapIdentifier(right.lot) === preferredLot) - Number(sapIdentifier(left.lot) === preferredLot);
    if (preferred) return preferred;
    if (right.available !== left.available) return right.available - left.available;
    return left.lot.localeCompare(right.lot, "pt-BR", { numeric: true });
  });
}

export function indexLogisticsLots(webStock: OperationalRow[], sapStock: OperationalRow[]) {
  const pairs = new Map<string, string[]>();
  for (const row of webStock) {
    const lot = sapIdentifier(readText(row, ...webLotHeaders));
    const product = normalizeMaterial(readText(row, ...webProductHeaders));
    const sapLot = readText(row, "Lote SAP", "Lote indústria");
    if (!lot || !product || !sapLot) continue;
    const key = `${lot}|${product}`;
    pairs.set(key, [...(pairs.get(key) || []), sapLot]);
  }
  const stock = new Map<string, Array<{ lot: string; product: string; code: string; center: string }>>();
  for (const row of sapStock) {
    const lot = readText(row, ...sapLotHeaders);
    if (!lot) continue;
    const key = sapIdentifier(lot);
    const lines = stock.get(key) || [];
    lines.push({
      lot, product: readText(row, "Texto breve material", "Descrição material", "Insumo", "Produto"),
      code: readText(row, "Material", "CD MAT", "Código material"),
      center: readText(row, "Centro", "CEN"),
    });
    stock.set(key, lines);
  }
  return (line: {
    lot: string; product: string; sapLot?: string; sapCode?: string; sapProduct?: string; center?: string;
  }, item: {
    product: string; productCode: string; standardProduct?: string; requestProduct?: string; adjustmentRequired?: boolean;
  }) => {
    const lotKey = sapIdentifier(line.lot);
    const explicitLots = pairs.get(`${lotKey}|${normalizeMaterial(line.product)}`) || [];
    const pairedLots = [...new Set(explicitLots)];
    const explicit = line.sapLot || (pairedLots.length === 1 ? pairedLots[0] : "");
    const code = sapIdentifier(line.sapCode || item.productCode);
    const names = new Set([line.sapProduct, item.product, item.standardProduct, !item.adjustmentRequired ? item.requestProduct : ""]
      .map(normalizeMaterial).filter(Boolean));
    // Centro/AG não participa da chave do lote. Em BATCH, o saldo pode
    // pertencer ao CNPJ FQT1 e permanecer fisicamente no armazém Bravo;
    // a combinação lote + código/material é a referência operacional.
    const stockMatches = (key: string) => (stock.get(key) || []).filter(
      (entry) =>
        (code && sapIdentifier(entry.code) === code) ||
        names.has(normalizeMaterial(entry.product)),
    );
    const exact = stockMatches(explicit ? sapIdentifier(explicit) : lotKey);
    // Alguns lotes formatados pela Bravo terminam com um zero a mais. A
    // grafia alternativa precisa existir no estoque SAP do mesmo material.
    const matches = !explicit && !exact.length && /^\d+-\d+-\d+0$/.test(line.lot)
      ? stockMatches(lotKey.slice(0, -1))
      : exact;
    const only = (values: string[]) => {
      const distinct = [...new Set(values.filter(Boolean))];
      return distinct.length === 1 ? distinct[0] : "";
    };
    return {
      sapLot: explicit || (pairedLots.length > 1 ? "" : only(matches.map((entry) => entry.lot))),
      sapProduct: line.sapProduct || only(matches.map((entry) => entry.product)) || (!item.adjustmentRequired ? item.requestProduct : "") || item.product,
      sapCode: line.sapCode || only(matches.map((entry) => entry.code)) || item.productCode,
      center: line.center || only(matches.map((entry) => entry.center)),
    };
  };
}
