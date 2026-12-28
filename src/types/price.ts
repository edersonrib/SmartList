import type { CurrencyCode, MeasurementUnit, Product, ProductPriceHistory } from './database';

export type PriceTrend = 'up' | 'down' | 'stable' | 'initial';

export interface NormalizedPrice {
  value: number;
  label: string; // e.g. "€/kg", "€/L", "€/un"
  baseUnit: 'kg' | 'L' | 'un' | 'pack' | 'cx' | 'dz';
}

export interface ProductPriceSummary {
  product: Product;
  observationCount: number;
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
  unit: MeasurementUnit;
  packageSize: number | null;
  packageUnit: MeasurementUnit | null;
  rows: SupermarketComparisonRow[];
  observations: ProductPriceHistory[];
}
