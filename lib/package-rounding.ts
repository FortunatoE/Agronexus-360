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
