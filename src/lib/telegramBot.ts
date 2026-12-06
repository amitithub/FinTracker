/**
 * Telegram Bot integration for FinTrack.
 * Provides message formatting, validation, and API helpers for Telegram Bot integration.
 * Supports expense summaries, budget alerts, and interactive commands.
 */

import { CurrencyCode } from '../types/expense';

/** Telegram chat ID format: numeric (user) or negative (group/supergroup) */
export const TELEGRAM_CHAT_ID_PATTERN = /^-?\d+$/;

/** Category to emoji mapping for Telegram messages */
const CATEGORY_EMOJIS: Record<string, string> = {
  Housing: '🏠',
  'Food & Dining': '🍽️',
  Transport: '🚌',
  Utilities: '⚡',
  Healthcare: '🏥',
  Shopping: '🛍️',
  Entertainment: '🎮',
  Travel: '✈️',
  'Software & Subscriptions': '💻',
  Other: '📦',
};

/**
 * Format a currency amount with proper grouping for the given currency.
 */
function formatCurrencyForTelegram(
  amount: number,
  currency: CurrencyCode,
): string {
  const meta = CURRENCY_META[currency];
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: meta.decimals,
    maximumFractionDigits: meta.decimals,
  }).format(amount);
  return `${meta.symbol}${formatted}`;
}

/** Currency metadata - matching types/expense.ts */
const CURRENCY_META: Record<CurrencyCode, { symbol: string; decimals: number }> = {
  USD: { symbol: '$', decimals: 2 },
  EUR: { symbol: '€', decimals: 2 },
  GBP: { symbol: '£', decimals: 2 },
  INR: { symbol: '₹', decimals: 2 },
  JPY: { symbol: '¥', decimals: 0 },
  CAD: { symbol: 'CA$', decimals: 2 },
  AUD: { symbol: 'A$', decimals: 2 },
  SGD: { symbol: 'S$', decimals: 2 },
  CHF: { symbol: 'CHF', decimals: 2 },
};

/**
 * Format an expense summary for Telegram markdown message.
 * @param expenses - Array of { category, total, count }
 * @param period - Period label (e.g., "January 2025")
 * @param currency - Currency code for formatting
 * @returns Markdown-formatted string for Telegram
 */
export function formatExpenseSummaryForTelegram(
  expenses: Array<{ category: string; total: number; count: number }>,
  period: string,
  currency: CurrencyCode = 'INR',
): string {
  if (expenses.length === 0) {
    return `📊 *Expense Summary for ${period}*\n\nNo expenses recorded.`;
  }

  const total = expenses.reduce((sum, e) => sum + e.total, 0);
  const lines = [
    `📊 *Expense Summary for ${period}*`,
    '',
  ];

  for (const e of expenses) {
    const emoji = CATEGORY_EMOJIS[e.category] || '📦';
    const formatted = formatCurrencyForTelegram(e.total, currency);
    lines.push(`${emoji} ${e.category}: ${formatted} (${e.count})`);
  }

  lines.push('');
  const formattedTotal = formatCurrencyForTelegram(total, currency);
  lines.push(`*Total: ${formattedTotal}*`);

  return lines.join('\n');
}

/**
 * Format budget alerts for Telegram.
 * @param alerts - Array of { category, spent, limit, percentage }
 * @returns Markdown-formatted string for Telegram
 */
export function formatBudgetAlertForTelegram(
  alerts: Array<{
    category: string;
    spent: number;
    limit: number;
    percentage: number;
  }>,
): string {
  if (alerts.length === 0) {
    return '✅ *All budgets on track*';
  }

  const lines = ['⚠️ *Budget Alert*', ''];

  for (const a of alerts) {
    const emoji = CATEGORY_EMOJIS[a.category] || '📦';
    let statusEmoji: string;
    if (a.percentage >= 100) statusEmoji = '🔴';
    else if (a.percentage >= 80) statusEmoji = '🟡';
    else statusEmoji = '🟢';

    const emojiStr = emoji || '📦';
    lines.push(
      `${statusEmoji} ${emojiStr} ${a.category}: ${a.percentage}% (${formatCurrencyForTelegram(a.spent, 'INR')} / ${formatCurrencyForTelegram(a.limit, 'INR')})`,
    );
  }

  return lines.join('\n');
}

/**
 * Validate Telegram chat ID format.
 * Valid formats: numeric (user), negative (group/supergroup/channel)
 */
export function validateTelegramChatId(chatId: string): boolean {
  return TELEGRAM_CHAT_ID_PATTERN.test(chatId.trim());
}

/**
 * Build Telegram Bot API URL.
 * @param botToken - Bot token from @BotFather
 * @param method - API method (e.g., 'sendMessage', 'setWebhook')
 * @returns Full API URL
 */
export function buildTelegramApiUrl(
  botToken: string,
  method: string,
): string {
  return `https://api.telegram.org/bot${botToken}/${method}`;
}

/**
 * Build webhook payload for setting up Telegram webhook.
 */
export function buildSetWebhookPayload(
  botToken: string,
  webhookUrl: string,
): { url: string; body: object } {
  return {
    url: buildTelegramApiUrl(botToken, 'setWebhook'),
    body: {
      url: webhookUrl,
      allowed_updates: ['message', 'callback_query'],
      drop_pending_updates: true,
    },
  };
}

/**
 * Parse Telegram command from message text.
 * Returns { command, args } or null if not a command.
 */
export function parseTelegramCommand(text: string): { command: string; args: string[] } | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith('/')) return null;

  const parts = trimmed.split(/\s+/);
  const command = parts[0].slice(1).toLowerCase();
  const args = parts.slice(1);

  return { command, args };
}

/** Supported Telegram bot commands */
export const TELEGRAM_COMMANDS = {
  start: 'Start the bot and show help',
  summary: 'Get monthly expense summary',
  budget: 'Check budget status',
  alerts: 'View budget alerts',
  help: 'Show available commands',
} as const;

export default {
  formatExpenseSummaryForTelegram,
  formatBudgetAlertForTelegram,
  validateTelegramChatId,
  buildTelegramApiUrl,
  buildSetWebhookPayload,
  parseTelegramCommand,
  TELEGRAM_COMMANDS,
};
