import { describe, expect, it } from 'vitest';
import { buildExpenseContext } from '../lib/aiContextBuilder';
import { Expense } from '../types/expense';

describe('buildExpenseContext', () => {
  it('returns "No expenses recorded" when ledger is empty', () => {
    const result = buildExpenseContext([]);
    expect(result).toBe('No expenses recorded.');
  });

  it('formats a single expense with all fields', () => {
    const expenses: Expense[] = [
      {
        id: 'exp_1',
        ownerId: 'user_1',
        title: 'Lunch at cafe',
        amount: 250,
        currency: 'INR',
        exchangeRate: 1,
        convertedAmount: 250,
        category: 'Food & Dining',
        date: '2024-01-15',
        monthKey: '2024-01',
        notes: 'Team lunch',
      },
    ];

    const result = buildExpenseContext(expenses);

    expect(result).toContain('Lunch at cafe');
    expect(result).toContain('Food & Dining');
    expect(result).toContain('250');
    expect(result).toContain('INR');
    expect(result).toContain('2024-01-15');
  });

  it('summarizes multiple expenses with totals', () => {
    const expenses: Expense[] = [
      {
        id: 'exp_1',
        ownerId: 'user_1',
        title: 'Groceries',
        amount: 1500,
        currency: 'INR',
        exchangeRate: 1,
        convertedAmount: 1500,
        category: 'Food & Dining',
        date: '2024-01-10',
        monthKey: '2024-01',
        notes: '',
      },
      {
        id: 'exp_2',
        ownerId: 'user_1',
        title: 'Uber ride',
        amount: 300,
        currency: 'INR',
        exchangeRate: 1,
        convertedAmount: 300,
        category: 'Transport',
        date: '2024-01-12',
        monthKey: '2024-01',
        notes: '',
      },
      {
        id: 'exp_3',
        ownerId: 'user_1',
        title: 'Netflix',
        amount: 500,
        currency: 'INR',
        exchangeRate: 1,
        convertedAmount: 500,
        category: 'Entertainment',
        date: '2024-01-15',
        monthKey: '2024-01',
        notes: '',
      },
    ];

    const result = buildExpenseContext(expenses);

    // Should contain category breakdown
    expect(result).toContain('Food & Dining');
    expect(result).toContain('Transport');
    expect(result).toContain('Entertainment');

    // Should contain totals
    expect(result).toContain('2300'); // Total: 1500 + 300 + 500
  });

  it('handles expenses in different currencies', () => {
    const expenses: Expense[] = [
      {
        id: 'exp_1',
        ownerId: 'user_1',
        title: 'US purchase',
        amount: 100,
        currency: 'USD',
        exchangeRate: 83,
        convertedAmount: 8300,
        category: 'Shopping',
        date: '2024-01-10',
        monthKey: '2024-01',
        notes: '',
      },
    ];

    const result = buildExpenseContext(expenses);

    expect(result).toContain('USD');
    expect(result).toContain('100');
    expect(result).toContain('8300');
  });

  it('groups expenses by category', () => {
    const expenses: Expense[] = [
      {
        id: 'exp_1',
        ownerId: 'user_1',
        title: 'Lunch',
        amount: 200,
        currency: 'INR',
        exchangeRate: 1,
        convertedAmount: 200,
        category: 'Food & Dining',
        date: '2024-01-10',
        monthKey: '2024-01',
        notes: '',
      },
      {
        id: 'exp_2',
        ownerId: 'user_1',
        title: 'Dinner',
        amount: 300,
        currency: 'INR',
        exchangeRate: 1,
        convertedAmount: 300,
        category: 'Food & Dining',
        date: '2024-01-11',
        monthKey: '2024-01',
        notes: '',
      },
    ];

    const result = buildExpenseContext(expenses);

    // Should show Food & Dining total as 500 (200 + 300)
    expect(result).toContain('Food & Dining');
    expect(result).toContain('500');
  });
});
