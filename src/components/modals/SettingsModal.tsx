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
  Settings,
  Shield,
  Mail,
  Check,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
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
import { AI_PROVIDERS, getSelectedProvider, setSelectedProvider, getAiKey, setAiKey, clearAiKey } from '../../lib/apiKey';
import {
  DEFAULT_BODY_VARIABLE,
  saveEmailJsConfig,
  sendEmailReport,
} from '../../lib/emailNotifier';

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
  const { user } = useAuth();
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

  // AI Provider BYOK state
  const [aiProviderId, setAiProviderId] = useState<string>(getSelectedProvider().id);
  const [aiKeyInput, setAiKeyInput] = useState(getAiKey() ?? '');
  const [aiKeyError, setAiKeyError] = useState<string | null>(null);
  const [aiKeySaved, setAiKeySaved] = useState(false);

  // Email (EmailJS) BYOK state
  const [emailjsServiceId, setEmailjsServiceId] = useState(localStorage.getItem('fintrack-emailjs-service-id') || '');
  const [emailjsTemplateId, setEmailjsTemplateId] = useState(localStorage.getItem('fintrack-emailjs-template-id') || '');
  const [emailjsPublicKey, setEmailjsPublicKey] = useState(localStorage.getItem('fintrack-emailjs-public-key') || '');
  const [emailjsBodyVariable, setEmailjsBodyVariable] = useState(
    localStorage.getItem('fintrack-emailjs-body-variable') || DEFAULT_BODY_VARIABLE,
  );
  const [emailjsSaved, setEmailjsSaved] = useState(false);
  const [emailjsError, setEmailjsError] = useState<string | null>(null);
  const [testEmailState, setTestEmailState] = useState<'idle' | 'sending' | 'sent'>('idle');

  // Category management: a single editor is shared by "add" and "rename", so
  // only one `Category Name` input is ever mounted at a time.
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<ResolvedCategory | null>(null);
  const [addingCategory, setAddingCategory] = useState(false);
  const [categoryName, setCategoryName] = useState('');
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [categoryBusy, setCategoryBusy] = useState(false);

  // AI provider selector toggle
  const [showAiProviderSelect, setShowAiProviderSelect] = useState(false);

  useEffect(() => {
    if (!open) return;
    setBaseCurrency(preferences.baseCurrency);
    setMonthlyBudgetLimit(String(preferences.monthlyBudgetLimit));
    setThemePreference(activeThemePreference);
    // Re-read the stored BYOK credentials on open, so saved values are visible
    // rather than appearing to have been discarded.
    setAiProviderId(getSelectedProvider().id);
    setAiKeyInput(getAiKey() ?? '');
    setAiKeySaved(false);
    setAiKeyError(null);
    setEmailjsServiceId(localStorage.getItem('fintrack-emailjs-service-id') || '');
    setEmailjsTemplateId(localStorage.getItem('fintrack-emailjs-template-id') || '');
    setEmailjsPublicKey(localStorage.getItem('fintrack-emailjs-public-key') || '');
    setEmailjsSaved(false);
    setEmailjsError(null);
  }, [open, preferences, activeThemePreference]);

  const handleAiProviderChange = (provider: typeof AI_PROVIDERS[number]) => {
    setSelectedProvider(provider);
    setAiProviderId(provider.id);
    setAiKeyInput(getAiKey() ?? '');
    setAiKeySaved(false);
    setAiKeyError(null);
    setShowAiProviderSelect(false);
  };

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

              {/* AI Provider BYOK */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    AI Assistant
                  </span>
                  <small className="text-[10px] text-slate-500 dark:text-slate-400">
                    BYOK in browser
                  </small>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-2">
                  Bring Your Own Key. Stored only in your browser. Never in the build.
                </p>
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      Provider:
                    </span>
                    <span className="text-sm font-bold text-blue-600 dark:text-blue-400">
                      {getSelectedProvider().name}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAiProviderSelect(true)}
                    className="w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-slate-500 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                    aria-label="Change AI provider"
                  >
                    Change provider
                  </button>
                  {aiKeySaved && (
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      Key saved successfully
                    </p>
                  )}
                </div>
                {showAiProviderSelect && (
                  <div className="mt-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2 space-y-1 max-h-[200px] overflow-y-auto">
                    {AI_PROVIDERS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setAiProviderId(p.id);
                          handleAiProviderChange(p);
                        }}
                        className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                          aiProviderId === p.id ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300' : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {aiProviderId === p.id && <Check className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
                          <span>{p.name}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
                {/*
                  Same nesting constraint as the EmailJS block below: this must
                  not be a <form>, or the HTML parser drops it and "Save Key"
                  submits the outer preferences form instead — closing the modal
                  without ever persisting the key.
                */}
                <div className="mt-2 space-y-2">
                  <label
                    htmlFor="ai-key"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {getSelectedProvider().name} API key
                  </label>
                  <input
                    id="ai-key"
                    type="password"
                    value={aiKeyInput}
                    onChange={(e) => {
                      setAiKeyInput(e.target.value);
                      setAiKeySaved(false);
                    }}
                    onKeyDown={(e) => {
                      // Enter must not submit the outer preferences form.
                      if (e.key === 'Enter') e.preventDefault();
                    }}
                    placeholder={
                      getSelectedProvider().id === 'openrouter'
                        ? 'sk-or-v1-...'
                        : getSelectedProvider().id === 'anthropic'
                          ? 'anthropic-sk-...'
                          : 'AIza...'
                    }
                    autoComplete="off"
                    className="w-full px-4 py-2.5 rounded-xl border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                  {aiKeyError && (
                    <p role="alert" className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                      {aiKeyError}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        setAiKey(aiKeyInput);
                        setAiKeySaved(true);
                        setAiKeyError(null);
                        setShowAiProviderSelect(false);
                      } catch (err) {
                        setAiKeyError(err instanceof Error ? err.message : 'Could not save key.');
                      }
                    }}
                    className="w-full px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-50"
                  >
                    {aiKeySaved ? 'Key Saved' : 'Save Key'}
                  </button>
                </div>
              </div>

              {/* Email Report Delivery (EmailJS - Client-Side) */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Email Reports
                  </span>
                  <small className="text-[10px] text-slate-500 dark:text-slate-400">
                    Client-side (no backend)
                  </small>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-2">
                  Send expense reports via email using EmailJS. No backend required.
                  Get credentials at https://www.emailjs.com/
                </p>
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                  {/*
                    Deliberately NOT a <form>: it would nest inside the outer
                    preferences <form>, and nested forms are invalid HTML — the
                    browser drops the inner one, so "Save Keys" submitted the
                    outer form and closed the modal without persisting anything.
                  */}
                  <div className="space-y-2">
                    <label
                      htmlFor="emailjs-service-id"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      EmailJS Service ID
                    </label>
                    <input
                      id="emailjs-service-id"
                      type="text"
                      value={emailjsServiceId}
                      onChange={(e) => {
                        setEmailjsServiceId(e.target.value);
                        setEmailjsSaved(false);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.preventDefault();
                      }}
                      placeholder="service_xxxxxxx"
                      autoComplete="off"
                      className="w-full px-4 py-2.5 rounded-xl border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />

                    <label
                      htmlFor="emailjs-template-id"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5 mt-2"
                    >
                      Template ID
                    </label>
                    <input
                      id="emailjs-template-id"
                      type="text"
                      value={emailjsTemplateId}
                      onChange={(e) => {
                        setEmailjsTemplateId(e.target.value);
                        setEmailjsSaved(false);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.preventDefault();
                      }}
                      placeholder="template_xxxxxxx"
                      autoComplete="off"
                      className="w-full px-4 py-2.5 rounded-xl border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />

                    <label
                      htmlFor="emailjs-public-key"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5 mt-2"
                    >
                      Public Key
                    </label>
                    <input
                      id="emailjs-public-key"
                      type="password"
                      value={emailjsPublicKey}
                      onChange={(e) => {
                        setEmailjsPublicKey(e.target.value);
                        setEmailjsSaved(false);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.preventDefault();
                      }}
                      placeholder="user_xxxxxxx"
                      autoComplete="off"
                      className="w-full px-4 py-2.5 rounded-xl border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />

                    <label
                      htmlFor="emailjs-body-variable"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5 mt-2"
                    >
                      Body variable
                    </label>
                    <input
                      id="emailjs-body-variable"
                      type="text"
                      value={emailjsBodyVariable}
                      onChange={(e) => {
                        setEmailjsBodyVariable(e.target.value);
                        setEmailjsSaved(false);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.preventDefault();
                      }}
                      placeholder={DEFAULT_BODY_VARIABLE}
                      autoComplete="off"
                      className="w-full px-4 py-2.5 rounded-xl border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      The variable your EmailJS template uses for the message — for example{' '}
                      <span className="font-mono">message</span> or{' '}
                      <span className="font-mono">content</span>. The template must contain{' '}
                      <span className="font-mono">{'{{' + (emailjsBodyVariable || DEFAULT_BODY_VARIABLE) + '}}'}</span>{' '}
                      in its body, or the email arrives showing the template&apos;s own sample text
                      instead of your report.
                    </p>

                    {emailjsError && (
                      <p role="alert" className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                        {emailjsError}
                      </p>
                    )}
                    {emailjsSaved && (
                      <p className="text-[10px] text-emerald-600 dark:text-emerald-400">
                        ✓ Keys saved successfully
                      </p>
                    )}

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          try {
                            saveEmailJsConfig({
                              serviceId: emailjsServiceId,
                              templateId: emailjsTemplateId,
                              publicKey: emailjsPublicKey,
                              bodyVariable: emailjsBodyVariable,
                            });
                            setEmailjsSaved(true);
                            setEmailjsError(null);
                            setTestEmailState('idle');
                          } catch (err) {
                            setEmailjsError(
                              err instanceof Error ? err.message : 'Could not save.',
                            );
                          }
                        }}
                        className="flex-1 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-50"
                      >
                        {emailjsSaved ? 'Keys Saved' : 'Save Keys'}
                      </button>

                      {/*
                        A test send. It answers "did my template substitute
                        anything?" in one click, instead of a round of guessing
                        at variable names and re-reading an inbox.
                      */}
                      <button
                        type="button"
                        disabled={testEmailState === 'sending' || !user?.email}
                        onClick={async () => {
                          if (!user?.email) return;
                          setTestEmailState('sending');
                          setEmailjsError(null);
                          try {
                            await sendEmailReport(
                              user.email,
                              'FinTrack test email',
                              'This is a test email from FinTrack.\n\nIf you can read this text, your EmailJS template is substituting the body variable correctly.',
                            );
                            setTestEmailState('sent');
                            pushToast('success', `Test email sent to ${user.email}.`);
                          } catch (err) {
                            setTestEmailState('idle');
                            const message =
                              err instanceof Error ? err.message : 'Test email failed.';
                            setEmailjsError(message);
                            pushToast('error', message);
                          }
                        }}
                        className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors disabled:opacity-50 whitespace-nowrap"
                      >
                        {testEmailState === 'sending'
                          ? 'Sending…'
                          : testEmailState === 'sent'
                            ? 'Sent ✓'
                            : 'Send test'}
                      </button>
                    </div>

                    {!user?.email && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Sign in to send a test email.
                      </p>
                    )}
                  </div>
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
