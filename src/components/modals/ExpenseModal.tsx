import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeftRight, X } from 'lucide-react';
import { useLedger } from '../../contexts/LedgerContext';
import { getTodayDateStr } from '../../lib/analytics';
import { DEFAULT_CATEGORY_COLOR, ResolvedCategory } from '../../lib/categories';
import { convertCurrency, formatCurrency, getExchangeRate } from '../../lib/currency';
import { validateExpenseInput } from '../../lib/validation';
import {
  CURRENCIES,
  CurrencyCode,
  Expense,
  ExpenseCategory,
  MAX_NOTES_LENGTH,
  MAX_TITLE_LENGTH,
} from '../../types/expense';

interface ExpenseModalProps {
  open: boolean;
  editingExpense: Expense | null;
  onClose: () => void;
}

export function ExpenseModal({ open, editingExpense, onClose }: ExpenseModalProps) {
  const {
    preferences,
    rates,
    addExpense,
    editExpense,
    removeExpense,
    pushToast,
    categoryOptions,
    categoryNames,
  } = useLedger();

  // A record can reference a category the user has since removed; keep it
  // selectable so editing an old expense cannot silently reassign it.
  const orphanedCategory =
    editingExpense && !categoryNames.includes(editingExpense.category)
      ? [
          {
            name: editingExpense.category,
            color: DEFAULT_CATEGORY_COLOR,
            builtIn: false,
            originalName: null,
          } as ResolvedCategory,
        ]
      : [];
  const selectableCategories = [...categoryOptions, ...orphanedCategory];

  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>(preferences.baseCurrency);
  const [customRate, setCustomRate] = useState<string>('1');
  const [useManualRate, setUseManualRate] = useState(false);
  // Default to "Food & Dining" under whatever the user has renamed it to.
  const defaultCategory =
    categoryOptions.find((c) => c.originalName === 'Food & Dining')?.name ??
    categoryOptions[0]?.name ??
    'Other';
  const [category, setCategory] = useState<ExpenseCategory>(defaultCategory);
  const [date, setDate] = useState(getTodayDateStr());
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    // Clear the busy flag whenever the modal (re)opens. It was previously only
    // reset in the `finally` of a save, so a save that never settled — a cloud
    // write queued while offline neither resolves nor rejects — left `saving`
    // stuck true. Reopening the modal then showed a disabled "Saving..." button
    // before the user had touched anything, with no way to save.
    setSaving(false);
    setConfirmDelete(false);
    if (editingExpense) {
      setTitle(editingExpense.title);
      setAmount(String(editingExpense.amount));
      setCurrency(editingExpense.currency);
      setCustomRate(String(editingExpense.exchangeRate));
      setUseManualRate(true);
      setCategory(editingExpense.category);
      setDate(editingExpense.date);
      setNotes(editingExpense.notes || '');
    } else {
      setTitle('');
      setAmount('');
      setCurrency(preferences.baseCurrency);
      setCustomRate('1');
      setUseManualRate(false);
      setCategory(defaultCategory);
      setDate(getTodayDateStr());
      setNotes('');
    }
    setErrors({});
  }, [open, editingExpense, preferences.baseCurrency, defaultCategory]);

  const effectiveRate = useManualRate
    ? Number(customRate) || 0
    : getExchangeRate(currency, preferences.baseCurrency, rates, preferences.baseCurrency);

  const numericAmount = Number(amount) || 0;
  const previewConverted = useManualRate
    ? Math.round(numericAmount * effectiveRate * 100) / 100
    : convertCurrency(
        numericAmount,
        currency,
        preferences.baseCurrency,
        rates,
        preferences.baseCurrency,
      ).convertedAmount;

  const handleCurrencyChange = (nextCurrency: CurrencyCode) => {
    setCurrency(nextCurrency);
    const autoRate = getExchangeRate(
      nextCurrency,
      preferences.baseCurrency,
      rates,
      preferences.baseCurrency,
    );
    setCustomRate(String(autoRate));
    setUseManualRate(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const result = validateExpenseInput(
      {
        title,
        amount,
        currency,
        exchangeRate: effectiveRate,
        category,
        date,
        notes,
        recurringId: editingExpense?.recurringId,
      },
      selectableCategories.map((c) => c.name),
    );

    if (!result.valid || !result.sanitized) {
      setErrors(result.errors);
      return;
    }

    setSaving(true);
    // A cloud write issued while the backend is unreachable is queued by the
    // SDK and neither resolves nor rejects, so awaiting it directly left the
    // button on "Saving..." indefinitely. Bound the wait: the ledger already
    // updated optimistically, so once the timeout elapses the modal closes and
    // the entry shows the new values. The write stays queued and syncs later.
    // Settled separately so that a rejection arriving *after* the timeout can
    // never surface as an unhandled rejection.
    type Outcome = { ok: true } | { ok: false; err: unknown };
    const outcome: { value: Outcome | null } = { value: null };
    const write = (editingExpense
      ? editExpense(editingExpense.id, result.sanitized)
      : addExpense(result.sanitized)
    ).then(
      () => {
        outcome.value = { ok: true };
      },
      (err: unknown) => {
        outcome.value = { ok: false, err };
      },
    );

    let timedOut = false;
    const timeout = new Promise<void>((resolve) => {
      setTimeout(() => {
        timedOut = true;
        resolve();
      }, 6000);
    });

    await Promise.race([write, timeout]);
    // Give the write one microtask-turn to record its outcome, so a failure that
    // resolved at the same instant as the timeout is still reported.
    await Promise.resolve();

    if (timedOut && !outcome.value) {
      pushToast(
        'info',
        'Saved on this device. The cloud is slow to respond, so it will sync in the background.',
      );
      onClose();
    } else if (outcome.value && !outcome.value.ok) {
      const err = outcome.value.err;
      pushToast('error', err instanceof Error ? err.message : 'Failed to save expense.');
    } else {
      onClose();
    }
    setSaving(false);
  };

  const handleDelete = async () => {
    if (!editingExpense) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSaving(true);
    // Same bounded wait as the save path: a delete queued while offline neither
    // resolves nor rejects, which would otherwise leave the modal stuck.
    type Outcome = { ok: true } | { ok: false; err: unknown };
    const outcome: { value: Outcome | null } = { value: null };
    const removal = removeExpense(editingExpense.id).then(
      () => {
        outcome.value = { ok: true };
      },
      (err: unknown) => {
        outcome.value = { ok: false, err };
      },
    );
    let timedOut = false;
    const timeout = new Promise<void>((resolve) => {
      setTimeout(() => {
        timedOut = true;
        resolve();
      }, 6000);
    });

    await Promise.race([removal, timeout]);
    await Promise.resolve();

    if (timedOut && !outcome.value) {
      pushToast('info', 'Deleted on this device; the cloud will catch up shortly.');
      onClose();
    } else if (outcome.value && !outcome.value.ok) {
      const err = outcome.value.err;
      pushToast('error', err instanceof Error ? err.message : 'Failed to delete expense.');
    } else {
      onClose();
    }
    setSaving(false);
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="expense-modal-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, y: 32 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 32 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[92vh] overflow-y-auto"
          >
            {/* Mobile Drag Handle */}
            <div className="sm:hidden flex justify-center pt-3 pb-1">
              <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>

            <div className="flex items-center justify-between px-5 sm:px-6 pt-3 sm:pt-5 pb-4 border-b border-slate-200 dark:border-slate-800">
              <h2
                id="expense-modal-title"
                className="text-lg font-bold text-slate-900 dark:text-slate-100"
              >
                {editingExpense ? 'Edit Expense' : 'Log Expense'}
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 pb-safe">
              <div>
                <label
                  htmlFor="exp-title"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Merchant or Description
                </label>
                <input
                  id="exp-title"
                  type="text"
                  maxLength={MAX_TITLE_LENGTH}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Trader Joe's Groceries"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                {errors.title && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">{errors.title}</p>
                )}
              </div>

              <div className="grid grid-cols-5 gap-3">
                <div className="col-span-3">
                  <label
                    htmlFor="exp-amount"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Amount
                  </label>
                  <input
                    id="exp-amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    inputMode="decimal"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  {errors.amount && (
                    <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">{errors.amount}</p>
                  )}
                </div>

                <div className="col-span-2">
                  <label
                    htmlFor="exp-currency"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Currency
                  </label>
                  <select
                    id="exp-currency"
                    value={currency}
                    onChange={(e) => handleCurrencyChange(e.target.value as CurrencyCode)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {CURRENCIES.map((code) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {currency !== preferences.baseCurrency && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      Converts to{' '}
                      <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {formatCurrency(previewConverted, preferences.baseCurrency)}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setUseManualRate((prev) => !prev);
                        setCustomRate(String(effectiveRate));
                      }}
                      className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                    >
                      {useManualRate ? 'Use live rate' : 'Edit rate'}
                    </button>
                  </div>
                  {useManualRate ? (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                        1 {currency} =
                      </span>
                      <input
                        type="number"
                        step="0.000001"
                        min="0.000001"
                        aria-label="Custom exchange rate"
                        value={customRate}
                        onChange={(e) => setCustomRate(e.target.value)}
                        className="flex-1 min-h-[38px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
                      />
                      <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                        {preferences.baseCurrency}
                      </span>
                    </div>
                  ) : (
                    <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      1 {currency} = {effectiveRate} {preferences.baseCurrency}
                    </p>
                  )}
                  {errors.exchangeRate && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">{errors.exchangeRate}</p>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="exp-category"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Category
                  </label>
                  <select
                    id="exp-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {selectableCategories.map((cat) => (
                      <option key={cat.name} value={cat.name}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="exp-date"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Date
                  </label>
                  <input
                    id="exp-date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  {errors.date && (
                    <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">{errors.date}</p>
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="exp-notes"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Notes (optional)
                </label>
                <textarea
                  id="exp-notes"
                  rows={2}
                  maxLength={MAX_NOTES_LENGTH}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Receipt details, project reference, or split info..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                {editingExpense ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleDelete}
                    className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-medium transition-colors ${
                      confirmDelete
                        ? 'bg-rose-600 hover:bg-rose-700 text-white'
                        : 'border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                    }`}
                  >
                    {confirmDelete ? 'Confirm Delete' : 'Delete Entry'}
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-3 ml-auto">
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="min-h-[44px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-60"
                  >
                    {saving ? 'Saving...' : editingExpense ? 'Save Changes' : 'Save Expense'}
                  </button>
                </div>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
