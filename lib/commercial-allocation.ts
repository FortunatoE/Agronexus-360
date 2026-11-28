// Saldo "a faturar" de cada fechamento e a sua divisão entre os destinos.
// Alimenta o Acompanhamento e o saldo comercial do provisionamento por DAP.

export type OpenBalanceInput = {
  volume: number;
  // Pedido SAP encontrado para o fechamento, quando houver.
  order?: { balance: number };
  // Soma dos fechamentos vinculados ao mesmo pedido, para ratear o saldo dele.
  linkedVolume: number;
  invoicedVolume?: number;
  // O fechamento informa número ou chave de pedido, mesmo que não tenha sido encontrado.
  hasOrderReference: boolean;
};

export type OpenBalance = { balance: number; source: string };

export function openClosingBalance({ volume, order, linkedVolume, invoicedVolume, hasOrderReference }: OpenBalanceInput): OpenBalance {
  if (order) {
    const remaining = Math.max(0, order.balance);
    return { balance: linkedVolume > 0 ? (remaining * volume) / linkedVolume : 0, source: "Fechamento vinculado ao SAP" };
  }
  if (typeof invoicedVolume === "number" && Number.isFinite(invoicedVolume)) {
    return { balance: Math.max(0, volume - invoicedVolume), source: "Fechamento com faturamento informado" };
  }
  // Sem pedido e sem faturamento informado, nada foi faturado ainda: o volume
  // inteiro está pendente. Com um pedido citado e não encontrado, não se presume.
  return { balance: hasOrderReference ? 0 : Math.max(0, volume), source: "Fechamento sem pedido vinculado" };
}

// Quando o fechamento tem entregas por fazenda, o saldo é rateado na proporção
// do volume de cada fazenda. Sem isso, vale o destino único do fechamento.
export function splitByDestination(balance: number, destination: string, farmDeliveries: { farm: string; volume: number }[]) {
  const farms = new Map<string, number>();
  for (const delivery of farmDeliveries) {
    const farm = delivery.farm.trim();
    const volume = Number(delivery.volume);
    if (farm && volume > 0) farms.set(farm, (farms.get(farm) || 0) + volume);
  }
  const total = [...farms.values()].reduce((sum, volume) => sum + volume, 0);
  if (!total) return [{ center: destination, balance }];
  return [...farms].map(([center, volume]) => ({ center, balance: (balance * volume) / total }));
}
