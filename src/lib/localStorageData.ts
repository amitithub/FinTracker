import { Expense, CategoryBudget, RecurringBill, UserPreferences, CurrencyCode } from '../types/expense';

// Keys for localStorage
const STORAGE_KEYS = {
  EXPENSES: 'fintrack-expenses',
  BUDGETS: 'fintrack-budgets',
  RECURRING_BILLS: 'fintrack-recurring-bills',
  PREFERENCES: 'fintrack-preferences',
} as const;

// Type guards for localStorage data integrity
function isValidExpense(obj: unknown): obj is Expense {
  if (!obj || typeof obj !== 'object') return false;
  const e = obj as Record<string, unknown>;
  return (
    typeof e.ownerId === 'string' &&
    typeof e.title === 'string' &&
    typeof e.amount === 'number' &&
    typeof e.currency === 'string' &&
    typeof e.exchangeRate === 'number' &&
    typeof e.convertedAmount === 'number' &&
    typeof e.category === 'string' &&
    typeof e.date === 'string' &&
    typeof e.monthKey === 'string' &&
    typeof e.notes === 'string' &&
    (e.recurringId === undefined || typeof e.recurringId === 'string') &&
    (e.createdAt === undefined || typeof e.createdAt === 'string') &&
    (e.updatedAt === undefined || typeof e.updatedAt === 'string')
  );
}

function isValidBudget(obj: unknown): obj is CategoryBudget {
  if (!obj || typeof obj !== 'object') return false;
  const b = obj as Record<string, unknown>;
  return (
    typeof b.ownerId === 'string' &&
    typeof b.category === 'string' &&
    typeof b.monthlyLimit === 'number' &&
    typeof b.alertThresholdPercent === 'number' &&
    (b.createdAt === undefined || typeof b.createdAt === 'string') &&
    (b.updatedAt === undefined || typeof b.updatedAt === 'string')
  );
}

function isValidRecurringBill(obj: unknown): obj is RecurringBill {
  if (!obj || typeof obj !== 'object') return false;
  const r = obj as Record<string, unknown>;
  return (
    typeof r.ownerId === 'string' &&
    typeof r.title === 'string' &&
    typeof r.amount === 'number' &&
    typeof r.currency === 'string' &&
    typeof r.category === 'string' &&
    typeof r.cadence === 'string' &&
    typeof r.nextDueDate === 'string' &&
    typeof r.autoRemind === 'boolean' &&
    typeof r.lastPaidDate === 'string' &&
    (r.createdAt === undefined || typeof r.createdAt === 'string') &&
    (r.updatedAt === undefined || typeof r.updatedAt === 'string')
  );
}

function isValidPreferences(obj: unknown): obj is UserPreferences {
  if (!obj || typeof obj !== 'object') return false;
  const p = obj as Record<string, unknown>;
  return (
    typeof p.ownerId === 'string' &&
    typeof p.baseCurrency === 'string' &&
    typeof p.monthlyBudgetLimit === 'number' &&
    typeof p.themePreference === 'string'
  );
}

// Load data from localStorage (returns defaults if not present or invalid)
export function loadExpensesFromLocalStorage(): Expense[] {  try {
    const raw = localStorage.getItem(STORAGE_KEYS.EXPENSES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((e: unknown) => isValidExpense(e)) as Expense[] : [];
  } catch {
    return [];
  }
}

export function loadBudgetsFromLocalStorage(): CategoryBudget[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.BUDGETS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((b: unknown) => isValidBudget(b)) as CategoryBudget[] : [];
  } catch {
    return [];
  }
}

export function loadRecurringBillsFromLocalStorage(): RecurringBill[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.RECURRING_BILLS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((r: unknown) => isValidRecurringBill(r)) as RecurringBill[] : [];
  } catch {
    return [];
  }
}

export function loadPreferencesFromLocalStorage(): UserPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PREFERENCES);
    if (!raw) return { ownerId: 'local', baseCurrency: 'INR', monthlyBudgetLimit: 50000, themePreference: 'system' };
    const parsed = JSON.parse(raw);
    if (isValidPreferences(parsed)) {
      return { ...parsed, updatedAt: undefined } as UserPreferences;
    }
    return { ownerId: 'local', baseCurrency: 'INR', monthlyBudgetLimit: 50000, themePreference: 'system' };
  } catch {
    return { ownerId: 'local', baseCurrency: 'INR', monthlyBudgetLimit: 50000, themePreference: 'system' };
  }
}

// Save data to localStorage (gracefully handles quota errors)
export function saveExpensesToLocalStorage(expenses: Expense[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.EXPENSES, JSON.stringify(expenses));
  } catch {
    // Ignore storage quota errors
  }
}

export function saveBudgetsToLocalStorage(budgets: CategoryBudget[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.BUDGETS, JSON.stringify(budgets));
  } catch {
    // Ignore storage quota errors
  }
}

export function saveRecurringBillsToLocalStorage(bills: RecurringBill[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.RECURRING_BILLS, JSON.stringify(bills));
  } catch {
    // Ignore storage quota errors
  }
}

export function savePreferencesToLocalStorage(prefs: UserPreferences): void {
  try {
    localStorage.setItem(STORAGE_KEYS.PREFERENCES, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

// Append a single expense (used by addExpense)
export function appendExpenseToLocalStorage(expense: Expense): void {
  const expenses = loadExpensesFromLocalStorage();
  expenses.push(expense);
  saveExpensesToLocalStorage(expenses);
}

// Remove an expense by ID (used by removeExpense)
export function removeExpenseFromLocalStorage(expenseId: string): void {
  const expenses = loadExpensesFromLocalStorage().filter((e) => e.id !== expenseId);
  saveExpensesToLocalStorage(expenses);
}

// Update an expense by ID (used by editExpense)
export function updateExpenseInLocalStorage(expenseId: string, updated: Partial<Expense>): void {
  let expenses = loadExpensesFromLocalStorage();
  expenses = expenses.map((e) =>
    e.id === expenseId ? { ...e, ...updated, updatedAt: new Date().toISOString() } : e
  );
  saveExpensesToLocalStorage(expenses);
}

// Append budgets
export function appendBudgetToLocalStorage(budget: CategoryBudget): void {
  const budgets = loadBudgetsFromLocalStorage();
  budgets.push(budget);
  saveBudgetsToLocalStorage(budgets);
}

// Remove budget by ID
export function removeBudgetFromLocalStorage(budgetId: string): void {
  const budgets = loadBudgetsFromLocalStorage().filter((b) => b.id !== budgetId);
  saveBudgetsToLocalStorage(budgets);
}

// Append recurring bill
export function appendRecurringBillToLocalStorage(bill: RecurringBill): void {
  const bills = loadRecurringBillsFromLocalStorage();
  bills.push(bill);
  saveRecurringBillsToLocalStorage(bills);
}

// Remove recurring bill by ID
export function removeRecurringBillFromLocalStorage(billId: string): void {
  const bills = loadRecurringBillsFromLocalStorage().filter((b) => b.id !== billId);
  saveRecurringBillsToLocalStorage(bills);
}

// ---------------------------------------------------------------------------
// Cloud-session cache
// ---------------------------------------------------------------------------
// Signed-in users previously had no local copy of their ledger: every read came
// from Firestore and every write went straight to it. If the backend was
// unreachable — offline, a rules rejection, or a project with no Firestore
// database — the write was rolled back and a refresh rendered an empty ledger,
// which is the "my data disappeared" symptom. These helpers keep an
// owner-scoped mirror so the UI can still hydrate and accept writes.

export interface CloudCacheScope {
  ownerId: string;
  /**
   * Identifies the backend the cache belongs to. If this changes (different
   * project/database) the cache is discarded rather than shown as if it were
   * the new backend's data.
   */
  backendKey: string;
}

export interface CloudCache {
  scope: CloudCacheScope;
  expenses: Expense[];
  budgets: CategoryBudget[];
  recurringBills: RecurringBill[];
  preferences: UserPreferences | null;
  savedAt: string;
}

const CLOUD_CACHE_PREFIX = 'fintrack-cloud-cache';

function cloudCacheKey(ownerId: string): string {
  return `${CLOUD_CACHE_PREFIX}:${ownerId}`;
}

function isValidBackendKey(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isValidCloudCache(obj: unknown): obj is CloudCache {
  if (!obj || typeof obj !== 'object') return false;
  const c = obj as Record<string, unknown>;
  if (!c.scope || typeof c.scope !== 'object') return false;
  const scope = c.scope as Record<string, unknown>;
  return (
    typeof scope.ownerId === 'string' &&
    isValidBackendKey(scope.backendKey) &&
    Array.isArray(c.expenses) &&
    Array.isArray(c.budgets) &&
    Array.isArray(c.recurringBills) &&
    typeof c.savedAt === 'string'
  );
}

export function loadCloudCache(
  ownerId: string,
  backendKey: string,
): CloudCache | null {
  try {
    const raw = localStorage.getItem(cloudCacheKey(ownerId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!isValidCloudCache(parsed)) return null;
    // Refuse a cache written for a different backend or a different account.
    if (parsed.scope.ownerId !== ownerId || parsed.scope.backendKey !== backendKey) {
      return null;
    }
    return {
      ...parsed,
      expenses: parsed.expenses.filter((e: unknown) => isValidExpense(e)),
      budgets: parsed.budgets.filter((b: unknown) => isValidBudget(b)),
      recurringBills: parsed.recurringBills.filter((r: unknown) => isValidRecurringBill(r)),
      preferences: isValidPreferences(parsed.preferences) ? parsed.preferences : null,
    };
  } catch {
    return null;
  }
}

export function saveCloudCache(cache: CloudCache): void {
  try {
    localStorage.setItem(cloudCacheKey(cache.scope.ownerId), JSON.stringify(cache));
  } catch {
    // Ignore storage quota errors — the cache is a convenience, not the source
    // of truth.
  }
}

export function clearCloudCache(ownerId: string): void {
  try {
    localStorage.removeItem(cloudCacheKey(ownerId));
  } catch {
    // Ignore
  }
}
