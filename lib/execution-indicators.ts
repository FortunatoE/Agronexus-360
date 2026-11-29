export type VolumeRow = { group: string; planned: number; applied: number };

export type GroupExecution = VolumeRow & {
  // Percentual executado do grupo; null quando não há volume planejado.
  percent: number | null;
  // Peso do grupo na soma de volume planejado (0 a 100).
  share: number;
};

// Grupos diferentes somam produtos com ordens de grandeza muito distintas
// (corretivos pesam muito mais que defensivos), então o total esconde atrasos.
export function summarizeByGroup(rows: VolumeRow[]): GroupExecution[] {
  const groups = new Map<string, VolumeRow>();
  for (const row of rows) {
    const current = groups.get(row.group) || { group: row.group, planned: 0, applied: 0 };
    current.planned += row.planned;
    current.applied += row.applied;
    groups.set(row.group, current);
  }
  const total = [...groups.values()].reduce((sum, item) => sum + item.planned, 0);
  return [...groups.values()]
    .map((item) => ({
      ...item,
      percent: item.planned > 0 ? (item.applied / item.planned) * 100 : null,
      share: total > 0 ? (item.planned / total) * 100 : 0,
    }))
    .sort((left, right) => right.planned - left.planned || left.group.localeCompare(right.group, "pt-BR"));
}

// Retorna o valor quando todas as linhas têm o mesmo; senão, null.
// Usado para só mostrar dose de um material e impacto de um único grupo.
export function singleValue<T>(rows: T[], read: (row: T) => string): string | null {
  if (!rows.length) return null;
  const first = read(rows[0]);
  return rows.every((row) => read(row) === first) ? first : null;
}

export function formatPercent(value: number | null) {
  return value === null || !Number.isFinite(value)
    ? "n.a."
    : value.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%";
}

// Aplicado em linhas que não têm nada no Planejamento. A Visão geral soma esse
// volume no "executado", mas não tem planejado correspondente para ele.
export function unplannedApplication(rows: { planned: number; applied: number }[]) {
  let planned = 0;
  let applied = 0;
  let unplannedApplied = 0;
  let count = 0;
  for (const row of rows) {
    planned += row.planned;
    applied += row.applied;
    if (!row.planned && row.applied) {
      unplannedApplied += row.applied;
      count += 1;
    }
  }
  return { planned, applied, unplannedApplied, count, plannedOnlyApplied: applied - unplannedApplied };
}
