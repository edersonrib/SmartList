import type { MeasurementUnit, NormalizedPrice } from '@/types';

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

export function normalizeStoreName(store: string): string {
  const cleaned = store.trim().replace(/\s+/g, ' ');
  return cleaned || 'Não especificado';
}

/**
 * Builds a strict comparability key so price comparisons only group equivalent
 * products with matching measurement unit and package size.
 */
export function buildComparableKey(
  unit: MeasurementUnit,
  packageSize: number | null,
  packageUnit: MeasurementUnit | null,
): string {
  if (packageSize && packageSize > 0 && packageUnit) {
    return `${unit}::${packageSize}::${packageUnit}`;
  }
  return `${unit}::single`;
}

export function formatComparableLabel(
  unit: MeasurementUnit,
  packageSize: number | null,
  packageUnit: MeasurementUnit | null,
): string {
  if (packageSize && packageSize > 0 && packageUnit) {
    return `${packageSize} ${packageUnit} (${unit})`;
  }
  return unit;
}

/**
 * Normalizes unit price to €/kg or €/L when package weight/volume is provided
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

  // Prefer explicit package size when unit is container-based (un, pack, cx)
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
