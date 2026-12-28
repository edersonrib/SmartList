import type { CurrencyCode, MeasurementUnit, NormalizedPrice } from '@/types';

/**
 * Strips diacritics, collapses whitespace, and lowercases for deterministic
 * product matching across shopping lists and historical observations.
 */
export function normalizeProductName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalizes brand name deterministically so empty/whitespace brands match each other
 * while distinct brands ("Gallo" vs "Oliveira da Serra") never collide.
 */
export function normalizeBrandName(brand: string | null | undefined): string {
  if (!brand) return '';
  return brand
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeStoreName(store: string): string {
  const cleaned = store.trim().replace(/\s+/g, ' ');
  return cleaned || 'Não especificado';
}

export function normalizeCurrencyCode(currency: string | null | undefined): CurrencyCode {
  if (currency === 'USD' || currency === 'GBP' || currency === 'BRL' || currency === 'EUR') {
    return currency;
  }
  return 'EUR';
}

/**
 * Builds a strict comparability key so price comparisons ONLY group observations
 * sharing the exact same currency, brand identity, measurement unit, and package dimensions.
 */
export function buildComparableKey(
  unit: MeasurementUnit,
  packageSize: number | null,
  packageUnit: MeasurementUnit | null,
  currency: CurrencyCode = 'EUR',
  brand = '',
  productId = '',
): string {
  const normBrand = normalizeBrandName(brand) || 'sem-marca';
  const normCurrency = normalizeCurrencyCode(currency);
  const pkgPart =
    packageSize && packageSize > 0 && packageUnit
      ? `${packageSize}::${packageUnit}`
      : 'single';
  const prodPart = productId ? `${productId}::` : '';
  return `${prodPart}${normCurrency}::${normBrand}::${unit}::${pkgPart}`;
}

export function formatComparableLabel(
  unit: MeasurementUnit,
  packageSize: number | null,
  packageUnit: MeasurementUnit | null,
  currency: CurrencyCode = 'EUR',
  brand = '',
): string {
  const sizePart =
    packageSize && packageSize > 0 && packageUnit ? `${packageSize} ${packageUnit} (${unit})` : unit;
  const brandPart = brand.trim() ? `${brand.trim()} · ` : '';
  return `${brandPart}${sizePart} · ${currency}`;
}

/**
 * Normalizes unit price to {symbol}/kg or {symbol}/L when package weight/volume is provided
 * or the unit itself is mass/volume. Returns null if not safely convertible.
 */
export function computeNormalizedPrice(
  unitPrice: number,
  measurementUnit: MeasurementUnit,
  packageSize: number | null,
  packageUnit: MeasurementUnit | null,
  currencySymbol = '€',
): NormalizedPrice | null {
  if (!Number.isFinite(unitPrice) || unitPrice <= 0) return null;

  // Prefer explicit package size when unit is container-based (un, pack, cx, dz)
  if (packageSize && packageSize > 0 && packageUnit) {
    if (packageUnit === 'kg') {
      return {
        value: unitPrice / packageSize,
        label: `${currencySymbol}/kg`,
        baseUnit: 'kg',
      };
    }
    if (packageUnit === 'g') {
      return {
        value: (unitPrice / packageSize) * 1000,
        label: `${currencySymbol}/kg`,
        baseUnit: 'kg',
      };
    }
    if (packageUnit === 'L') {
      return {
        value: unitPrice / packageSize,
        label: `${currencySymbol}/L`,
        baseUnit: 'L',
      };
    }
    if (packageUnit === 'ml') {
      return {
        value: (unitPrice / packageSize) * 1000,
        label: `${currencySymbol}/L`,
        baseUnit: 'L',
      };
    }
  }

  switch (measurementUnit) {
    case 'kg':
      return { value: unitPrice, label: `${currencySymbol}/kg`, baseUnit: 'kg' };
    case 'g':
      return { value: unitPrice * 1000, label: `${currencySymbol}/kg`, baseUnit: 'kg' };
    case 'L':
      return { value: unitPrice, label: `${currencySymbol}/L`, baseUnit: 'L' };
    case 'ml':
      return { value: unitPrice * 1000, label: `${currencySymbol}/L`, baseUnit: 'L' };
    case 'un':
      return { value: unitPrice, label: `${currencySymbol}/un`, baseUnit: 'un' };
    case 'pack':
      return { value: unitPrice, label: `${currencySymbol}/pack`, baseUnit: 'pack' };
    case 'cx':
      return { value: unitPrice, label: `${currencySymbol}/cx`, baseUnit: 'cx' };
    case 'dz':
      return { value: unitPrice, label: `${currencySymbol}/dz`, baseUnit: 'dz' };
    default:
      return null;
  }
}

export function getCurrencySymbol(code: string): string {
  switch (code) {
    case 'USD':
      return '$';
    case 'GBP':
      return '£';
    case 'BRL':
      return 'R$';
    case 'EUR':
    default:
      return '€';
  }
}
