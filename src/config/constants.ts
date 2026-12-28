import type { CurrencyCode, DateRangeOption, MeasurementUnit } from '@/types';

export const DEFAULT_CURRENCY: CurrencyCode = 'EUR';
export const DEFAULT_LANGUAGE = 'pt-PT' as const;

export const PORTUGUESE_SUPERMARKETS = [
  'Continente',
  'Pingo Doce',
  'Lidl',
  'Auchan',
  'Mercadona',
  'Intermarché',
  'Outro',
] as const;

export const MEASUREMENT_UNITS: { value: MeasurementUnit; label: string; shortLabel: string }[] = [
  { value: 'un', label: 'Unidade (un)', shortLabel: 'un' },
  { value: 'kg', label: 'Quilograma (kg)', shortLabel: 'kg' },
  { value: 'g', label: 'Grama (g)', shortLabel: 'g' },
  { value: 'L', label: 'Litro (L)', shortLabel: 'L' },
  { value: 'ml', label: 'Mililitro (ml)', shortLabel: 'ml' },
  { value: 'pack', label: 'Pack', shortLabel: 'pack' },
  { value: 'cx', label: 'Caixa (cx)', shortLabel: 'cx' },
  { value: 'dz', label: 'Dúzia (dz)', shortLabel: 'dz' },
];

export const CURRENCIES: { code: CurrencyCode; symbol: string; label: string }[] = [
  { code: 'EUR', symbol: '€', label: 'Euro (€)' },
  { code: 'GBP', symbol: '£', label: 'Libra Esterlina (£)' },
  { code: 'USD', symbol: '$', label: 'Dólar Americano ($)' },
  { code: 'BRL', symbol: 'R$', label: 'Real Brasileiro (R$)' },
];

export const SYSTEM_CATEGORIES: { id: string; name: string; icon: string }[] = [
  { id: '00000000-0000-4000-8000-000000000001', name: 'Frutas e Legumes', icon: 'Apple' },
  { id: '00000000-0000-4000-8000-000000000002', name: 'Talho e Peixaria', icon: 'Beef' },
  { id: '00000000-0000-4000-8000-000000000003', name: 'Lacticínios e Ovos', icon: 'Milk' },
  { id: '00000000-0000-4000-8000-000000000004', name: 'Padaria e Pastelaria', icon: 'Croissant' },
  { id: '00000000-0000-4000-8000-000000000005', name: 'Mercearia', icon: 'Package' },
  { id: '00000000-0000-4000-8000-000000000006', name: 'Bebidas', icon: 'Coffee' },
  { id: '00000000-0000-4000-8000-000000000007', name: 'Congelados', icon: 'Snowflake' },
  { id: '00000000-0000-4000-8000-000000000008', name: 'Higiene e Limpeza', icon: 'SprayCan' },
  { id: '00000000-0000-4000-8000-000000000009', name: 'Outros', icon: 'ShoppingBag' },
];

export const DATE_RANGE_OPTIONS: DateRangeOption[] = [
  { id: '30d', label: '30 dias', days: 30 },
  { id: '90d', label: '3 meses', days: 90 },
  { id: '180d', label: '6 meses', days: 180 },
  { id: '365d', label: '1 ano', days: 365 },
  { id: 'all', label: 'Tudo', days: null },
];

export const GUEST_USER_ID = null;
export const DEFAULT_PREFERENCES_ID = '00000000-0000-4000-9000-000000000001';
export const SYNC_MAX_ATTEMPTS = 5;
export const SYNC_RETRY_BASE_MS = 2000;
