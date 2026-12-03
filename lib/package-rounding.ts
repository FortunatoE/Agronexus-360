// Arredondamento de volume para embalagens fechadas (fechamentos comerciais).
// Ex.: embalagem de 800 kg e volume de 14.000 kg = 17,5 embalagens; as opções
// fechadas são 13.600 kg (17) e 14.400 kg (18).

export type PackageRounding = {
  /** Número de embalagens do volume informado (pode ter fração). */
  packages: number;
  /** O volume já fecha um número inteiro de embalagens. */
  whole: boolean;
  /** Maior volume fechado abaixo do informado (0 quando menor que uma embalagem). */
  lower: number;
  lowerPackages: number;
  /** Menor volume fechado acima do informado. */
  upper: number;
  upperPackages: number;
};

const tolerance = 1e-7;
const clean = (value: number) => Number(value.toFixed(8));

export function packageRounding(volume: number | null | undefined, size: number | null | undefined): PackageRounding | null {
  if (volume === null || volume === undefined || size === null || size === undefined) return null;
  if (!Number.isFinite(volume) || !Number.isFinite(size) || volume <= 0 || size <= 0) return null;
  const packages = volume / size;
  const nearest = Math.round(packages);
  if (Math.abs(packages - nearest) < tolerance) {
    return { packages: nearest, whole: true, lower: clean(nearest * size), lowerPackages: nearest, upper: clean(nearest * size), upperPackages: nearest };
  }
  const lowerPackages = Math.floor(packages);
  const upperPackages = Math.ceil(packages);
  return {
    packages,
    whole: false,
    lower: clean(lowerPackages * size),
    lowerPackages,
    upper: clean(upperPackages * size),
    upperPackages,
  };
}

/**
 * Reparte um volume entre destinos em embalagens fechadas, proporcional aos
 * pesos (maiores restos ganham a embalagem que sobra). Distribui no máximo as
 * embalagens que cabem no volume e não passa da necessidade total arredondada
 * para cima. Retorna o volume e as embalagens de cada destino, na ordem dos pesos.
 */
export function packageAllocation(volume: number, size: number, weights: number[], need: number = Number.POSITIVE_INFINITY): { volumes: number[]; packages: number[]; allocated: number } {
  const empty = { volumes: weights.map(() => 0), packages: weights.map(() => 0), allocated: 0 };
  const totalWeight = weights.reduce((sum, value) => sum + (value > 0 ? value : 0), 0);
  if (!(volume > 0) || !(size > 0) || !(totalWeight > 0)) return empty;
  const fit = Math.floor(volume / size + tolerance);
  const needed = Number.isFinite(need) ? Math.ceil(need / size - tolerance) : fit;
  const total = Math.max(0, Math.min(fit, needed));
  const exact = weights.map((value) => (value > 0 ? (total * value) / totalWeight : 0));
  const packages = exact.map((value) => Math.floor(value + tolerance));
  let left = total - packages.reduce((sum, value) => sum + value, 0);
  const order = exact.map((value, index) => ({ index, rest: value - packages[index] })).filter((item) => weights[item.index] > 0).sort((a, b) => b.rest - a.rest || a.index - b.index);
  for (const item of order) {
    if (left <= 0) break;
    packages[item.index] += 1;
    left -= 1;
  }
  return { volumes: packages.map((count) => clean(count * size)), packages, allocated: clean(total * size) };
}
