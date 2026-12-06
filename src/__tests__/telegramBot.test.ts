import { describe, expect, it, vi } from 'vitest';
import {
  formatExpenseSummaryForTelegram,
  formatBudgetAlertForTelegram,
  validateTelegramChatId,
  buildTelegramApiUrl,
} from '../lib/telegramBot';

describe('Telegram Bot Integration', () => {
  describe('formatExpenseSummaryForTelegram', () => {
    it('formats a monthly expense summary with proper structure', () => {
      const expenses = [
        { category: 'Housing', total: 27268, count: 10 },
        { category: 'Healthcare', total: 25126, count: 16 },
        { category: 'Other', total: 16860, count: 5 },
      ];

      const result = formatExpenseSummaryForTelegram(expenses, 'January 2025', 'INR');

      expect(result).toContain('📊 *Expense Summary for January 2025*');
      expect(result).toContain('🏠 Housing: ₹27,268.00 (10)');
      expect(result).toContain('🏥 Healthcare: ₹25,126.00 (16)');
      expect(result).toContain('📦 Other: ₹16,860.00 (5)');
      expect(result).toContain('*Total: ₹69,254.00*');
    });

    it('handles empty expense list', () => {
      const result = formatExpenseSummaryForTelegram([], 'January 2025', 'INR');
      expect(result).toContain('No expenses recorded');
    });

    it('formats currency correctly for USD', () => {
      const expenses = [{ category: 'Food', total: 1500, count: 3 }];
      const result = formatExpenseSummaryForTelegram(expenses, 'January 2025', 'USD');
      expect(result).toContain('$1,500');
    });
  });

  describe('formatBudgetAlertForTelegram', () => {
    it('formats budget alert with severity indicators', () => {
      const alerts = [
        { category: 'Food & Dining', spent: 4500, limit: 5000, percentage: 90 },
        { category: 'Entertainment', spent: 1200, limit: 1000, percentage: 120 },
      ];

      const result = formatBudgetAlertForTelegram(alerts);

      expect(result).toContain('⚠️ *Budget Alert*');
      expect(result).toContain('🟡 🍽️ Food & Dining: 90% (₹4,500.00 / ₹5,000.00)');
      expect(result).toContain('🔴 🎮 Entertainment: 120% (₹1,200.00 / ₹1,000.00)');
    });

    it('handles no alerts', () => {
      const result = formatBudgetAlertForTelegram([]);
      expect(result).toContain('✅ *All budgets on track*');
    });
  });

  describe('validateTelegramChatId', () => {
    it('accepts valid numeric chat IDs', () => {
      expect(validateTelegramChatId('123456789')).toBe(true);
      expect(validateTelegramChatId('-1001234567890')).toBe(true); // Groups
    });

    it('rejects invalid chat IDs', () => {
      expect(validateTelegramChatId('abc')).toBe(false);
      expect(validateTelegramChatId('')).toBe(false);
      expect(validateTelegramChatId('123abc')).toBe(false);
    });
  });

  describe('buildTelegramApiUrl', () => {
    it('builds correct API URL for sendMessage', () => {
      const url = buildTelegramApiUrl('BOT_TOKEN_123', 'sendMessage');
      expect(url).toBe('https://api.telegram.org/botBOT_TOKEN_123/sendMessage');
    });

    it('builds correct API URL for setWebhook', () => {
      const url = buildTelegramApiUrl('BOT_TOKEN_123', 'setWebhook');
      expect(url).toBe('https://api.telegram.org/botBOT_TOKEN_123/setWebhook');
    });
  });
});
