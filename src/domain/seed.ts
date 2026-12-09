// Datos iniciales sacados de la plantilla "Default" del Excel (y contadores de huchas de diciembre 2026).
// Se cargan con el botón "Cargar mi configuración del Excel" la primera vez.
// Portado de docs/reference/seed.js.
import type { Category, Recurring, Settings } from './types';

export const SEED_SETTINGS: Pick<Settings, 'base_income' | 'savings_default'> = {
  base_income: 2393,
  savings_default: 500,
};

const CATEGORY_DATA = [
  // ---- Fijos ----
  { key: 'comun', name: 'Común (Caixa)', grp: 'fijo', budget: 0 },
  { key: 'cajarural', name: 'Común Caja Rural', grp: 'fijo', budget: 0, external: true },
  { key: 'comida', name: 'Comida', grp: 'fijo', budget: 0 },
  { key: 'bus', name: 'Transporte público', grp: 'fijo', budget: 0 },
  { key: 'necesarios', name: 'Necesarios', grp: 'fijo', budget: 50, pool: 'Necesarios + Inútiles' },
  { key: 'mensN', name: 'Mensualidades necesarias', grp: 'fijo', budget: 0 },
  { key: 'ajustes', name: 'Ajustes', grp: 'fijo', budget: 0 },
  { key: 'gato', name: 'Gato', grp: 'fijo', budget: 110 },
  // ---- Opcionales ----
  { key: 'jueguitos', name: 'Jueguitos', grp: 'opcional', budget: 100, pool: 'Javi' },
  { key: 'javiotros', name: 'Javi otros', grp: 'opcional', budget: 30, pool: 'Javi' },
  { key: 'inutiles', name: 'Inútiles', grp: 'opcional', budget: 50, pool: 'Necesarios + Inútiles' },
  { key: 'cafes', name: 'Cafés', grp: 'opcional', budget: 30 },
  { key: 'fuera', name: 'Comer fuera / basura', grp: 'opcional', budget: 100 },
  { key: 'mensO', name: 'Mensualidades opcionales', grp: 'opcional', budget: 0 },
] as const satisfies readonly (Pick<Category, 'name' | 'grp' | 'budget'> &
  Partial<Pick<Category, 'pool' | 'external'>> & { key: string })[];

/** Identificador interno de una categoría del seed, solo para enlazar recurrentes al sembrar. */
export type SeedCategoryKey = (typeof CATEGORY_DATA)[number]['key'];

export type SeedCategory = Omit<Category, 'id' | 'active' | 'month_id'> & {
  key: SeedCategoryKey;
};
export type SeedRecurring = Omit<Recurring, 'id' | 'category_id' | 'active'> & {
  cat: SeedCategoryKey;
};

export const SEED_CATEGORIES: readonly SeedCategory[] = CATEGORY_DATA.map((c, i) => ({
  pool: null,
  external: false,
  ...c,
  sort: i + 1,
}));

type RecurringData = Pick<SeedRecurring, 'cat' | 'concept' | 'amount'> &
  Partial<Pick<SeedRecurring, 'installments' | 'start_ym' | 'deferred'>>;

const RECURRING_DATA: readonly RecurringData[] = [
  { cat: 'comun', concept: 'Gasto común Caixa', amount: 365 },
  { cat: 'cajarural', concept: 'Común Caja Rural', amount: 858 },
  { cat: 'bus', concept: 'Renfe', amount: 20 },
  { cat: 'mensN', concept: 'Móvil Yoigo', amount: 16 },
  { cat: 'mensN', concept: 'Asisa', amount: 9.61 },
  { cat: 'gato', concept: 'Churus', amount: 33.74 },
  { cat: 'gato', concept: 'Pipeta mensual', amount: 19.5 },
  { cat: 'gato', concept: 'Hucha vacuna Quasi', amount: 4.5, installments: 12, start_ym: 202601 },
  { cat: 'gato', concept: 'Hucha vacuna Termi', amount: 4.5, installments: 12, start_ym: 202610 },
  { cat: 'gato', concept: 'Hucha pipeta trimestral', amount: 6, installments: 3, start_ym: 202611 },
  { cat: 'gato', concept: 'Hucha pienso', amount: 36, installments: 2, start_ym: 202612 },
  { cat: 'mensO', concept: 'Netflix', amount: 8.99 },
  { cat: 'mensO', concept: 'HBO', amount: 6.99 },
  { cat: 'mensO', concept: 'Gimnasio', amount: 59.16 },
  // Pagos aplazados (hoja Mensualidades): ya pagados de golpe y devueltos en 12 cuotas.
  {
    cat: 'mensO',
    concept: 'Amazon',
    amount: 4.16,
    installments: 12,
    start_ym: 202601,
    deferred: true,
  },
  {
    cat: 'mensO',
    concept: 'Furbo',
    amount: 3.2,
    installments: 12,
    start_ym: 202609,
    deferred: true,
  },
  {
    cat: 'mensO',
    concept: 'Crunchyroll',
    amount: 5,
    installments: 12,
    start_ym: 202606,
    deferred: true,
  },
  { cat: 'mensO', concept: 'Ahorro por si acaso', amount: 50 },
];

export const SEED_RECURRING: readonly SeedRecurring[] = RECURRING_DATA.map((r, i) => ({
  installments: null,
  start_ym: null,
  initial_status: 'previsto' as const,
  jar_group: null,
  deferred: false,
  initial_balance: 0,
  ...r,
  sort: i + 1,
}));
