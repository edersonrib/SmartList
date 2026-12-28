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
  normalizeBrandName,
  normalizeCurrencyCode,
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
  options?: { currentCurrency?: CurrencyCode; previousCurrency?: CurrencyCode },
): { absoluteDiff: number | null; percentageDiff: number | null; trend: PriceTrend } {
  // Never compute variation across different currencies without an explicit FX rate
  if (
    options?.currentCurrency &&
    options?.previousCurrency &&
    options.currentCurrency !== options.previousCurrency
  ) {
    return { absoluteDiff: null, percentageDiff: null, trend: 'initial' };
  }

  if (
    previousPrice === null ||
    previousPrice === undefined ||
    !Number.isFinite(previousPrice) ||
    !Number.isFinite(currentPrice)
  ) {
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

function getObservationBrand(obs: ProductPriceHistory, fallbackBrand = ''): string {
  return obs.brand_snapshot !== undefined ? obs.brand_snapshot : fallbackBrand;
}

/**
 * Explains in plain Portuguese why two observations in a product's history cannot be directly compared.
 */
export function detectIncomparabilityReasons(
  observations: ProductPriceHistory[],
  fallbackBrand = '',
): string[] {
  const reasons: string[] = [];
  const currencies = new Set(observations.map((o) => normalizeCurrencyCode(o.currency)));
  if (currencies.size > 1) {
    reasons.push(
      `Moedas diferentes (${Array.from(currencies).join(', ')}) não são comparadas diretamente sem taxa de câmbio explícita.`,
    );
  }

  const brands = new Set(observations.map((o) => normalizeBrandName(getObservationBrand(o, fallbackBrand))));
  if (brands.size > 1) {
    reasons.push('Registos de marcas diferentes são mantidos em grupos de comparação separados.');
  }

  const formats = new Set(
    observations.map(
      (o) =>
        `${o.measurement_unit}:${o.package_size && o.package_size > 0 && o.package_unit ? `${o.package_size}${o.package_unit}` : 'single'}`,
    ),
  );
  if (formats.size > 1) {
    reasons.push(
      'Unidades ou tamanhos de embalagem diferentes são separados para evitar comparações enganosas entre lojas.',
    );
  }

  const hasInvalid = observations.some((o) => !Number.isFinite(o.unit_price) || o.unit_price <= 0);
  if (hasInvalid) {
    reasons.push('Preços iguais a zero ou inválidos são excluídos dos rankings de mínimo, máximo e média.');
  }

  return reasons;
}

/**
 * Computes full price summary for a product.
 * Strictly compares observations matching product ID, brand, currency, measurement unit, and package size.
 * Zero/invalid unit prices are excluded from price statistics while raw observation count is preserved.
 */
export function buildProductPriceSummary(
  product: Product,
  rawObservations: ProductPriceHistory[],
  options?: { isProductArchived?: boolean },
): ProductPriceSummary | null {
  if (rawObservations.length === 0) return null;

  const sorted = sortObservationsDescending(rawObservations);
  const validSorted = sorted.filter((o) => Number.isFinite(o.unit_price) && o.unit_price > 0);
  const latest = validSorted[0] ?? sorted[0];
  const latestCurrency = normalizeCurrencyCode(latest.currency);
  const latestBrand = getObservationBrand(latest, product.brand);

  const latestKey = buildComparableKey(
    latest.measurement_unit,
    latest.package_size,
    latest.package_unit,
    latestCurrency,
    latestBrand,
    product.id,
  );

  // Strictly match product, currency, brand, unit, and package dimensions
  const comparable = validSorted.filter(
    (obs) =>
      buildComparableKey(
        obs.measurement_unit,
        obs.package_size,
        obs.package_unit,
        normalizeCurrencyCode(obs.currency),
        getObservationBrand(obs, product.brand),
        product.id,
      ) === latestKey,
  );

  const previous = comparable.length > 1 ? comparable[1] : null;
  const { absoluteDiff, percentageDiff, trend } =
    Number.isFinite(latest.unit_price) && latest.unit_price > 0
      ? calculatePriceVariation(latest.unit_price, previous?.unit_price ?? null, {
          currentCurrency: latestCurrency,
          previousCurrency: previous ? normalizeCurrencyCode(previous.currency) : undefined,
        })
      : { absoluteDiff: null, percentageDiff: null, trend: 'initial' as PriceTrend };

  let lowest = comparable[0] ?? latest;
  let highest = comparable[0] ?? latest;
  let sum = 0;

  for (const obs of comparable) {
    sum += obs.unit_price;
    if (obs.unit_price < lowest.unit_price) lowest = obs;
    if (obs.unit_price > highest.unit_price) highest = obs;
  }

  const symbol = getCurrencySymbol(latestCurrency);
  const incomparableReasons = detectIncomparabilityReasons(rawObservations, product.brand);

  return {
    product,
    isProductArchived: Boolean(options?.isProductArchived || product.deleted_at),
    observationCount: rawObservations.length,
    comparableObservationCount: comparable.length,
    hasIncomparableObservations:
      comparable.length < rawObservations.length || incomparableReasons.length > 0,
    incomparableReasons,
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
    currency: latestCurrency,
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
 * Groups observations by strict comparability key:
 * product ID + currency + brand + measurement unit + package size + package unit.
 * Never compares EUR against USD or different package sizes/brands inside the same ranking.
 */
export function buildSupermarketComparisonGroups(
  observations: ProductPriceHistory[],
  options?: { productBrandById?: Map<string, string> },
): ComparisonGroup[] {
  const groups = new Map<string, ProductPriceHistory[]>();

  for (const obs of observations) {
    const currency = normalizeCurrencyCode(obs.currency);
    const fallbackBrand = options?.productBrandById?.get(obs.product_id) ?? '';
    const brand = getObservationBrand(obs, fallbackBrand);
    const key = buildComparableKey(
      obs.measurement_unit,
      obs.package_size,
      obs.package_unit,
      currency,
      brand,
      obs.product_id,
    );
    const list = groups.get(key) ?? [];
    list.push(obs);
    groups.set(key, list);
  }

  const result: ComparisonGroup[] = [];

  for (const [key, groupObs] of groups.entries()) {
    const sample = groupObs[0];
    const currency = normalizeCurrencyCode(sample.currency);
    const fallbackBrand = options?.productBrandById?.get(sample.product_id) ?? '';
    const brand = getObservationBrand(sample, fallbackBrand);
    const symbol = getCurrencySymbol(currency);

    // Exclude zero/invalid prices from supermarket cheapest/most-expensive ranking
    const validObs = groupObs.filter((o) => Number.isFinite(o.unit_price) && o.unit_price > 0);
    const excludedZeroCount = groupObs.length - validObs.length;

    const byStore = new Map<string, ProductPriceHistory[]>();
    for (const obs of validObs) {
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
        currency,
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

    rows.sort((a, b) => {
      const av = a.normalizedPrice?.value ?? a.latestPrice;
      const bv = b.normalizedPrice?.value ?? b.latestPrice;
      return av - bv;
    });

    // Only assign cheapest/most expensive when comparing at least 2 distinct stores with different prices
    if (rows.length >= 2) {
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
        currency,
        brand,
      ),
      productId: sample.product_id,
      brand,
      currency,
      unit: sample.measurement_unit,
      packageSize: sample.package_size,
      packageUnit: sample.package_unit,
      rows,
      observations: sortObservationsAscending(groupObs),
      excludedZeroCount,
    });
  }

  return result.sort((a, b) => b.observations.length - a.observations.length);
}
