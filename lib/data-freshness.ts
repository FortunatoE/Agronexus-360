export type FreshnessTone = "slate" | "emerald" | "amber" | "rose";

export function elapsedLabel(value?: string, now = Date.now()) {
  if (!value) return "Aguardando importação";
  const hours = Math.max(0, Math.floor((now - new Date(value).getTime()) / 3_600_000));
  const days = Math.floor(hours / 24);
  return days
    ? `há ${days} dia${days === 1 ? "" : "s"} e ${hours % 24} hora${hours % 24 === 1 ? "" : "s"}`
    : `há ${hours} hora${hours === 1 ? "" : "s"}`;
}

export function freshnessStatus(value?: string, now = Date.now()): { label: string; tone: FreshnessTone } {
  const time = value ? new Date(value).getTime() : Number.NaN;
  if (!Number.isFinite(time)) return { label: "Aguardando dados", tone: "slate" };
  const hours = Math.max(0, (now - time) / 3_600_000);
  if (hours <= 12) return { label: "OK", tone: "emerald" };
  if (hours <= 48) return { label: "Em atenção", tone: "amber" };
  return { label: "Necessita atualizar", tone: "rose" };
}

// Texto do selo exibido em todas as telas. Ter dados não significa que estão atuais.
export function baseStatus(hasData: boolean, oldestModifiedAt?: string, now = Date.now()) {
  if (!hasData) return { tone: "amber" as FreshnessTone, title: "Aguardando fontes", stale: false };
  const { tone } = freshnessStatus(oldestModifiedAt, now);
  if (tone === "emerald") return { tone, title: "Base atualizada", stale: false };
  if (tone === "amber") return { tone, title: `Base em atenção · ${elapsedLabel(oldestModifiedAt, now)}`, stale: true };
  if (tone === "rose") return { tone, title: `Base desatualizada · ${elapsedLabel(oldestModifiedAt, now)}`, stale: true };
  return { tone, title: "Idade da base não informada", stale: false };
}
