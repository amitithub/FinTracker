export const CURRENCIES = [
  'USD',
  'EUR',
  'GBP',
  'INR',
  'JPY',
  'CAD',
  'AUD',
  'SGD',
  'CHF',
] as const;

export type CurrencyCode = (typeof CURRENCIES)[number];

export const CURRENCY_META: Record<CurrencyCode, { name: string; symbol: string; decimals: number }> = {
  USD: { name: 'US Dollar', symbol: '$', decimals: 2 },
  EUR: { name: 'Euro', symbol: '€', decimals: 2 },
  GBP: { name: 'British Pound', symbol: '£', decimals: 2 },
  INR: { name: 'Indian Rupee', symbol: '₹', decimals: 2 },
  JPY: { name: 'Japanese Yen', symbol: '¥', decimals: 0 },
  CAD: { name: 'Canadian Dollar', symbol: 'CA$', decimals: 2 },
  AUD: { name: 'Australian Dollar', symbol: 'A$', decimals: 2 },
  SGD: { name: 'Singapore Dollar', symbol: 'S$', decimals: 2 },
  CHF: { name: 'Swiss Franc', symbol: 'CHF', decimals: 2 },
};

export const CATEGORIES = [
  'Housing',
  'Food & Dining',
  'Transport',
  'Utilities',
  'Healthcare',
  'Shopping',
  'Entertainment',
  'Travel',
  'Software & Subscriptions',
  'Other',
] as const;

export type BuiltInCategory = (typeof CATEGORIES)[number];

/**
 * Categories are user-extensible: `BuiltInCategory` keeps autocomplete for the
 * shipped set, while any user-defined name is also a valid stored value.
 */
export type ExpenseCategory = BuiltInCategory | (string & {});

export const CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  Housing: '#2563EB',
  'Food & Dining': '#0D9488',
  Transport: '#D97706',
  Utilities: '#6366F1',
  Healthcare: '#E11D48',
  Shopping: '#8B5CF6',
  Entertainment: '#EC4899',
  Travel: '#0284C7',
  'Software & Subscriptions': '#16A34A',
  // A real hue, not slate gray. The palette validator failed `Other` on the
  // chroma floor ("reads gray"), which makes it indistinguishable from the
  // chart's own axis and grid ink in legend swatches. Every category is a
  // series, so every category needs a series colour.
  Other: '#A16207',
};

export interface CustomCategory {
  name: string;
  color: string;
}

export interface UserPreferences {
  ownerId: string;
  baseCurrency: CurrencyCode;
  monthlyBudgetLimit: number;
  themePreference: ThemePreference;
  /** Categories the user added on top of the built-in set. */
  customCategories?: CustomCategory[];
  /**
   * Display name for a built-in category, keyed by its original name.
   * Built-ins are compile-time constants, so a rename is persisted here and
   * cascaded into stored records rather than mutating `CATEGORIES`.
   */
  categoryRenames?: Record<string, string>;
  updatedAt?: string;
}

/** A partial preference write. Category fields are optional so existing callers
 *  that only touch currency/budget/theme do not have to restate them. */
export interface PreferenceUpdates {
  baseCurrency: CurrencyCode;
  monthlyBudgetLimit: number;
  themePreference: ThemePreference;
  customCategories?: CustomCategory[];
  categoryRenames?: Record<string, string>;
}

export const CADENCES = ['weekly', 'monthly', 'yearly'] as const;
export type BillCadence = (typeof CADENCES)[number];

export type ThemePreference = 'light' | 'dark' | 'system';

// Blueprint-synchronized validation constants
export const MAX_ID_LENGTH = 128;
export const MAX_TITLE_LENGTH = 120;
export const MAX_NOTES_LENGTH = 500;
export const MAX_AMOUNT = 100_000_000;
export const MAX_EXCHANGE_RATE = 1_000_000;
export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const MONTH_KEY_PATTERN = /^\d{4}-\d{2}$/;

export interface Expense {
  id: string;
  ownerId: string;
  title: string;
  amount: number;
  currency: CurrencyCode;
  exchangeRate: number;
  convertedAmount: number;
  category: ExpenseCategory;
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  notes: string;
  recurringId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CategoryBudget {
  id: string;
  ownerId: string;
  category: ExpenseCategory;
  monthlyLimit: number;
  alertThresholdPercent: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface RecurringBill {
  id: string;
  ownerId: string;
  title: string;
  amount: number;
  currency: CurrencyCode;
  category: ExpenseCategory;
  cadence: BillCadence;
  nextDueDate: string; // YYYY-MM-DD
  autoRemind: boolean;
  lastPaidDate: string; // '' or YYYY-MM-DD
  createdAt?: string;
  updatedAt?: string;
}

export type BudgetHealthStatus = 'on_track' | 'approaching' | 'exceeded';

export interface BudgetEvaluation {
  id: string;
  category: ExpenseCategory | 'Overall';
  spent: number;
  limit: number;
  remaining: number;
  percentUsed: number;
  alertThresholdPercent: number;
  status: BudgetHealthStatus;
  statusLabel: string;
}

export interface MonthlyTrendPoint {
  monthKey: string;
  label: string;
  total: number;
  count: number;
}

export interface CategoryBreakdownItem {
  category: ExpenseCategory;
  total: number;
  count: number;
  percentage: number;
  color: string;
}
