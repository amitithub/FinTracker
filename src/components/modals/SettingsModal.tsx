import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Database,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Tags,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useLedger } from '../../contexts/LedgerContext';
import { useTheme } from '../../contexts/ThemeContext';
import { MAX_CATEGORY_NAME_LENGTH, ResolvedCategory } from '../../lib/categories';
import {
  CURRENCIES,
  CURRENCY_META,
  CurrencyCode,
  MAX_AMOUNT,
  ThemePreference,
} from '../../types/expense';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  onOpenImport?: () => void;
}

export function SettingsModal({ open, onClose, onOpenImport }: SettingsModalProps) {
  const {
    expenses,
    budgets,
    recurringBills,
    preferences,
    rateSource,
    updatePreferences,
    addCategory,
    renameCategory,
    removeCategory,
    categoryOptions,
    loadSampleHistory,
    downloadBackup,
    restoreBackup,
    pushToast,
  } = useLedger();
  const { preference: activeThemePreference } = useTheme();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>(preferences.baseCurrency);
  const [monthlyBudgetLimit, setMonthlyBudgetLimit] = useState(
    String(preferences.monthlyBudgetLimit),
  );
  const [themePreference, setThemePreference] = useState<ThemePreference>(activeThemePreference);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [restoring, setRestoring] = useState(false);

  // Category management: a single editor is shared by "add" and "rename", so
  // only one `Category Name` input is ever mounted at a time.
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<ResolvedCategory | null>(null);
  const [addingCategory, setAddingCategory] = useState(false);
  const [categoryName, setCategoryName] = useState('');
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [categoryBusy, setCategoryBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setBaseCurrency(preferences.baseCurrency);
    setMonthlyBudgetLimit(String(preferences.monthlyBudgetLimit));
    setThemePreference(activeThemePreference);
  }, [open, preferences, activeThemePreference]);

  // Reset the category panel only when the modal opens. Keying this off
  // `preferences` too would slam the panel shut the moment a category is
  // added or renamed, hiding the change the user just made.
  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setCategoriesOpen(false);
      setAddingCategory(false);
      setEditingCategory(null);
      setCategoryName('');
      setCategoryError(null);
    }
    wasOpenRef.current = open;
  }, [open]);

  const openAddCategory = () => {
    setEditingCategory(null);
    setAddingCategory(true);
    setCategoryName('');
    setCategoryError(null);
  };

  const openEditCategory = (category: ResolvedCategory) => {
    setAddingCategory(false);
    setEditingCategory(category);
    setCategoryName(category.name);
    setCategoryError(null);
  };

  const closeCategoryEditor = () => {
    setAddingCategory(false);
    setEditingCategory(null);
    setCategoryName('');
    setCategoryError(null);
  };

  const handleSaveCategory = async () => {
    if (!addingCategory && !editingCategory) return;
    setCategoryBusy(true);
    setCategoryError(null);
    try {
      if (addingCategory) {
        await addCategory(categoryName);
      } else if (editingCategory) {
        await renameCategory(
          editingCategory.originalName,
          editingCategory.name,
          categoryName,
        );
      }
      closeCategoryEditor();
    } catch (err) {
      setCategoryError(err instanceof Error ? err.message : 'Could not save the category.');
    } finally {
      setCategoryBusy(false);
    }
  };

  const handleRemoveCategory = async (category: ResolvedCategory) => {
    setCategoryBusy(true);
    setCategoryError(null);
    try {
      await removeCategory(category.name);
      if (editingCategory?.name === category.name) closeCategoryEditor();
    } catch (err) {
      setCategoryError(err instanceof Error ? err.message : 'Could not remove the category.');
    } finally {
      setCategoryBusy(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const limitNum = Number(monthlyBudgetLimit);
    if (!Number.isFinite(limitNum) || limitNum < 0 || limitNum > MAX_AMOUNT) {
      pushToast('error', 'Enter a valid monthly budget limit (0 or greater).');
      return;
    }
    setSaving(true);
    try {
      await updatePreferences({
        baseCurrency,
        monthlyBudgetLimit: Math.round(limitNum * 100) / 100,
        themePreference,
      });
      onClose();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not update settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleLoadSample = async () => {
    setSeeding(true);
    try {
      await loadSampleHistory();
      onClose();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to load sample history.');
    } finally {
      setSeeding(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setRestoring(true);
    try {
      const text = await file.text();
      await restoreBackup(text);
      onClose();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not restore backup file.');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-modal-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-slate-200 dark:border-slate-800">
              <h2
                id="settings-modal-title"
                className="text-lg font-bold text-slate-900 dark:text-slate-100"
              >
                Reporting Preferences
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close preferences"
                className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-5 pb-safe">
              <div>
                <label
                  htmlFor="pref-currency"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Primary Reporting Currency
                </label>
                <select
                  id="pref-currency"
                  value={baseCurrency}
                  onChange={(e) => setBaseCurrency(e.target.value as CurrencyCode)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                >
                  {CURRENCIES.map((code) => (
                    <option key={code} value={code}>
                      {code} — {CURRENCY_META[code].name} ({CURRENCY_META[code].symbol})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                  FX source:{' '}
                  {rateSource === 'live'
                    ? 'Live ECB rates (Frankfurter)'
                    : 'Built-in offline reference rates'}
                </p>
              </div>

              <div>
                <label
                  htmlFor="pref-budget"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Overall Monthly Spending Cap ({baseCurrency})
                </label>
                <input
                  id="pref-budget"
                  type="number"
                  min="0"
                  step="1"
                  value={monthlyBudgetLimit}
                  onChange={(e) => setMonthlyBudgetLimit(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Appearance
                </span>
                <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                  {(['light', 'dark', 'system'] as ThemePreference[]).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setThemePreference(opt)}
                      className={`min-h-[40px] rounded-lg text-xs font-medium capitalize transition-colors ${
                        themePreference === opt
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>

              {/* Categories */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Categories
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setCategoriesOpen((v) => !v);
                      closeCategoryEditor();
                    }}
                    aria-expanded={categoriesOpen}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Tags className="w-3.5 h-3.5" />
                    Manage Categories
                  </button>
                </div>

                {categoriesOpen && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2.5">
                    {addingCategory || editingCategory ? (
                      <div className="space-y-2.5">
                        <div>
                          <label
                            htmlFor="cat-name"
                            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                          >
                            Category Name
                          </label>
                          <input
                            id="cat-name"
                            type="text"
                            value={categoryName}
                            maxLength={MAX_CATEGORY_NAME_LENGTH}
                            onChange={(e) => {
                              setCategoryName(e.target.value);
                              setCategoryError(null);
                            }}
                            className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                          />
                          {categoryError && (
                            <p className="text-xs text-rose-600 dark:text-rose-400 mt-1.5">
                              {categoryError}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            disabled={categoryBusy}
                            onClick={handleSaveCategory}
                            className="min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors disabled:opacity-60"
                          >
                            {categoryBusy ? 'Saving...' : 'Save Category'}
                          </button>
                          <button
                            type="button"
                            onClick={closeCategoryEditor}
                            className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={openAddCategory}
                          className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add Category
                        </button>

                        {categoryError && (
                          <p className="text-xs text-rose-600 dark:text-rose-400">{categoryError}</p>
                        )}

                        <ul className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                          {categoryOptions.map((cat) => (
                            <li
                              key={`${cat.originalName ?? 'custom'}-${cat.name}`}
                              className="flex items-center justify-between gap-2 py-2"
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <span
                                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                                  style={{ backgroundColor: cat.color }}
                                />
                                <span className="text-sm text-slate-800 dark:text-slate-100 truncate">
                                  {cat.name}
                                </span>
                              </span>
                              <span className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  aria-label={`Edit ${cat.name}`}
                                  onClick={() => openEditCategory(cat)}
                                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                {!cat.builtIn && (
                                  <button
                                    type="button"
                                    disabled={categoryBusy}
                                    aria-label={`Remove ${cat.name}`}
                                    onClick={() => handleRemoveCategory(cat)}
                                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 disabled:opacity-60"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </span>
                            </li>
                          ))}
                        </ul>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Renaming moves existing expenses, budgets and bills to the new name.
                          Built-in categories can be renamed but not removed.
                        </p>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Data Backup & Restore */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Data Backup &amp; Restore
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {expenses.length} exp · {budgets.length} bgt · {recurringBills.length} bills
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={downloadBackup}
                    className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Backup
                  </button>
                  <button
                    type="button"
                    disabled={restoring}
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {restoring ? 'Restoring...' : 'Restore JSON'}
                  </button>
                </div>
                {onOpenImport && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenImport();
                    }}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Import Expenses from CSV / Excel
                  </button>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleFileChange}
                  aria-label="Restore backup JSON file"
                  className="hidden"
                />
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  disabled={seeding}
                  onClick={handleLoadSample}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                >
                  <Database className="w-4 h-4" />
                  {seeding ? 'Loading sample months...' : 'Load Sample Data (Persisted Locally)'}
                </button>
              </div>

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Preferences'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
