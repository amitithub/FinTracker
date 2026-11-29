import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { advanceRecurringDate, getTodayDateStr } from '../lib/analytics';
import { backendKey, testFirestoreConnection } from '../lib/firebase';
import { buildRatesForBase, convertCurrency, fetchLiveRates } from '../lib/currency';
import { buildSampleDataset } from '../lib/demoData';
import { downloadJson, generateBackupJson, parseAndValidateBackup } from '../lib/export';
import {
  appendBudgetToLocalStorage,
  appendExpenseToLocalStorage,
  appendRecurringBillToLocalStorage,
  loadBudgetsFromLocalStorage,
  loadCloudCache,
  loadExpensesFromLocalStorage,
  loadPreferencesFromLocalStorage,
  loadRecurringBillsFromLocalStorage,
  removeBudgetFromLocalStorage,
  removeExpenseFromLocalStorage,
  removeRecurringBillFromLocalStorage,
  saveBudgetsToLocalStorage,
  saveCloudCache,
  saveExpensesToLocalStorage,
  savePreferencesToLocalStorage,
  saveRecurringBillsToLocalStorage,
  updateExpenseInLocalStorage,
} from '../lib/localStorageData';
import {
  SanitizedBudgetInput,
  SanitizedExpenseInput,
  SanitizedRecurringInput,
} from '../lib/validation';
import {
  batchCreateExpenses as fsBatchCreateExpenses,
  createExpense as fsCreateExpense,
  createRecurringBill as fsCreateRecurring,
  deleteBudget as fsDeleteBudget,
  deleteExpense as fsDeleteExpense,
  deleteRecurringBill as fsDeleteRecurring,
  markRecurringBillPaid as fsMarkRecurringPaid,
  renameCategoryInCloud as fsRenameCategoryInCloud,
  restoreBackupToCloud,
  savePreferences as fsSavePreferences,
  seedSampleHistoryToCloud,
  subscribeBudgets,
  subscribeExpenses,
  subscribePreferences,
  subscribeRecurringBills,
  updateExpense as fsUpdateExpense,
  updateRecurringBill as fsUpdateRecurring,
  upsertBudget as fsUpsertBudget,
} from '../services/firestoreService';
import {
  applyCategoryRename,
  checkCategoryName,
  nextCategoryColor,
  resolveCategoryList,
  resolveCategoryNames,
  ResolvedCategory,
} from '../lib/categories';
import {
  CategoryBudget,
  BuiltInCategory,
  CurrencyCode,
  CustomCategory,
  Expense,
  PreferenceUpdates,
  RecurringBill,
  ThemePreference,
  UserPreferences,
} from '../types/expense';
import { useAuth } from './AuthContext';
import { useTheme } from './ThemeContext';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface LedgerContextValue {
  expenses: Expense[];
  budgets: CategoryBudget[];
  recurringBills: RecurringBill[];
  preferences: UserPreferences;
  rates: Record<CurrencyCode, number>;
  rateSource: 'live' | 'fallback';
  syncing: boolean;
  syncError: string | null;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  pushToast: (type: ToastMessage['type'], message: string) => void;
  addExpense: (input: SanitizedExpenseInput) => Promise<void>;
  importExpenses: (items: SanitizedExpenseInput[]) => Promise<number>;
  editExpense: (id: string, input: SanitizedExpenseInput) => Promise<void>;
  removeExpense: (id: string) => Promise<void>;
  saveBudget: (existingId: string | null, input: SanitizedBudgetInput) => Promise<void>;
  removeBudget: (id: string) => Promise<void>;
  addRecurringBill: (input: SanitizedRecurringInput) => Promise<void>;
  editRecurringBill: (id: string, input: SanitizedRecurringInput) => Promise<void>;
  payRecurringBill: (bill: RecurringBill) => Promise<void>;
  removeRecurringBill: (id: string) => Promise<void>;
  updatePreferences: (updates: PreferenceUpdates) => Promise<void>;
  addCategory: (name: string) => Promise<void>;
  renameCategory: (
    original: BuiltInCategory | null,
    currentName: string,
    newName: string,
  ) => Promise<void>;
  removeCategory: (name: string) => Promise<void>;
  /** Built-ins (renamed in place) followed by the user's custom categories. */
  categoryOptions: ResolvedCategory[];
  categoryNames: string[];
  toggleAppTheme: () => Promise<void>;
  loadSampleHistory: () => Promise<void>;
  downloadBackup: () => void;
  restoreBackup: (rawJson: string) => Promise<{
    expensesCount: number;
    budgetsCount: number;
    recurringCount: number;
  }>;
}

const LedgerContext = createContext<LedgerContextValue | null>(null);

const DEFAULT_PREFS: UserPreferences = {
  ownerId: 'local',
  baseCurrency: 'INR',
  monthlyBudgetLimit: 50000,
  themePreference: 'system',
};

export function LedgerProvider({ children }: { children: React.ReactNode }) {
  const { user, isDemoMode, loading } = useAuth();
  const {
    preference: activeThemePref,
    resolvedTheme,
    setPreference: setThemePreference,
    toggleTheme: toggleLocalTheme,
  } = useTheme();
  const lastRemoteThemeRef = useRef<ThemePreference | null>(null);

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [budgets, setBudgets] = useState<CategoryBudget[]>([]);
  const [recurringBills, setRecurringBills] = useState<RecurringBill[]>([]);
  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_PREFS);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [rates, setRates] = useState<Record<CurrencyCode, number>>(() => buildRatesForBase('INR'));
  const [rateSource, setRateSource] = useState<'live' | 'fallback'>('fallback');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((type: ToastMessage['type'], message: string) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Load FX rates whenever baseCurrency changes
  useEffect(() => {
    let active = true;
    fetchLiveRates(preferences.baseCurrency).then((res) => {
      if (!active) return;
      setRates(res.rates);
      setRateSource(res.source);
    });
    return () => {
      active = false;
    };
  }, [preferences.baseCurrency]);

  // Synchronize either Demo state or Firestore real-time state
  useEffect(() => {
    if (isDemoMode) {
      const expenses = loadExpensesFromLocalStorage();
      const budgets = loadBudgetsFromLocalStorage();
      const recurringBills = loadRecurringBillsFromLocalStorage();
      const preferences = loadPreferencesFromLocalStorage();

      setExpenses(expenses);
      setBudgets(budgets);
      setRecurringBills(recurringBills);
      setPreferences(preferences);
      setSyncing(false);
      setSyncError(null);
      return;
    }

    // While Firebase is still restoring the session on page load, do not clear
    // the in-memory ledger. On refresh `user` is briefly null, and wiping here
    // is what made cloud data disappear after a reload.
    if (loading) {
      return;
    }

    if (!user || !user.emailVerified) {
      setExpenses([]);
      setBudgets([]);
      setRecurringBills([]);
      setPreferences(DEFAULT_PREFS);
      setSyncing(false);
      setSyncError(null);
      return;
    }

    setSyncing(true);
    setSyncError(null);
    lastRemoteThemeRef.current = null;

    // Probe the backend now that a real cloud session exists, rather than at
    // module load where it fired on the auth screen and in demo mode too.
    void testFirestoreConnection();

    // Hydrate from the last-known-good cache before the first snapshot arrives.
    // Without this, an unreachable backend leaves the ledger blank on refresh
    // even though we hold a perfectly good local copy. Snapshots overwrite this
    // the moment they land, so the cache never masks fresh server state.
    const cached = loadCloudCache(user.uid, backendKey);
    if (cached) {
      setExpenses(cached.expenses);
      setBudgets(cached.budgets);
      setRecurringBills(cached.recurringBills);
      if (cached.preferences) setPreferences(cached.preferences);
    }

    const loadedStreams = new Set<string>();
    const markLoaded = (stream: string) => {
      loadedStreams.add(stream);
      if (loadedStreams.size >= 4) {
        setSyncing(false);
      }
    };

    const handleErr = (err: Error) => {
      setSyncError(err.message);
      setSyncing(false);
    };

    // Watchdog: `syncing` was only cleared when all four listeners reported in,
    // or when one reported an error. A channel that is stuck retrying (which is
    // exactly what happens when the target database does not exist) neither
    // succeeds nor errors, so the flag stayed true and every view gated on it
    // showed skeletons indefinitely. Release the flag regardless, so the UI
    // renders whatever state it has; real data still arrives via the snapshots.
    const syncWatchdog = setTimeout(() => setSyncing(false), 8000);

    const unsubPrefs = subscribePreferences(
      user.uid,
      (prefs) => {
        if (prefs) {
          setPreferences(prefs);
          if (lastRemoteThemeRef.current !== prefs.themePreference) {
            lastRemoteThemeRef.current = prefs.themePreference;
            setThemePreference(prefs.themePreference);
          }
        } else {
          setPreferences({ ...DEFAULT_PREFS, ownerId: user.uid, themePreference: activeThemePref });
        }
        markLoaded('prefs');
      },
      handleErr,
    );

    const unsubExpenses = subscribeExpenses(
      user.uid,
      (items) => {
        setExpenses(items);
        markLoaded('expenses');
      },
      handleErr,
    );

    const unsubBudgets = subscribeBudgets(
      user.uid,
      (items) => {
        setBudgets(items);
        markLoaded('budgets');
      },
      handleErr,
    );

    const unsubRecurring = subscribeRecurringBills(
      user.uid,
      (items) => {
        setRecurringBills(items);
        markLoaded('recurring');
      },
      handleErr,
    );

    return () => {
      clearTimeout(syncWatchdog);
      unsubPrefs();
      unsubExpenses();
      unsubBudgets();
      unsubRecurring();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, user, user?.uid, user?.emailVerified, isDemoMode, setThemePreference]);

  // Mirror the cloud ledger into local storage so a refresh can hydrate even
  // when the backend is unreachable.
  //
  // Guarded on `!syncing`: while a subscription is still loading, in-memory
  // state may belong to the previous account (a sign-out leaves `user` null
  // before the state is cleared), and writing then would file one user's data
  // under another's key. Records are also filtered by ownerId as a second guard.
  //
  // Debounced: this serializes the whole ledger, and it depends on `expenses`,
  // so an un-debounced effect would stringify every record again on every edit
  // — a real cost once a ledger holds thousands of rows, and it runs on each
  // sync tick as snapshots land.
  useEffect(() => {
    if (isDemoMode || !user || syncing) return;
    const ownerId = user.uid;
    const timer = setTimeout(() => {
      saveCloudCache({
        scope: { ownerId, backendKey },
        expenses: expenses.filter((e) => e.ownerId === ownerId),
        budgets: budgets.filter((b) => b.ownerId === ownerId),
        recurringBills: recurringBills.filter((r) => r.ownerId === ownerId),
        preferences,
        savedAt: new Date().toISOString(),
      });
    }, 800);
    return () => clearTimeout(timer);
  }, [isDemoMode, user, syncing, expenses, budgets, recurringBills, preferences]);

  const addExpense = useCallback(
    async (input: SanitizedExpenseInput) => {
      const next: Expense = {
        id: `exp_${Date.now()}`,
        ownerId: user ? user.uid : 'demo-user',
        ...input,
      };
      if (isDemoMode) {
        setExpenses((prev) => [next, ...prev]);
        appendExpenseToLocalStorage(next);
        pushToast('success', `Logged "${input.title}" in preview mode.`);
        return;
      }
      if (!user) return;
      setExpenses((prev) => [next, ...prev]);
      try {
        await fsCreateExpense(user.uid, input);
        pushToast('success', `Saved "${input.title}" to cloud ledger.`);
      } catch (err) {
        setExpenses((prev) => prev.filter((e) => e.id !== next.id));
        pushToast(
          'error',
          err instanceof Error ? err.message : 'Failed to save expense. Please try again.',
        );
      }
    },
    [isDemoMode, user, pushToast],
  );

  const importExpenses = useCallback(
    async (items: SanitizedExpenseInput[]) => {
      if (items.length === 0) return 0;
      if (isDemoMode) {
        const suffix = Date.now().toString(36);
        const created: Expense[] = items.map((input, idx) => ({
          id: `demo_imp_${suffix}_${idx}`,
          ownerId: 'demo-user',
          ...input,
        }));
        setExpenses((prev) => [...created, ...prev]);
        saveExpensesToLocalStorage([...created, ...loadExpensesFromLocalStorage()]);
        pushToast('success', `Imported ${items.length} expenses in preview mode.`);
        return items.length;
      }
      if (!user) {
        throw new Error('Sign in or enter preview mode to import expenses.');
      }
      const imported: Expense[] = items.map((input, idx) => ({
        id: `exp_imp_${Date.now()}_${idx}`,
        ownerId: user.uid,
        ...input,
      }));
      setExpenses((prev) => [...imported, ...prev]);
      try {
        await fsBatchCreateExpenses(user.uid, items);
        pushToast('success', `Imported ${items.length} expenses to cloud ledger.`);
      } catch (err) {
        setExpenses((prev) =>
          prev.filter((e) => !imported.some((i) => i.id === e.id)),
        );
        pushToast(
          'error',
          err instanceof Error ? err.message : 'Failed to import expenses. Please try again.',
        );
      }
      return items.length;
    },
    [isDemoMode, user, pushToast],
  );

  const editExpense = useCallback(
    async (id: string, input: SanitizedExpenseInput) => {
      if (isDemoMode) {
        setExpenses((prev) => prev.map((e) => (e.id === id ? { ...e, ...input } : e)));
        updateExpenseInLocalStorage(id, input);
        pushToast('success', `Updated "${input.title}".`);
        return;
      }
      if (!user) return;
      const before = expenses.find((e) => e.id === id);
      setExpenses((prev) => prev.map((e) => (e.id === id ? { ...e, ...input } : e)));
      try {
        await fsUpdateExpense(user.uid, id, input);
        pushToast('success', `Updated "${input.title}".`);
      } catch (err) {
        // Roll back to the pre-edit record. This previously re-applied `input`,
        // i.e. it re-applied the change that had just failed, leaving the UI
        // showing values the backend had rejected.
        if (before) {
          setExpenses((prev) => prev.map((e) => (e.id === id ? before : e)));
        }
        pushToast(
          'error',
          err instanceof Error ? err.message : 'Failed to update expense. Please try again.',
        );
      }
    },
    [isDemoMode, user, pushToast, expenses],
  );

  const removeExpense = useCallback(
    async (id: string) => {
      if (isDemoMode) {
        setExpenses((prev) => prev.filter((e) => e.id !== id));
        removeExpenseFromLocalStorage(id);
        pushToast('info', 'Expense removed.');
        return;
      }
      if (!user) return;
      const removed = expenses.find((e) => e.id === id);
      setExpenses((prev) => prev.filter((e) => e.id !== id));
      try {
        await fsDeleteExpense(user.uid, id);
        pushToast('info', 'Expense deleted from cloud ledger.');
      } catch (err) {
        if (removed) setExpenses((prev) => [removed, ...prev]);
        pushToast(
          'error',
          err instanceof Error ? err.message : 'Failed to delete expense. Please try again.',
        );
      }
    },
    [isDemoMode, user, pushToast, expenses],
  );

  const saveBudget = useCallback(
    async (existingId: string | null, input: SanitizedBudgetInput) => {
      if (isDemoMode) {
        if (existingId) {
          setBudgets((prev) =>
            prev.map((b) =>
              b.id === existingId
                ? { ...b, monthlyLimit: input.monthlyLimit, alertThresholdPercent: input.alertThresholdPercent }
                : b,
            ),
          );
        } else {
          setBudgets((prev) => [
            ...prev,
            {
              id: `demo_bgt_${Date.now()}`,
              ownerId: 'demo-user',
              ...input,
            },
          ]);
        }
        saveBudgetsToLocalStorage([...loadBudgetsFromLocalStorage()]);
        pushToast('success', `Saved budget for ${input.category}.`);
        return;
      }
      if (!user) return;
      const prevBudgets = [...budgets];
      const nextBudgets = existingId
        ? prevBudgets.map((b) =>
            b.id === existingId
              ? { ...b, monthlyLimit: input.monthlyLimit, alertThresholdPercent: input.alertThresholdPercent }
              : b,
          )
        : [
            ...prevBudgets,
            {
              id: `bgt_${Date.now()}`,
              ownerId: user.uid,
              ...input,
            },
          ];
      setBudgets(nextBudgets);
      try {
        await fsUpsertBudget(user.uid, existingId, input);
        pushToast('success', `Saved budget for ${input.category}.`);
      } catch (err) {
        setBudgets(prevBudgets);
        pushToast(
          'error',
          err instanceof Error ? err.message : 'Failed to save budget. Please try again.',
        );
      }
    },
    [isDemoMode, user, pushToast, budgets],
  );

  const removeBudget = useCallback(
    async (id: string) => {
      if (isDemoMode) {
        setBudgets((prev) => prev.filter((b) => b.id !== id));
        removeBudgetFromLocalStorage(id);
        pushToast('info', 'Category budget removed.');
        return;
      }
      if (!user) return;
      const removed = budgets.find((b) => b.id === id);
      setBudgets((prev) => prev.filter((b) => b.id !== id));
      try {
        await fsDeleteBudget(user.uid, id);
        pushToast('info', 'Category budget removed.');
      } catch (err) {
        if (removed) setBudgets((prev) => [...prev, removed]);
        pushToast(
          'error',
          err instanceof Error ? err.message : 'Failed to delete budget. Please try again.',
        );
      }
    },
    [isDemoMode, user, pushToast, budgets],
  );

  const addRecurringBill = useCallback(
    async (input: SanitizedRecurringInput) => {
      if (isDemoMode) {
        setRecurringBills((prev) => [
          ...prev,
          {
            id: `demo_rec_${Date.now()}`,
            ownerId: 'demo-user',
            ...input,
          },
        ]);
        saveRecurringBillsToLocalStorage([...loadRecurringBillsFromLocalStorage()]);
        pushToast('success', `Scheduled "${input.title}".`);
        return;
      }
      if (!user) return;
      const next: RecurringBill = {
        id: `rec_${Date.now()}`,
        ownerId: user.uid,
        ...input,
      };
      setRecurringBills((prev) => [...prev, next]);
      try {
        await fsCreateRecurring(user.uid, input);
        pushToast('success', `Scheduled "${input.title}".`);
      } catch (err) {
        setRecurringBills((prev) => prev.filter((r) => r.id !== next.id));
        pushToast(
          'error',
          err instanceof Error ? err.message : 'Failed to schedule bill. Please try again.',
        );
      }
    },
    [isDemoMode, user, pushToast],
  );

  const editRecurringBill = useCallback(
    async (id: string, input: SanitizedRecurringInput) => {
      if (isDemoMode) {
        setRecurringBills((prev) => prev.map((r) => (r.id === id ? { ...r, ...input } : r)));
        saveRecurringBillsToLocalStorage([...loadRecurringBillsFromLocalStorage()]);
        pushToast('success', `Updated "${input.title}".`);
        return;
      }
      if (!user) return;
      setRecurringBills((prev) => prev.map((r) => (r.id === id ? { ...r, ...input } : r)));
      try {
        await fsUpdateRecurring(user.uid, id, input);
        pushToast('success', `Updated "${input.title}".`);
      } catch (err) {
        setRecurringBills((prev) => prev.map((r) => (r.id === id ? { ...r, ...input } : r)));
        pushToast(
          'error',
          err instanceof Error ? err.message : 'Failed to update bill. Please try again.',
        );
      }
    },
    [isDemoMode, user, pushToast],
  );

  const payRecurringBill = useCallback(
    async (bill: RecurringBill) => {
      const paidDate = getTodayDateStr();
      const { convertedAmount, exchangeRate } = convertCurrency(
        bill.amount,
        bill.currency,
        preferences.baseCurrency,
        rates,
        preferences.baseCurrency,
      );
      if (isDemoMode) {
        const nextExpense: Expense = {
          id: `demo_exp_${Date.now()}`,
          ownerId: 'demo-user',
          title: bill.title,
          amount: bill.amount,
          currency: bill.currency,
          exchangeRate,
          convertedAmount,
          category: bill.category,
          date: paidDate,
          monthKey: paidDate.slice(0, 7),
          notes: `Recurring ${bill.cadence} bill payment`,
          recurringId: bill.id,
        };
        setExpenses((prev) => [nextExpense, ...prev]);
        appendExpenseToLocalStorage(nextExpense);
        setRecurringBills((prev) =>
          prev.map((r) =>
            r.id === bill.id
              ? {
                  ...r,
                  nextDueDate: advanceRecurringDate(r.nextDueDate, r.cadence),
                  lastPaidDate: paidDate,
                }
              : r,
          ),
        );
        saveRecurringBillsToLocalStorage([...loadRecurringBillsFromLocalStorage()]);
        pushToast('success', `Logged "${bill.title}" and advanced next due date.`);
        return;
      }
      if (!user) return;
      const nextExpense: Expense = {
        id: `exp_${Date.now()}`,
        ownerId: user.uid,
        title: bill.title,
        amount: bill.amount,
        currency: bill.currency,
        exchangeRate,
        convertedAmount,
        category: bill.category,
        date: paidDate,
        monthKey: paidDate.slice(0, 7),
        notes: `Recurring ${bill.cadence} bill payment`,
        recurringId: bill.id,
      };
      setExpenses((prev) => [nextExpense, ...prev]);
      setRecurringBills((prev) =>
        prev.map((r) =>
          r.id === bill.id
            ? {
                ...r,
                nextDueDate: advanceRecurringDate(r.nextDueDate, r.cadence),
                lastPaidDate: paidDate,
              }
            : r,
        ),
      );
      try {
        await fsMarkRecurringPaid(user.uid, bill, convertedAmount, exchangeRate, paidDate);
        pushToast('success', `Logged "${bill.title}" and updated schedule.`);
      } catch (err) {
        setExpenses((prev) => prev.filter((e) => e.id !== nextExpense.id));
        setRecurringBills((prev) =>
          prev.map((r) =>
            r.id === bill.id
              ? {
                  ...r,
                  nextDueDate: bill.nextDueDate,
                  lastPaidDate: bill.lastPaidDate,
                }
              : r,
          ),
        );
        pushToast(
          'error',
          err instanceof Error ? err.message : 'Failed to log payment. Please try again.',
        );
      }
    },
    [isDemoMode, user, preferences.baseCurrency, rates, pushToast],
  );

  const removeRecurringBill = useCallback(
    async (id: string) => {
      if (isDemoMode) {
        setRecurringBills((prev) => prev.filter((r) => r.id !== id));
        removeRecurringBillFromLocalStorage(id);
        pushToast('info', 'Recurring bill removed.');
        return;
      }
      if (!user) return;
      const removed = recurringBills.find((r) => r.id === id);
      setRecurringBills((prev) => prev.filter((r) => r.id !== id));
      try {
        await fsDeleteRecurring(user.uid, id);
        pushToast('info', 'Recurring bill removed.');
      } catch (err) {
        if (removed) setRecurringBills((prev) => [...prev, removed]);
        pushToast(
          'error',
          err instanceof Error ? err.message : 'Failed to remove bill. Please try again.',
        );
      }
    },
    [isDemoMode, user, pushToast, recurringBills],
  );

  /**
   * Writes preferences. Category fields are carried over from current state when
   * a caller omits them, so a budget-only save from BudgetsView cannot blank the
   * user's custom categories.
   */
  const persistPreferences = useCallback(
    async (patch: Partial<PreferenceUpdates>, successMessage: string) => {
      const prevPrefs = { ...preferences };
      const merged: UserPreferences = {
        ...preferences,
        baseCurrency: patch.baseCurrency ?? preferences.baseCurrency,
        monthlyBudgetLimit: patch.monthlyBudgetLimit ?? preferences.monthlyBudgetLimit,
        themePreference: patch.themePreference ?? preferences.themePreference,
        customCategories: patch.customCategories ?? preferences.customCategories ?? [],
        categoryRenames: patch.categoryRenames ?? preferences.categoryRenames ?? {},
      };

      if (patch.themePreference && patch.themePreference !== prevPrefs.themePreference) {
        lastRemoteThemeRef.current = patch.themePreference;
        setThemePreference(patch.themePreference);
      }
      setPreferences(merged);

      if (isDemoMode) {
        savePreferencesToLocalStorage(merged);
        pushToast('success', successMessage);
        return;
      }
      if (!user) return;
      try {
        await fsSavePreferences(user.uid, {
          baseCurrency: merged.baseCurrency,
          monthlyBudgetLimit: merged.monthlyBudgetLimit,
          themePreference: merged.themePreference,
          customCategories: merged.customCategories ?? [],
          categoryRenames: merged.categoryRenames ?? {},
        });
        pushToast('success', successMessage);
      } catch (err) {
        // Roll back optimistic change on offline or other failure
        setPreferences(prevPrefs);
        setThemePreference(prevPrefs.themePreference);
        lastRemoteThemeRef.current = prevPrefs.themePreference;
        pushToast(
          'error',
          err instanceof Error ? err.message : 'Failed to save preferences. Change rolled back.',
        );
        throw err;
      }
    },
    [isDemoMode, user, setThemePreference, pushToast, preferences],
  );

  const updatePreferences = useCallback(
    async (updates: PreferenceUpdates) => {
      await persistPreferences(updates, isDemoMode ? 'Preferences updated.' : 'Preferences saved to cloud.');
    },
    [persistPreferences, isDemoMode],
  );

  const addCategory = useCallback(
    async (rawName: string) => {
      const check = checkCategoryName(rawName, preferences);
      if (!check.valid || !check.name) {
        pushToast('error', check.error ?? 'Enter a valid category name.');
        throw new Error(check.error ?? 'Invalid category name.');
      }
      const next: CustomCategory[] = [
        ...(preferences.customCategories ?? []),
        { name: check.name, color: nextCategoryColor(preferences) },
      ];
      await persistPreferences(
        { customCategories: next },
        `Added category "${check.name}".`,
      );
    },
    [preferences, persistPreferences, pushToast],
  );

  /**
   * Renames a built-in (tracked in `categoryRenames` so the constant set is
   * untouched) or a custom category, then cascades the new name across every
   * stored expense, budget and bill so no record is orphaned.
   */
  const renameCategory = useCallback(
    async (original: BuiltInCategory | null, currentName: string, rawNewName: string) => {
      const check = checkCategoryName(rawNewName, preferences, currentName);
      if (!check.valid || !check.name) {
        pushToast('error', check.error ?? 'Enter a valid category name.');
        throw new Error(check.error ?? 'Invalid category name.');
      }
      if (check.name === currentName) return;
      const renamed = check.name;

      const customCategories = original
        ? preferences.customCategories ?? []
        : (preferences.customCategories ?? []).map((c) =>
            c.name === currentName ? { ...c, name: renamed } : c,
          );
      const categoryRenames = original
        ? { ...(preferences.categoryRenames ?? {}), [original]: renamed }
        : { ...(preferences.categoryRenames ?? {}) };

      // Persist the rename first: if it fails, preferences roll back and no
      // record has been moved yet, so the ledger and the category list agree.
      await persistPreferences({ customCategories, categoryRenames }, `Renamed to "${renamed}".`);

      const nextExpenses = applyCategoryRename(expenses, currentName, renamed);
      const nextBudgets = applyCategoryRename(budgets, currentName, renamed);
      const nextBills = applyCategoryRename(recurringBills, currentName, renamed);

      setExpenses(nextExpenses);
      setBudgets(nextBudgets);
      setRecurringBills(nextBills);

      if (isDemoMode) {
        // Without this the renamed records revert on refresh, since demo mode
        // rehydrates from localStorage rather than from memory.
        saveExpensesToLocalStorage(nextExpenses);
        saveBudgetsToLocalStorage(nextBudgets);
        saveRecurringBillsToLocalStorage(nextBills);
        return;
      }

      if (user) {
        try {
          await fsRenameCategoryInCloud(user.uid, currentName, renamed);
        } catch {
          pushToast(
            'error',
            'Renamed locally, but existing records could not be moved in the cloud.',
          );
        }
      }
    },
    [
      preferences,
      persistPreferences,
      pushToast,
      isDemoMode,
      user,
      expenses,
      budgets,
      recurringBills,
    ],
  );

  const removeCategory = useCallback(
    async (name: string) => {
      const remaining = (preferences.customCategories ?? []).filter((c) => c.name !== name);
      if (remaining.length === (preferences.customCategories ?? []).length) {
        // A built-in cannot be deleted; only custom additions can.
        pushToast('error', 'Built-in categories cannot be removed.');
        throw new Error('Built-in categories cannot be removed.');
      }
      await persistPreferences({ customCategories: remaining }, `Removed category "${name}".`);
    },
    [preferences, persistPreferences, pushToast],
  );

  const toggleAppTheme = useCallback(async () => {
    const nextTheme: ThemePreference = resolvedTheme === 'dark' ? 'light' : 'dark';
    lastRemoteThemeRef.current = nextTheme;
    toggleLocalTheme();
    setPreferences((prev) => ({ ...prev, themePreference: nextTheme }));
    if (isDemoMode || !user || !user.emailVerified) {
      savePreferencesToLocalStorage({ ...preferences, themePreference: nextTheme });
      return;
    }
    try {
      await fsSavePreferences(user.uid, {
        baseCurrency: preferences.baseCurrency,
        monthlyBudgetLimit: preferences.monthlyBudgetLimit,
        themePreference: nextTheme,
        // Carry the category fields so a theme toggle cannot blank them.
        customCategories: preferences.customCategories ?? [],
        categoryRenames: preferences.categoryRenames ?? {},
      });
    } catch {
      // Keep local theme applied even if remote sync fails offline
    }
  }, [
    resolvedTheme,
    toggleLocalTheme,
    isDemoMode,
    user,
    preferences.baseCurrency,
    preferences.monthlyBudgetLimit,
    preferences.customCategories,
    preferences.categoryRenames,
  ]);

  const loadSampleHistory = useCallback(async () => {
    if (isDemoMode) {
      const sample = buildSampleDataset('local-user');
      saveExpensesToLocalStorage(sample.expenses);
      saveBudgetsToLocalStorage(sample.budgets);
      saveRecurringBillsToLocalStorage(sample.recurringBills);
      savePreferencesToLocalStorage(sample.preferences);
      setExpenses(sample.expenses);
      setBudgets(sample.budgets);
      setRecurringBills(sample.recurringBills);
      setPreferences(sample.preferences);
      pushToast('success', 'Sample 6-month history loaded. Data saved locally.');
      return;
    }
    if (!user) return;
    await seedSampleHistoryToCloud(user.uid);
    pushToast('success', 'Loaded 6 months of sample history into your cloud ledger.');
  }, [isDemoMode, user, pushToast]);

  const downloadBackup = useCallback(() => {
    const json = generateBackupJson({
      preferences,
      expenses,
      budgets,
      recurringBills,
    });
    const dateStamp = getTodayDateStr();
    downloadJson(json, `fintrack-backup-${dateStamp}.json`);
    pushToast(
      'success',
      `Downloaded backup (${expenses.length} expenses, ${budgets.length} budgets, ${recurringBills.length} bills).`,
    );
  }, [preferences, expenses, budgets, recurringBills, pushToast]);

  const restoreBackup = useCallback(
    async (rawJson: string) => {
      const parsed = parseAndValidateBackup(rawJson);
      if (!parsed.valid) {
        throw new Error(parsed.error);
      }
      const data = parsed.data;
      lastRemoteThemeRef.current = data.preferences.themePreference;
      setThemePreference(data.preferences.themePreference);

      if (isDemoMode) {
        const suffix = Date.now().toString(36);
        setPreferences({
          ownerId: 'demo-user',
          ...data.preferences,
        });
        setExpenses(
          data.expenses.map((e, i) => ({
            id: `demo_bk_exp_${suffix}_${i}`,
            ownerId: 'demo-user',
            ...e,
          })),
        );
        setBudgets(
          data.budgets.map((b, i) => ({
            id: `demo_bk_bgt_${suffix}_${i}`,
            ownerId: 'demo-user',
            ...b,
          })),
        );
        setRecurringBills(
          data.recurringBills.map((r, i) => ({
            id: `demo_bk_rec_${suffix}_${i}`,
            ownerId: 'demo-user',
            ...r,
          })),
        );
        pushToast(
          'success',
          `Restored ${data.expenses.length} expenses, ${data.budgets.length} budgets, and ${data.recurringBills.length} bills.`,
        );
        return {
          expensesCount: data.expenses.length,
          budgetsCount: data.budgets.length,
          recurringCount: data.recurringBills.length,
        };
      }

      if (!user) {
        throw new Error('Sign in or enter preview mode to restore a backup.');
      }

      await restoreBackupToCloud(user.uid, data);
      pushToast(
        'success',
        `Restored ${data.expenses.length} expenses, ${data.budgets.length} budgets, and ${data.recurringBills.length} bills to cloud ledger.`,
      );
      return {
        expensesCount: data.expenses.length,
        budgetsCount: data.budgets.length,
        recurringCount: data.recurringBills.length,
      };
    },
    [isDemoMode, user, setThemePreference, pushToast],
  );

  // The category list is derived here, once per preference change, rather than
  // being rebuilt inside every dropdown that renders it.
  const categoryOptions = useMemo(() => resolveCategoryList(preferences), [preferences]);
  const categoryNames = useMemo(() => resolveCategoryNames(preferences), [preferences]);

  const value = useMemo(
    () => ({
      expenses,
      budgets,
      recurringBills,
      preferences,
      rates,
      rateSource,
      syncing,
      syncError,
      toasts,
      dismissToast,
      pushToast,
      addExpense,
      importExpenses,
      editExpense,
      removeExpense,
      saveBudget,
      removeBudget,
      addRecurringBill,
      editRecurringBill,
      payRecurringBill,
      removeRecurringBill,
      updatePreferences,
      addCategory,
      renameCategory,
      removeCategory,
      categoryOptions,
      categoryNames,
      toggleAppTheme,
      loadSampleHistory,
      downloadBackup,
      restoreBackup,
    }),
    [
      expenses,
      budgets,
      recurringBills,
      preferences,
      rates,
      rateSource,
      syncing,
      syncError,
      toasts,
      dismissToast,
      pushToast,
      addExpense,
      importExpenses,
      editExpense,
      removeExpense,
      saveBudget,
      removeBudget,
      addRecurringBill,
      editRecurringBill,
      payRecurringBill,
      removeRecurringBill,
      updatePreferences,
      addCategory,
      renameCategory,
      removeCategory,
      categoryOptions,
      categoryNames,
      toggleAppTheme,
      loadSampleHistory,
      downloadBackup,
      restoreBackup,
    ],
  );

  return <LedgerContext.Provider value={value}>{children}</LedgerContext.Provider>;
}

export function useLedger() {
  const ctx = useContext(LedgerContext);
  if (!ctx) throw new Error('useLedger must be used within LedgerProvider');
  return ctx;
}
