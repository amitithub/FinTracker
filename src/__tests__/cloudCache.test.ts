import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearCloudCache,
  loadCloudCache,
  saveCloudCache,
  CloudCache,
} from '../lib/localStorageData';
import { CategoryBudget, Expense, RecurringBill, UserPreferences } from '../types/expense';

const expense = (over: Partial<Expense> = {}): Expense => ({
  id: 'exp_1',
  ownerId: 'user-a',
  title: 'Rent',
  amount: 100,
  currency: 'INR',
  exchangeRate: 1,
  convertedAmount: 100,
  category: 'Housing',
  date: '2026-11-01',
  monthKey: '2026-11',
  notes: '',
  ...over,
});

const budget = (over: Partial<CategoryBudget> = {}): CategoryBudget => ({
  id: 'bgt_1',
  ownerId: 'user-a',
  category: 'Housing',
  monthlyLimit: 5000,
  alertThresholdPercent: 80,
  ...over,
});

const bill = (over: Partial<RecurringBill> = {}): RecurringBill => ({
  id: 'rec_1',
  ownerId: 'user-a',
  title: 'Internet',
  amount: 999,
  currency: 'INR',
  category: 'Utilities',
  cadence: 'monthly',
  nextDueDate: '2026-12-01',
  autoRemind: true,
  lastPaidDate: '',
  ...over,
});

const prefs: UserPreferences = {
  ownerId: 'user-a',
  baseCurrency: 'INR',
  monthlyBudgetLimit: 50000,
  themePreference: 'system',
};

const cache = (over: Partial<CloudCache> = {}): CloudCache => ({
  scope: { ownerId: 'user-a', backendKey: 'proj-1/(default)' },
  expenses: [expense()],
  budgets: [budget()],
  recurringBills: [bill()],
  preferences: prefs,
  savedAt: '2026-11-30T00:00:00.000Z',
  ...over,
});

beforeEach(() => {
  localStorage.clear();
});

describe('cloud cache', () => {
  it('round-trips a saved cache for the matching owner and backend', () => {
    saveCloudCache(cache());
    const loaded = loadCloudCache('user-a', 'proj-1/(default)');
    expect(loaded).not.toBeNull();
    expect(loaded!.expenses).toHaveLength(1);
    expect(loaded!.expenses[0].title).toBe('Rent');
    expect(loaded!.budgets).toHaveLength(1);
    expect(loaded!.recurringBills).toHaveLength(1);
    expect(loaded!.preferences?.monthlyBudgetLimit).toBe(50000);
  });

  it('returns null when nothing has been cached', () => {
    expect(loadCloudCache('user-a', 'proj-1/(default)')).toBeNull();
  });

  // The cache is keyed per account: one user's ledger must never hydrate into
  // another user's session.
  it('refuses a cache belonging to a different owner', () => {
    saveCloudCache(cache({ scope: { ownerId: 'user-b', backendKey: 'proj-1/(default)' } }));
    expect(loadCloudCache('user-a', 'proj-1/(default)')).toBeNull();
  });

  it('refuses a cache written against a different backend', () => {
    saveCloudCache(cache());
    // Same owner, but the build now points at another project/database.
    expect(loadCloudCache('user-a', 'other-project/(default)')).toBeNull();
  });

  it('refuses a cache whose scope has an empty backend key', () => {
    saveCloudCache(cache({ scope: { ownerId: 'user-a', backendKey: '' } }));
    expect(loadCloudCache('user-a', '')).toBeNull();
  });

  it('drops records that fail the type guards but keeps the good ones', () => {
    saveCloudCache(
      cache({
        expenses: [expense(), { id: 'broken', ownerId: 'user-a' } as unknown as Expense],
        budgets: [budget(), { nope: true } as unknown as CategoryBudget],
        recurringBills: [bill(), { id: 'x' } as unknown as RecurringBill],
      }),
    );
    const loaded = loadCloudCache('user-a', 'proj-1/(default)');
    expect(loaded!.expenses).toHaveLength(1);
    expect(loaded!.budgets).toHaveLength(1);
    expect(loaded!.recurringBills).toHaveLength(1);
  });

  it('survives corrupt JSON without throwing', () => {
    localStorage.setItem('fintrack-cloud-cache:user-a', '{not json');
    expect(() => loadCloudCache('user-a', 'proj-1/(default)')).not.toThrow();
    expect(loadCloudCache('user-a', 'proj-1/(default)')).toBeNull();
  });

  it('tolerates a cache with no preferences recorded', () => {
    saveCloudCache(cache({ preferences: null }));
    const loaded = loadCloudCache('user-a', 'proj-1/(default)');
    expect(loaded).not.toBeNull();
    expect(loaded!.preferences).toBeNull();
  });

  it('clears only the given owner', () => {
    saveCloudCache(cache());
    saveCloudCache(cache({ scope: { ownerId: 'user-b', backendKey: 'proj-1/(default)' } }));
    clearCloudCache('user-a');
    expect(loadCloudCache('user-a', 'proj-1/(default)')).toBeNull();
    expect(loadCloudCache('user-b', 'proj-1/(default)')).not.toBeNull();
  });
});
