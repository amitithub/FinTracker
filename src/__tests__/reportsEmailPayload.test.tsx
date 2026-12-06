import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ReportsView } from '../components/views/ReportsView';
import { Expense } from '../types/expense';

/**
 * EmailJS caps the combined size of all template variables at 50KB.
 *
 * The defect: the report body inlined one line per expense with no limit, so a
 * large ledger exceeded the cap and EmailJS rejected the entire send with
 * "413: Variables size limit. The maximum allowed variables size is 50Kb."
 *
 * The behaviour these pin:
 *   - the table IS included in the body;
 *   - the body stops at a byte budget rather than growing without bound;
 *   - the truncation is stated in the email, not silent;
 *   - nothing is sent until the visitor confirms in the preview.
 */

const sendEmailReport = vi.fn().mockResolvedValue(undefined);
const pushToast = vi.fn();

vi.mock('../lib/emailNotifier', () => ({
  sendEmailReport: (...args: unknown[]) => sendEmailReport(...args),
  validateEmailAddress: () => true,
  getEmailJsConfig: () => ({ serviceId: 's', templateId: 't', publicKey: 'p' }),
  isEmailJsConfigured: () => true,
}));

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { email: 'visitor@example.com' } }),
}));

const stablePreferences = {
  ownerId: 'u1',
  baseCurrency: 'INR' as const,
  monthlyBudgetLimit: 50000,
  themePreference: 'system' as const,
};

function makeExpenses(count: number): Expense[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `exp_${i}`,
    ownerId: 'u1',
    title: `Expense number ${i} with a reasonably long descriptive title`,
    amount: 100 + i,
    currency: 'INR' as const,
    exchangeRate: 1,
    convertedAmount: 100 + i,
    category: 'Food & Dining',
    date: '2026-12-01',
    monthKey: '2026-12',
    notes: 'A note that adds a little more text to each row',
  }));
}

vi.mock('../contexts/LedgerContext', () => ({
  useLedger: () => ({
    expenses: makeExpenses(600),
    preferences: stablePreferences,
    removeExpense: vi.fn(),
    downloadBackup: vi.fn(),
    pushToast,
    categoryOptions: [],
  }),
}));

/** Open the preview and return the composed body. */
function openPreview(): string {
  render(
    <ReportsView
      activeMonthKey="2026-12"
      initialCategoryFilter="All"
      onEditExpense={() => {}}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: /Email Report/i }));
  return (screen.getByLabelText(/^Message$/i) as HTMLTextAreaElement).value;
}

/*
 * These cases render ReportsView over 600 expenses, which is heavier than a
 * normal render and exceeded Vitest's 5s default under parallel load. The work
 * is genuine, and 600 rows is the scale the 413 defect appeared at.
 */
const HEAVY_RENDER_TIMEOUT_MS = 30_000;

describe('ReportsView — email payload stays within the EmailJS limit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('includes the expense table in the body', () => {
    const body = openPreview();

    expect(body).toMatch(/Expense table:/i);
    expect(body).toMatch(/Date \| Title \| Category \| Amount \| Notes/);
    // Real rows, not a placeholder. The default sort is newest-first, so assert
    // on a row that must be present rather than on row 0's position.
    expect(body).toMatch(/Expense number \d+/);
  }, HEAVY_RENDER_TIMEOUT_MS);

  it('keeps the body under the EmailJS cap', () => {
    const body = openPreview();
    // 50KB is the ceiling for the whole payload; the body must leave room for
    // the recipient, the subject and the aliases that share the same budget.
    expect(body.length).toBeLessThan(41 * 1024);
  }, HEAVY_RENDER_TIMEOUT_MS);

  it('says plainly that the table was truncated, rather than truncating silently', () => {
    const body = openPreview();

    // 600 rows cannot fit in the budget, so the notice must appear and must
    // state how many were left out.
    expect(body).toMatch(/Table truncated after \d+ of 600 entries/);
    expect(body).toMatch(/Download PDF/i);
  }, HEAVY_RENDER_TIMEOUT_MS);

  it('does not send anything until the visitor confirms', () => {
    openPreview();
    // Opening the preview must not have sent anything.
    expect(sendEmailReport).not.toHaveBeenCalled();
  }, HEAVY_RENDER_TIMEOUT_MS);

  it('sends the reviewed subject and body on confirmation', async () => {
    openPreview();

    fireEvent.change(screen.getByLabelText(/^Subject$/i), {
      target: { value: 'My custom subject' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Send email/i }));

    await waitFor(() => expect(sendEmailReport).toHaveBeenCalledTimes(1));

    const [to, subject, body] = sendEmailReport.mock.calls[0] as [string, string, string];
    expect(to).toBe('visitor@example.com');
    expect(subject).toBe('My custom subject');
    expect(body).toMatch(/Expense table:/i);
    expect(pushToast).toHaveBeenCalledWith('success', expect.stringMatching(/sent to/i));
  }, HEAVY_RENDER_TIMEOUT_MS);

  it('attaches nothing — the table is the payload', async () => {
    openPreview();
    fireEvent.click(screen.getByRole('button', { name: /Send email/i }));

    await waitFor(() => expect(sendEmailReport).toHaveBeenCalledTimes(1));

    // Only three arguments: no attachment is passed.
    expect(sendEmailReport.mock.calls[0]).toHaveLength(3);
    expect(sendEmailReport.mock.calls[0][3]).toBeUndefined();
  }, HEAVY_RENDER_TIMEOUT_MS);
});
