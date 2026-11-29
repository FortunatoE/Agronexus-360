export const noMerchandiseGroup = "Sem grupo";

// "Defensivos", "DEFENSIVOS " e "defensivos" são o mesmo grupo.
export function canonicalGroup(value: unknown) {
  const text = String(value ?? "").trim().replace(/\s+/g, " ").toLocaleUpperCase("pt-BR");
  return !text || text === noMerchandiseGroup.toLocaleUpperCase("pt-BR") ? noMerchandiseGroup : text;
}

export const noSubgroup = "Sem subgrupo";

export function canonicalSubgroup(value: unknown) {
  const text = canonicalGroup(value);
  return text === noMerchandiseGroup || text === noSubgroup.toLocaleUpperCase("pt-BR") ? noSubgroup : text;
}
