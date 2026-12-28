import type { CurrencyCode, MeasurementUnit, Product, ProductPriceHistory } from './database';

export type PriceTrend = 'up' | 'down' | 'stable' | 'initial';

export interface NormalizedPrice {
  value: number;
  label: string; // e.g. "€/kg", "€/L", "€/un"
  baseUnit: 'kg' | 'L' | 'un' | 'pack' | 'cx' | 'dz';
}

export interface ProductPriceSummary {
  product: Product;
  isProductArchived: boolean;
  observationCount: number;
  comparableObservationCount: number;
  hasIncomparableObservations: boolean;
  incomparableReasons: string[];
  latestObservation: ProductPriceHistory | null;
  previousObservation: ProductPriceHistory | null;
  currentPrice: number;
  previousPrice: number | null;
  absoluteDiff: number | null;
  percentageDiff: number | null;
  trend: PriceTrend;
  lowestPrice: number;
  lowestStore: string;
  highestPrice: number;
  highestStore: string;
  averagePrice: number;
  currency: CurrencyCode;
  normalizedLatest: NormalizedPrice | null;
  comparableKey: string;
}

export interface SupermarketComparisonRow {
  storeName: string;
  currency: CurrencyCode;
  latestPrice: number;
  averagePrice: number;
  lowestPrice: number;
  highestPrice: number;
  normalizedPrice: NormalizedPrice | null;
  observationCount: number;
  lastPurchaseDate: string;
  hasPromo: boolean;
  isCheapest: boolean;
  isMostExpensive: boolean;
}

export interface DateRangeOption {
  id: '30d' | '90d' | '180d' | '365d' | 'all';
  label: string;
  days: number | null;
}

export interface ComparisonGroup {
  key: string;
  label: string;
  productId: string;
  brand: string;
  currency: CurrencyCode;
  unit: MeasurementUnit;
  packageSize: number | null;
  packageUnit: MeasurementUnit | null;
  rows: SupermarketComparisonRow[];
  observations: ProductPriceHistory[];
  excludedZeroCount: number;
}
