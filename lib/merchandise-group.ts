export const noMerchandiseGroup = "Sem grupo";

// "Defensivos", "DEFENSIVOS " e "defensivos" são o mesmo grupo.
export function canonicalGroup(value: unknown) {
  const text = String(value ?? "").trim().replace(/\s+/g, " ").toLocaleUpperCase("pt-BR");
  return !text || text === noMerchandiseGroup.toLocaleUpperCase("pt-BR") ? noMerchandiseGroup : text;
}
