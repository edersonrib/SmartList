import type {
  ComparisonGroup,
  CurrencyCode,
  PriceTrend,
  Product,
  ProductPriceHistory,
  ProductPriceSummary,
  SupermarketComparisonRow,
} from '@/types';
import {
  buildComparableKey,
  computeNormalizedPrice,
  formatComparableLabel,
  getCurrencySymbol,
  normalizeStoreName,
} from './normalize';

export function calculateLineTotal(quantity: number, unitPrice: number): number {
  const qty = Number.isFinite(quantity) && quantity >= 0 ? quantity : 0;
  const price = Number.isFinite(unitPrice) && unitPrice >= 0 ? unitPrice : 0;
  return Math.round(qty * price * 100) / 100;
}

export function calculatePriceVariation(
  currentPrice: number,
  previousPrice: number | null | undefined,
): { absoluteDiff: number | null; percentageDiff: number | null; trend: PriceTrend } {
  if (previousPrice === null || previousPrice === undefined || !Number.isFinite(previousPrice)) {
    return { absoluteDiff: null, percentageDiff: null, trend: 'initial' };
  }
  const absoluteDiff = Math.round((currentPrice - previousPrice) * 1000) / 1000;

  if (previousPrice <= 0) {
    if (currentPrice > 0) {
      return { absoluteDiff, percentageDiff: null, trend: 'up' };
    }
    return { absoluteDiff: 0, percentageDiff: 0, trend: 'stable' };
  }

  const percentageDiff = ((currentPrice - previousPrice) / previousPrice) * 100;
  const roundedPct = Math.round(percentageDiff * 100) / 100;

  if (Math.abs(absoluteDiff) < 0.0005) {
    return { absoluteDiff: 0, percentageDiff: 0, trend: 'stable' };
  }
  return {
    absoluteDiff,
    percentageDiff: roundedPct,
    trend: absoluteDiff > 0 ? 'up' : 'down',
  };
}

export function sortObservationsDescending(
  observations: ProductPriceHistory[],
): ProductPriceHistory[] {
  return [...observations].sort((a, b) => {
    const dateCmp = new Date(b.purchase_date).getTime() - new Date(a.purchase_date).getTime();
    if (dateCmp !== 0) return dateCmp;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });
}

export function sortObservationsAscending(
  observations: ProductPriceHistory[],
): ProductPriceHistory[] {
  return [...observations].sort((a, b) => {
    const dateCmp = new Date(a.purchase_date).getTime() - new Date(b.purchase_date).getTime();
    if (dateCmp !== 0) return dateCmp;
    return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
  });
}

/**
 * Computes full price summary for a product.
 * Strictly compares the latest observation against the most recent comparable observation
 * (same unit and package size) when available.
 */
export function buildProductPriceSummary(
  product: Product,
  rawObservations: ProductPriceHistory[],
): ProductPriceSummary | null {
  if (rawObservations.length === 0) return null;

  const sorted = sortObservationsDescending(rawObservations);
  const latest = sorted[0];
  const latestKey = buildComparableKey(
    latest.measurement_unit,
    latest.package_size,
    latest.package_unit,
  );

  // Filter comparable subset so package/unit changes don't distort price variations
  const comparable = sorted.filter(
    (obs) =>
      buildComparableKey(obs.measurement_unit, obs.package_size, obs.package_unit) === latestKey,
  );

  const previous = comparable.length > 1 ? comparable[1] : null;
  const { absoluteDiff, percentageDiff, trend } = calculatePriceVariation(
    latest.unit_price,
    previous?.unit_price ?? null,
  );

  let lowest = comparable[0];
  let highest = comparable[0];
  let sum = 0;

  for (const obs of comparable) {
    sum += obs.unit_price;
    if (obs.unit_price < lowest.unit_price) lowest = obs;
    if (obs.unit_price > highest.unit_price) highest = obs;
  }

  const currency: CurrencyCode = latest.currency || 'EUR';
  const symbol = getCurrencySymbol(currency);

  return {
    product,
    observationCount: rawObservations.length,
    latestObservation: latest,
    previousObservation: previous,
    currentPrice: latest.unit_price,
    previousPrice: previous?.unit_price ?? null,
    absoluteDiff,
    percentageDiff,
    trend,
    lowestPrice: lowest.unit_price,
    lowestStore: normalizeStoreName(lowest.store_name),
    highestPrice: highest.unit_price,
    highestStore: normalizeStoreName(highest.store_name),
    averagePrice: comparable.length > 0 ? sum / comparable.length : latest.unit_price,
    currency,
    normalizedLatest: computeNormalizedPrice(
      latest.unit_price,
      latest.measurement_unit,
      latest.package_size,
      latest.package_unit,
      symbol,
    ),
    comparableKey: latestKey,
  };
}

/**
 * Groups observations by strict comparability key (unit + package size + package unit)
 * and computes per-supermarket comparison rows for each group.
 */
export function buildSupermarketComparisonGroups(
  observations: ProductPriceHistory[],
): ComparisonGroup[] {
  const groups = new Map<string, ProductPriceHistory[]>();

  for (const obs of observations) {
    const key = buildComparableKey(obs.measurement_unit, obs.package_size, obs.package_unit);
    const list = groups.get(key) ?? [];
    list.push(obs);
    groups.set(key, list);
  }

  const result: ComparisonGroup[] = [];

  for (const [key, groupObs] of groups.entries()) {
    const sample = groupObs[0];
    const symbol = getCurrencySymbol(sample.currency || 'EUR');
    const byStore = new Map<string, ProductPriceHistory[]>();

    for (const obs of groupObs) {
      const store = normalizeStoreName(obs.store_name);
      const list = byStore.get(store) ?? [];
      list.push(obs);
      byStore.set(store, list);
    }

    const rows: SupermarketComparisonRow[] = [];
    for (const [storeName, storeObs] of byStore.entries()) {
      const sorted = sortObservationsDescending(storeObs);
      const latest = sorted[0];
      const prices = sorted.map((o) => o.unit_price);
      const avg = prices.reduce((acc, p) => acc + p, 0) / prices.length;
      const min = Math.min(...prices);
      const max = Math.max(...prices);

      rows.push({
        storeName,
        latestPrice: latest.unit_price,
        averagePrice: avg,
        lowestPrice: min,
        highestPrice: max,
        normalizedPrice: computeNormalizedPrice(
          latest.unit_price,
          latest.measurement_unit,
          latest.package_size,
          latest.package_unit,
          symbol,
        ),
        observationCount: storeObs.length,
        lastPurchaseDate: latest.purchase_date,
        hasPromo: latest.is_promotional,
        isCheapest: false,
        isMostExpensive: false,
      });
    }

    // Sort by normalized price if available, otherwise latest unit price
    rows.sort((a, b) => {
      const av = a.normalizedPrice?.value ?? a.latestPrice;
      const bv = b.normalizedPrice?.value ?? b.latestPrice;
      return av - bv;
    });

    if (rows.length > 0) {
      const minVal = rows[0].normalizedPrice?.value ?? rows[0].latestPrice;
      const maxVal =
        rows[rows.length - 1].normalizedPrice?.value ?? rows[rows.length - 1].latestPrice;

      if (Math.abs(maxVal - minVal) > 0.0005) {
        for (const r of rows) {
          const val = r.normalizedPrice?.value ?? r.latestPrice;
          r.isCheapest = Math.abs(val - minVal) <= 0.0005;
          r.isMostExpensive = Math.abs(val - maxVal) <= 0.0005;
        }
      }
    }

    result.push({
      key,
      label: formatComparableLabel(
        sample.measurement_unit,
        sample.package_size,
        sample.package_unit,
      ),
      unit: sample.measurement_unit,
      packageSize: sample.package_size,
      packageUnit: sample.package_unit,
      rows,
      observations: sortObservationsAscending(groupObs),
    });
  }

  return result.sort((a, b) => b.observations.length - a.observations.length);
}
