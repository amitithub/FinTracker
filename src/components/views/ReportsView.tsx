import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Download,
  Edit3,
  FileDown,
  Mail,
  Printer,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useLedger } from '../../contexts/LedgerContext';
import { useAuth } from '../../contexts/AuthContext';
import {
  collectAvailableMonths,
  computeCategoryBreakdown,
  computeFilteredLineSeries,
  ExpenseSortOrder,
  filterExpenses,
  formatMonthLabel,
  ReportRange,
} from '../../lib/analytics';
import { formatCurrency } from '../../lib/currency';
import { downloadCsv, downloadExpensesPdf, generateExpensesCsv } from '../../lib/export';
import { sendEmailReport } from '../../lib/emailNotifier';
import { DEFAULT_CATEGORY_COLOR, resolveCategoryColor } from '../../lib/categories';
import { CURRENCIES, CurrencyCode, Expense, ExpenseCategory } from '../../types/expense';
import { CategoryDonutChart } from '../charts/CategoryDonutChart';
import { DailySpendLineChart } from '../charts/DailySpendLineChart';

interface ReportsViewProps {
  activeMonthKey: string;
  initialCategoryFilter: ExpenseCategory | 'All';
  onEditExpense: (expense: Expense) => void;
  onOpenImport?: () => void;
}

const RANGE_OPTIONS: { value: ReportRange; label: string }[] = [
  { value: 'month', label: 'Selected Month' },
  { value: '3m', label: 'Last 3 Months' },
  { value: '6m', label: 'Last 6 Months' },
  { value: 'ytd', label: 'Year to Date' },
  { value: 'all', label: 'All History' },
  { value: 'custom', label: 'Custom Dates' },
];

const SORT_OPTIONS: { value: ExpenseSortOrder; label: string }[] = [
  { value: 'date-desc', label: 'Newest First' },
  { value: 'date-asc', label: 'Oldest First' },
  { value: 'amount-desc', label: 'Highest Amount' },
  { value: 'amount-asc', label: 'Lowest Amount' },
];

export function ReportsView({
  activeMonthKey,
  initialCategoryFilter,
  onEditExpense,
  onOpenImport,
}: ReportsViewProps) {
  const { user } = useAuth();
  const { expenses, preferences, removeExpense, downloadBackup, pushToast, categoryOptions } =
    useLedger();

  // Filtering must reach any category present in the data, including ones the
  // user has since removed, so historical reports stay reachable.
  const reportCategoryOptions = [
    ...categoryOptions,
    ...Array.from(new Set(expenses.map((e) => e.category)))
      .filter((name) => !categoryOptions.some((c) => c.name === name))
      .map((name) => ({
        name,
        color: DEFAULT_CATEGORY_COLOR,
        builtIn: false,
        originalName: null,
      })),
  ];

  const [range, setRange] = useState<ReportRange>('all');
  const [specificMonth, setSpecificMonth] = useState<string>('');
  const [exactDate, setExactDate] = useState<string>('');
  const [useExactDate, setUseExactDate] = useState(false);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [category, setCategory] = useState<ExpenseCategory | 'All'>(initialCategoryFilter);
  const [currency, setCurrency] = useState<CurrencyCode | 'All'>('All');
  const [minAmountStr, setMinAmountStr] = useState('');
  const [maxAmountStr, setMaxAmountStr] = useState('');
  const [sortBy, setSortBy] = useState<ExpenseSortOrder>('date-desc');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Email composition is two-step: preview, then send. What the visitor
  // approves is exactly what goes out, and the preview surfaces the size-limit
  // truncation notice before it is sent rather than after.
  const [emailPreview, setEmailPreview] = useState<{
    subject: string;
    body: string;
    omitted: number;
  } | null>(null);
  const [sendingEmail, setSendingEmail] = useState(false);

  useEffect(() => {
    setCategory(initialCategoryFilter);
  }, [initialCategoryFilter]);

  const availableMonths = useMemo(
    () => collectAvailableMonths(expenses, activeMonthKey),
    [expenses, activeMonthKey],
  );

  const dateFilterValue = useExactDate
    ? 'exact'
    : specificMonth
      ? `ym:${specificMonth}`
      : range;

  const handleDateFilterChange = (val: string) => {
    if (val === 'exact') {
      setUseExactDate(true);
      setSpecificMonth('');
      setRange('custom');
      return;
    }
    setUseExactDate(false);
    if (val.startsWith('ym:')) {
      setSpecificMonth(val.slice(3));
      setRange('month');
      return;
    }
    setSpecificMonth('');
    setRange(val as ReportRange);
  };

  const minAmount = minAmountStr.trim() !== '' ? Number(minAmountStr) : null;
  const maxAmount = maxAmountStr.trim() !== '' ? Number(maxAmountStr) : null;

  const hasActiveFilters =
    range !== 'all' ||
    specificMonth !== '' ||
    useExactDate ||
    category !== 'All' ||
    currency !== 'All' ||
    searchQuery.trim() !== '' ||
    dateFrom !== '' ||
    dateTo !== '' ||
    minAmountStr.trim() !== '' ||
    maxAmountStr.trim() !== '' ||
    sortBy !== 'date-desc';

  const resetFilters = () => {
    setRange('all');
    setSpecificMonth('');
    setExactDate('');
    setUseExactDate(false);
    setDateFrom('');
    setDateTo('');
    setCategory('All');
    setCurrency('All');
    setMinAmountStr('');
    setMaxAmountStr('');
    setSortBy('date-desc');
    setSearchQuery('');
  };

  const effectiveDateFrom = useExactDate ? exactDate : dateFrom;
  const effectiveDateTo = useExactDate ? exactDate : dateTo;
  const effectiveRefMonth = specificMonth || activeMonthKey;

  const filtered = useMemo(
    () =>
      filterExpenses(expenses, {
        range,
        referenceMonthKey: effectiveRefMonth,
        category,
        currency,
        searchQuery,
        dateFrom: effectiveDateFrom,
        dateTo: effectiveDateTo,
        minAmount,
        maxAmount,
        sortBy,
      }),
    [
      expenses,
      range,
      effectiveRefMonth,
      category,
      currency,
      searchQuery,
      effectiveDateFrom,
      effectiveDateTo,
      minAmount,
      maxAmount,
      sortBy,
    ],
  );

  const totalConverted = useMemo(
    () => Math.round(filtered.reduce((s, e) => s + e.convertedAmount, 0) * 100) / 100,
    [filtered],
  );

  const categoryBreakdown = useMemo(
    () => computeCategoryBreakdown(filtered, (c) => resolveCategoryColor(c, preferences)),
    [filtered, preferences],
  );
  const topCategory = categoryBreakdown[0] || null;

  const lineSeries = useMemo(() => computeFilteredLineSeries(filtered), [filtered]);

  const topExpense = useMemo(() => {
    if (filtered.length === 0) return null;
    return filtered.reduce((max, cur) =>
      cur.convertedAmount > max.convertedAmount ? cur : max,
    );
  }, [filtered]);

  const handleExportCsv = () => {
    if (filtered.length === 0) {
      pushToast('info', 'No matching expenses to export.');
      return;
    }
    const csv = generateExpensesCsv(filtered, preferences.baseCurrency);
    downloadCsv(csv, `fintrack-report-${range}-${effectiveRefMonth}.csv`);
    pushToast('success', `Exported ${filtered.length} rows to CSV.`);
  };

  const activeScopeLabel = specificMonth
    ? formatMonthLabel(specificMonth, true)
    : useExactDate && exactDate
      ? `Date ${exactDate}`
      : RANGE_OPTIONS.find((r) => r.value === range)?.label || 'Custom';

  const handleDownloadPdf = () => {
    if (filtered.length === 0) {
      pushToast('info', 'No matching expenses to export.');
      return;
    }
    downloadExpensesPdf(
      {
        expenses: filtered,
        baseCurrency: preferences.baseCurrency,
        scopeLabel: activeScopeLabel,
        referenceMonthLabel: formatMonthLabel(effectiveRefMonth, true),
        topCategoryLabel: topCategory ? `${topCategory.category} (${topCategory.percentage}%)` : '-',
      },
      `fintrack-report-${range}-${effectiveRefMonth}.pdf`,
    );
    pushToast('success', `Downloaded PDF report (${filtered.length} entries).`);
  };

  /**
   * Compose the report email.
   *
   * Returns the subject and body so the same text can be previewed before it is
   * sent — what the visitor approves is exactly what goes out.
   *
   * EmailJS caps the combined size of all template variables at 50KB, and a
   * large ledger's itemised table exceeds that on its own: the previous
   * unbounded body failed the whole send with
   * "413: Variables size limit. The maximum allowed variables size is 50Kb."
   *
   * So the table IS included, but it stops at a byte budget and says so plainly
   * rather than being silently truncated or dropped.
   */
  const buildEmail = () => {
    const total = filtered.reduce((s, e) => s + e.convertedAmount, 0);

    const byCategory = new Map<string, { total: number; count: number }>();
    for (const e of filtered) {
      const existing = byCategory.get(e.category) ?? { total: 0, count: 0 };
      existing.total += e.convertedAmount;
      existing.count += 1;
      byCategory.set(e.category, existing);
    }
    const topCategories = [...byCategory.entries()]
      .sort((a, b) => b[1].total - a[1].total)
      .slice(0, 8);

    const header = [
      'FinTrack Expense Report',
      '',
      `Scope: ${activeScopeLabel}`,
      `Reference Month: ${formatMonthLabel(effectiveRefMonth, true)}`,
      `Base Currency: ${preferences.baseCurrency}`,
      `Generated: ${new Date().toLocaleDateString()}`,
      '',
      `Entries: ${filtered.length}`,
      `Total: ${formatCurrency(total, preferences.baseCurrency)}`,
      `Average per entry: ${formatCurrency(
        filtered.length ? total / filtered.length : 0,
        preferences.baseCurrency,
      )}`,
      '',
      'Top categories:',
      ...topCategories.map(
        ([name, d]) =>
          `  - ${name}: ${formatCurrency(d.total, preferences.baseCurrency)} (${d.count})`,
      ),
      ...(byCategory.size > topCategories.length
        ? [`  - …and ${byCategory.size - topCategories.length} more categories`]
        : []),
      '',
      'Expense table:',
      'Date | Title | Category | Amount | Notes',
      '-----|-------|----------|--------|------',
    ];

    // Leave headroom: `to_email`, `subject` and the aliases share the same 50KB.
    const BUDGET = 40 * 1024;
    const rows: string[] = [];
    let used = header.join('\n').length;
    let omitted = 0;

    for (const e of filtered) {
      const row = `${e.date} | ${e.title} | ${e.category} | ${formatCurrency(
        e.convertedAmount,
        preferences.baseCurrency,
      )} | ${e.notes || ''}`;

      if (used + row.length + 1 > BUDGET) {
        omitted = filtered.length - rows.length;
        break;
      }
      rows.push(row);
      used += row.length + 1;
    }

    const footer =
      omitted > 0
        ? [
            '',
            `Table truncated after ${rows.length} of ${filtered.length} entries to stay within the email size limit.`,
            'Use "Download PDF" in FinTrack for the complete itemised report.',
          ]
        : [];

    return {
      subject: `FinTrack Expense Report - ${activeScopeLabel}`,
      body: [...header, ...rows, ...footer].join('\n'),
      omitted,
    };
  };

  const handlePreviewEmail = () => {
    if (filtered.length === 0) {
      pushToast('info', 'No matching expenses to export.');
      return;
    }
    if (!user || !user.email) {
      pushToast('error', 'No email address found. Please sign in.');
      return;
    }
    setEmailPreview(buildEmail());
  };

  const handleSendEmail = async () => {
    if (!emailPreview || !user?.email) return;
    setSendingEmail(true);
    try {
      await sendEmailReport(user.email, emailPreview.subject, emailPreview.body);
      pushToast('success', `Report sent to ${user.email}.`);
      setEmailPreview(null);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to send email.');
    } finally {
      setSendingEmail(false);
    }
  };

  const handlePrint = () => {
    try {
      const inIframe = typeof window !== 'undefined' && window.self !== window.top;
      window.print();
      if (inIframe) {
        pushToast(
          'info',
          'Print dialog requested. If blocked by the preview iframe, click Download PDF to save your report.',
        );
      }
    } catch {
      handleDownloadPdf();
    }
  };

  const handleDelete = async (exp: Expense) => {
    try {
      await removeExpense(exp.id);
      setConfirmDeleteId(null);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to delete expense.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Print-Only Formal Header */}
      <div className="hidden print-only border-b border-slate-300 pb-4 mb-4">
        <h1 className="text-2xl font-bold text-slate-900">FinTrack Expense Report</h1>
        <p className="text-xs text-slate-600 mt-1">
          Scope: {activeScopeLabel} · Reference Month: {formatMonthLabel(effectiveRefMonth, true)} ·
          Base Currency: {preferences.baseCurrency} · Generated {new Date().toLocaleDateString()}
        </p>
      </div>

      {/* Controls & Export Bar */}
      <div className="no-print rounded-2xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200/90 dark:border-slate-800/90 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
          {/*
            A scope summary sits here rather than leaving the row blank.

            The quick-range buttons that used to occupy this space duplicated
            the "Quick Ranges" optgroup in the Date/Period dropdown below, which
            covers the same options plus exact dates and specific months. One
            control, so the two can never disagree — and the left edge now states
            what the export buttons act on instead of being empty.
          */}
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {activeScopeLabel}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {filtered.length} {filtered.length === 1 ? 'entry' : 'entries'} ·{' '}
              {formatCurrency(totalConverted, preferences.baseCurrency)} ·{' '}
              {formatMonthLabel(effectiveRefMonth, true)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenImport && (
              <button
                type="button"
                onClick={onOpenImport}
                className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 whitespace-nowrap transition-colors"
              >
                <Upload className="w-4 h-4" />
                Import CSV / Excel
              </button>
            )}
            <button
              type="button"
              onClick={downloadBackup}
              className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 whitespace-nowrap transition-colors"
            >
              <Archive className="w-4 h-4" />
              Backup JSON
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 whitespace-nowrap transition-colors"
            >
              <Download className="w-4 h-4" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 whitespace-nowrap transition-colors"
            >
              <FileDown className="w-4 h-4" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap transition-colors"
            >
              <Printer className="w-4 h-4" />
              Print
            </button>
            <button
              type="button"
              onClick={handlePreviewEmail}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 whitespace-nowrap transition-colors"
            >
              <Mail className="w-4 h-4" />
              Email Report
            </button>
          </div>
        </div>

        {/* Primary Search & Dropdown Filters (Description, Category, Date/Period, FX & Sort) */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search description, notes, category..."
              aria-label="Search expenses by description"
              className="w-full min-h-[44px] pl-10 pr-9 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear description search"
                className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[28px] min-h-[28px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="sm:col-span-3">
            <select
              aria-label="Filter by category"
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategory | 'All')}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="All">All Categories</option>
              {reportCategoryOptions.map((cat) => (
                <option key={cat.name} value={cat.name}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-3">
            <select
              aria-label="Filter by date or period"
              value={dateFilterValue}
              onChange={(e) => handleDateFilterChange(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
            >
              <optgroup label="Quick Ranges">
                <option value="all">All Dates (History)</option>
                <option value="month">Selected Month ({formatMonthLabel(activeMonthKey)})</option>
                <option value="3m">Last 3 Months</option>
                <option value="6m">Last 6 Months</option>
                <option value="ytd">Year to Date</option>
                <option value="exact">Exact Calendar Date...</option>
                <option value="custom">Custom Date Range...</option>
              </optgroup>
              <optgroup label="Specific Month">
                {availableMonths.map((mk) => (
                  <option key={mk} value={`ym:${mk}`}>
                    {formatMonthLabel(mk, true)}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
          <div className="sm:col-span-2 flex items-center gap-2">
            <select
              aria-label="Filter by original currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode | 'All')}
              className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-slate-100"
            >
              <option value="All">All FX</option>
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setShowAdvancedFilters((v) => !v)}
              aria-expanded={showAdvancedFilters}
              aria-label="Toggle amount, sort, and date filters"
              className={`min-h-[44px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                showAdvancedFilters || range === 'custom' || useExactDate
                  ? 'border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Extended Exact Date / Custom Date Range, Amount Bounds & Sort Order */}
        {(showAdvancedFilters || range === 'custom' || useExactDate) && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {useExactDate ? (
              <div>
                <label
                  htmlFor="report-exact-date"
                  className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
                >
                  Exact Date
                </label>
                <input
                  id="report-exact-date"
                  type="date"
                  value={exactDate}
                  onChange={(e) => setExactDate(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            ) : range === 'custom' ? (
              <>
                <div>
                  <label
                    htmlFor="report-date-from"
                    className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
                  >
                    From Date
                  </label>
                  <input
                    id="report-date-from"
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="report-date-to"
                    className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
                  >
                    To Date
                  </label>
                  <input
                    id="report-date-to"
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
              </>
            ) : null}
            <div>
              <label
                htmlFor="report-min-amount"
                className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
              >
                Min Amount ({preferences.baseCurrency})
              </label>
              <input
                id="report-min-amount"
                type="number"
                min="0"
                step="1"
                value={minAmountStr}
                onChange={(e) => setMinAmountStr(e.target.value)}
                placeholder="0"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label
                htmlFor="report-max-amount"
                className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
              >
                Max Amount ({preferences.baseCurrency})
              </label>
              <input
                id="report-max-amount"
                type="number"
                min="0"
                step="1"
                value={maxAmountStr}
                onChange={(e) => setMaxAmountStr(e.target.value)}
                placeholder="No limit"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label
                htmlFor="report-sort-order"
                className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
              >
                Sort Order
              </label>
              <select
                id="report-sort-order"
                aria-label="Sort expenses"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as ExpenseSortOrder)}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {hasActiveFilters && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-500 dark:text-slate-400">
            <span>
              Showing <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{filtered.length}</strong> of{' '}
              <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{expenses.length}</strong> entries
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 text-blue-600 dark:text-blue-400 hover:underline font-medium"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Filters
            </button>
          </div>
        )}
      </div>

      {/* Report Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="print-surface rounded-2xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200/90 dark:border-slate-800/90 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Report Total</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatCurrency(totalConverted, preferences.baseCurrency)}
          </div>
        </div>
        <div className="print-surface rounded-2xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200/90 dark:border-slate-800/90 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Matching Entries</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {filtered.length}
          </div>
        </div>
        <div className="print-surface rounded-2xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200/90 dark:border-slate-800/90 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Top Category</div>
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1.5 truncate">
            {topCategory ? `${topCategory.category} (${topCategory.percentage}%)` : '—'}
          </div>
        </div>
        <div className="print-surface rounded-2xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200/90 dark:border-slate-800/90 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Largest Single Item</div>
          <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5 truncate">
            {topExpense
              ? `${formatCurrency(topExpense.convertedAmount, preferences.baseCurrency)} · ${topExpense.title}`
              : '—'}
          </div>
        </div>
      </div>

      {/* Live Filtered Visualizations (Line Chart + Interactive Category Breakdown) */}
      <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7">
          <DailySpendLineChart
            title="Filtered Spending Line Chart"
            subtitle={
              lineSeries.granularity === 'daily'
                ? 'Daily spending & cumulative progression for matching entries'
                : 'Monthly spending & cumulative trajectory across matching history'
            }
            points={lineSeries.points}
            baseCurrency={preferences.baseCurrency}
            defaultSeries="daily"
          />
        </div>
        <div className="lg:col-span-5">
          <CategoryDonutChart
            title="Filtered Category Share"
            subtitle="Click any category to toggle filtering"
            items={categoryBreakdown}
            totalSpent={totalConverted}
            baseCurrency={preferences.baseCurrency}
            selectedCategory={category}
            onSelectCategory={(cat) => setCategory((prev) => (prev === cat ? 'All' : cat))}
          />
        </div>
      </div>

      {/* Responsive Ledger Table (Desktop) & Tap Rows (Mobile) */}
      <div className="print-surface rounded-2xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200/90 dark:border-slate-800/90 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No expenses match the selected filters. Try switching to &ldquo;All History&rdquo; or
            resetting active filters.
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block print-table-wrap overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-5">Date</th>
                    <th className="py-3 px-4">Description</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4 text-right">Original</th>
                    <th className="py-3 px-4 text-right">Converted ({preferences.baseCurrency})</th>
                    <th className="py-3 px-5 text-right no-print">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {filtered.map((exp) => (
                    <tr
                      key={exp.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2.5 px-5 font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {exp.date}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {exp.title}
                        </div>
                        {exp.notes && (
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-xs">
                            {exp.notes}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {exp.category}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {exp.currency !== preferences.baseCurrency
                          ? formatCurrency(exp.amount, exp.currency)
                          : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatCurrency(exp.convertedAmount, preferences.baseCurrency)}
                      </td>
                      <td className="py-2.5 px-5 text-right no-print whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onEditExpense(exp)}
                            aria-label={`Edit ${exp.title}`}
                            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          {confirmDeleteId === exp.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDelete(exp)}
                                className="min-h-[36px] px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                aria-label={`Cancel deleting ${exp.title}`}
                                className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(exp.id)}
                              aria-label={`Delete ${exp.title}`}
                              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile List */}
            <div className="md:hidden print-hide divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((exp) => (
                <div key={exp.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {exp.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {exp.category} · <span className="font-mono tabular-nums">{exp.date}</span>
                    </div>
                    {exp.notes && (
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {exp.notes}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <div className="text-right mr-1">
                      <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {formatCurrency(exp.convertedAmount, preferences.baseCurrency)}
                      </div>
                      {exp.currency !== preferences.baseCurrency && (
                        <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {formatCurrency(exp.amount, exp.currency)}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onEditExpense(exp)}
                      aria-label={`Edit ${exp.title}`}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-blue-600"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    {confirmDeleteId === exp.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDelete(exp)}
                          className="min-h-[36px] px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          aria-label={`Cancel deleting ${exp.title}`}
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(exp.id)}
                        aria-label={`Delete ${exp.title}`}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/*
        Email preview.

        Everything is populated and editable before anything is sent: the
        recipient, the subject and the body are all real inputs, not a
        fire-and-forget button. Sending only happens on explicit confirmation.
      */}
      {emailPreview && (
        <div
          className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="email-preview-title"
        >
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm"
            onClick={() => setEmailPreview(null)}
          />
          <div className="relative w-full sm:max-w-2xl rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
              <div className="min-w-0">
                <h2
                  id="email-preview-title"
                  className="text-lg font-bold text-slate-900 dark:text-slate-100"
                >
                  Review email
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Edit anything below, then send.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEmailPreview(null)}
                aria-label="Close email preview"
                className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto">
              <div>
                <label
                  htmlFor="email-to"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  To
                </label>
                <input
                  id="email-to"
                  type="email"
                  value={user?.email ?? ''}
                  readOnly
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950 text-sm text-slate-600 dark:text-slate-400"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Reports are sent to the address you signed in with.
                </p>
              </div>

              <div>
                <label
                  htmlFor="email-subject"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Subject
                </label>
                <input
                  id="email-subject"
                  type="text"
                  value={emailPreview.subject}
                  onChange={(e) =>
                    setEmailPreview((p) => (p ? { ...p, subject: e.target.value } : p))
                  }
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="email-body"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Message
                  </label>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {emailPreview.body.length.toLocaleString()} / 40,000 chars
                  </span>
                </div>
                <textarea
                  id="email-body"
                  rows={14}
                  value={emailPreview.body}
                  onChange={(e) =>
                    setEmailPreview((p) => (p ? { ...p, body: e.target.value } : p))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono leading-relaxed text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {emailPreview.omitted > 0 && (
                <p
                  role="alert"
                  className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200"
                >
                  {emailPreview.omitted} entries are omitted from the table below to stay
                  within EmailJS&apos;s 50KB message limit. Use{' '}
                  <strong>Download PDF</strong> for the complete report.
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-200 dark:border-slate-800 shrink-0">
              <button
                type="button"
                onClick={() => setEmailPreview(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sendingEmail || !emailPreview.subject.trim()}
                onClick={handleSendEmail}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-60 inline-flex items-center gap-2"
              >
                <Mail className="w-4 h-4" />
                {sendingEmail ? 'Sending…' : 'Send email'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
