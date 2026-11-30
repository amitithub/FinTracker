import { Expense } from '../types/expense';

/**
 * Builds a text summary of the user's expense ledger for AI context.
 * Groups expenses by category and includes totals.
 */
export function buildExpenseContext(expenses: Expense[]): string {
  if (expenses.length === 0) {
    return 'No expenses recorded.';
  }

  // Group by category
  const byCategory = new Map<string, { total: number; count: number; items: Expense[] }>();

  for (const exp of expenses) {
    const existing = byCategory.get(exp.category) || { total: 0, count: 0, items: [] };
    existing.total += exp.convertedAmount;
    existing.count += 1;
    existing.items.push(exp);
    byCategory.set(exp.category, existing);
  }

  // Build summary
  const lines: string[] = [];
  lines.push(`Total expenses: ${expenses.length}`);

  let grandTotal = 0;
  for (const exp of expenses) {
    grandTotal += exp.convertedAmount;
  }
  lines.push(`Grand total: ${grandTotal} ${expenses[0]?.currency || 'INR'} (converted)`);
  lines.push('');

  // Category breakdown
  lines.push('Category breakdown:');
  for (const [category, data] of byCategory.entries()) {
    lines.push(`  ${category}: ${data.total} ${expenses[0]?.currency || 'INR'} (${data.count} expenses)`);
  }
  lines.push('');

  // Individual expenses
  lines.push('Individual expenses:');
  for (const exp of expenses) {
    const note = exp.notes ? ` - ${exp.notes}` : '';
    lines.push(`  - ${exp.title} | ${exp.category} | ${exp.amount} ${exp.currency} (${exp.convertedAmount} converted) | ${exp.date}${note}`);
  }

  return lines.join('\n');
}
