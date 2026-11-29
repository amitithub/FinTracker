// Regression tests for the reported bug:
//
//   "editing an expense — unable to edit, it shows saving before selecting and
//    nothing happens"
//
// Cause: `saving` was cleared only in the `finally` of a save. A cloud write
// issued while the backend is unreachable is queued by the Firestore SDK and
// neither resolves nor rejects, so the flag stuck true. Reopening the modal then
// rendered a disabled "Saving..." button before the user touched anything, and
// there was no way to save.
//
// The existing suite missed this because its update mock resolves immediately.
// Here the write deliberately never settles — the real trigger — so these tests
// fail against the old code and pass against the bounded-wait fix.

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Expense } from '../types/expense';

// A promise that never settles, standing in for an offline-queued cloud write.
const neverSettling = () => new Promise<void>(() => {});

const edits: Expense[] = [];

vi.mock('../contexts/LedgerContext', async () => {
  const actual = await vi.importActual<typeof import('../contexts/LedgerContext')>(
    '../contexts/LedgerContext',
  );
  return {
    ...actual,
    useLedger: () => ({
      expenses: edits,
      budgets: [],
      recurringBills: [],
      preferences: {
        ownerId: 'test',
        baseCurrency: 'INR',
        monthlyBudgetLimit: 50000,
        themePreference: 'system',
      },
      rates: { INR: 1 },
      rateSource: 'fallback',
      syncing: false,
      syncError: null,
      toasts: [],
      dismissToast: vi.fn(),
      pushToast: vi.fn(),
      // Every write hangs: the condition that produced the stuck button.
      addExpense: vi.fn(() => neverSettling()),
      importExpenses: vi.fn(() => neverSettling()),
      editExpense: vi.fn(() => neverSettling()),
      removeExpense: vi.fn(() => neverSettling()),
      saveBudget: vi.fn(() => neverSettling()),
      removeBudget: vi.fn(() => neverSettling()),
      addRecurringBill: vi.fn(() => neverSettling()),
      editRecurringBill: vi.fn(() => neverSettling()),
      payRecurringBill: vi.fn(() => neverSettling()),
      removeRecurringBill: vi.fn(() => neverSettling()),
      updatePreferences: vi.fn(() => neverSettling()),
      addCategory: vi.fn(() => neverSettling()),
      renameCategory: vi.fn(() => neverSettling()),
      removeCategory: vi.fn(() => neverSettling()),
      categoryOptions: [{ name: 'Housing', color: '#2563EB', builtIn: true, originalName: 'Housing' }],
      categoryNames: ['Housing'],
      toggleAppTheme: vi.fn(),
      loadSampleHistory: vi.fn(),
      downloadBackup: vi.fn(),
      restoreBackup: vi.fn(),
    }),
  };
});

import { ExpenseModal } from '../components/modals/ExpenseModal';

const editingExpense: Expense = {
  id: 'exp_1',
  ownerId: 'test',
  title: 'Original Title',
  amount: 100,
  currency: 'INR',
  exchangeRate: 1,
  convertedAmount: 100,
  category: 'Housing',
  date: '2026-11-01',
  monthKey: '2026-11',
  notes: '',
};

beforeEach(() => {
  edits.length = 0;
  edits.push(editingExpense);
  localStorage.clear();
});

/**
 * The modal's reset effect clears `saving`, so `open` has to actually go
 * false → true for the reset to run — the same thing that happens when the user
 * closes the modal and clicks edit again.
 */
function renderModal(open: boolean) {
  const onClose = vi.fn();
  const view = render(
    <ExpenseModal open={open} editingExpense={editingExpense} onClose={onClose} />,
  );
  return { view, onClose };
}

describe('expense edit cannot get stuck saving', () => {
  it('clears the busy state when the modal is reopened after a hung save', async () => {
    const { view, onClose } = renderModal(true);

    // Save with the write hanging forever.
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    const submit = () =>
      screen.queryByRole('dialog')?.querySelector('button[type="submit"]') as HTMLButtonElement | null;

    // Bounded wait closes the modal rather than spinning indefinitely.
    await waitFor(() => expect(onClose).toHaveBeenCalled(), { timeout: 12000 });

    // Reopen, as a user would after the modal appeared to do nothing.
    view.rerender(<ExpenseModal open={false} editingExpense={editingExpense} onClose={onClose} />);
    view.rerender(<ExpenseModal open={true} editingExpense={editingExpense} onClose={onClose} />);

    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());

    // The button must be usable immediately — not stuck on "Saving..." disabled.
    const button = submit();
    expect(button).not.toBeNull();
    expect(button!.disabled).toBe(false);
    expect(button!.textContent).not.toMatch(/Saving/i);
    expect(button!.textContent).toMatch(/Save Changes/i);
  }, 30000);

  it('does not spin forever when the write never settles', async () => {
    const { onClose } = renderModal(true);
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    // Must settle (by closing) well inside the bound, not hang.
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1), { timeout: 12000 });
  }, 30000);
});
