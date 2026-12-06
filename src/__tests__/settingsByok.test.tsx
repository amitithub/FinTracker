import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SettingsModal } from '../components/modals/SettingsModal';

/**
 * Regression tests for the BYOK credential fields in Settings.
 *
 * The original defect: these blocks were rendered as <form> elements *inside*
 * the modal's outer preferences <form>. Nested forms are invalid HTML, so the
 * parser drops the inner one — meaning "Save Keys" had type="submit" and
 * submitted the OUTER form. That closed the modal and wrote nothing, which is
 * exactly the reported symptom: credentials "disappear" when saved.
 *
 * These tests assert the behaviour a user cares about: clicking Save persists
 * the values to storage, and the modal is not dismissed.
 */

const updatePreferences = vi.fn().mockResolvedValue(undefined);
const pushToast = vi.fn();
const onClose = vi.fn();

// Stable identities: a fresh object literal per render would change the
// `preferences` reference, re-fire the modal's reset effect on every render,
// and wipe the inputs mid-test.
const stablePreferences = {
  ownerId: 'u1',
  baseCurrency: 'INR',
  monthlyBudgetLimit: 50000,
  themePreference: 'system',
};
const stableExpenses = [{ id: 'e1' }];
const stableLedger = {
  expenses: stableExpenses,
  budgets: [],
  recurringBills: [],
  preferences: stablePreferences,
  rateSource: 'fallback',
  updatePreferences,
  addCategory: vi.fn(),
  renameCategory: vi.fn(),
  removeCategory: vi.fn(),
  categoryOptions: [],
  loadSampleHistory: vi.fn(),
  downloadBackup: vi.fn(),
  restoreBackup: vi.fn(),
  pushToast,
};
const stableTheme = { preference: 'system', resolvedTheme: 'light' };

vi.mock('../contexts/LedgerContext', () => ({
  useLedger: () => stableLedger,
}));

vi.mock('../contexts/ThemeContext', () => ({
  useTheme: () => stableTheme,
}));

// SettingsModal reads the signed-in address to offer the "send test" button.
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { email: 'visitor@example.com' } }),
}));

describe('Settings — BYOK credential persistence', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    // Vitest loads .env, so a developer's real OpenRouter key would otherwise
    // pre-fill the AI field and mask what the test actually writes.
    vi.stubEnv('VITE_OPENROUTER_API_KEY', '');
  });

  function openSettings() {
    render(<SettingsModal open onClose={onClose} />);
  }

  it('persists EmailJS credentials and keeps the modal open', () => {
    openSettings();

    fireEvent.change(screen.getByLabelText(/EmailJS Service ID/i), {
      target: { value: 'service_abc123' },
    });
    fireEvent.change(screen.getByLabelText(/^Template ID$/i), {
      target: { value: 'template_xyz789' },
    });
    fireEvent.change(screen.getByLabelText(/^Public Key$/i), {
      target: { value: 'user_pubkey456' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Save Keys/i }));

    expect(localStorage.getItem('fintrack-emailjs-service-id')).toBe('service_abc123');
    expect(localStorage.getItem('fintrack-emailjs-template-id')).toBe('template_xyz789');
    expect(localStorage.getItem('fintrack-emailjs-public-key')).toBe('user_pubkey456');

    // The bug submitted the outer form, which closed the modal.
    expect(onClose).not.toHaveBeenCalled();
    expect(updatePreferences).not.toHaveBeenCalled();
  });

  it('reloads previously saved EmailJS credentials when reopened', () => {
    localStorage.setItem('fintrack-emailjs-service-id', 'service_saved');
    localStorage.setItem('fintrack-emailjs-template-id', 'template_saved');
    localStorage.setItem('fintrack-emailjs-public-key', 'user_saved');

    openSettings();

    expect(screen.getByLabelText(/EmailJS Service ID/i)).toHaveValue('service_saved');
    expect(screen.getByLabelText(/^Template ID$/i)).toHaveValue('template_saved');
    expect(screen.getByLabelText(/^Public Key$/i)).toHaveValue('user_saved');
  });

  it('shows a validation error and stores nothing when a field is blank', () => {
    openSettings();

    fireEvent.change(screen.getByLabelText(/EmailJS Service ID/i), {
      target: { value: '   ' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Keys/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(/Service ID/i);
    expect(localStorage.getItem('fintrack-emailjs-service-id')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('does not submit the outer preferences form when Enter is pressed in a credential field', () => {
    openSettings();

    const serviceField = screen.getByLabelText(/EmailJS Service ID/i);
    fireEvent.change(serviceField, { target: { value: 'service_abc' } });
    fireEvent.keyDown(serviceField, { key: 'Enter' });

    // Enter must be swallowed, not treated as "Save Preferences".
    expect(onClose).not.toHaveBeenCalled();
    expect(updatePreferences).not.toHaveBeenCalled();
  });

  it('saves the AI provider key without closing the modal', () => {
    openSettings();

    fireEvent.change(screen.getByLabelText(/OpenRouter API key/i), {
      target: { value: 'sk-or-v1-abcdefghijklmnop' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Save Key$/i }));

    const stored = localStorage.getItem('fintrack-ai-key');
    expect(stored).toBeTruthy();
    expect(JSON.parse(stored!).key).toBe('sk-or-v1-abcdefghijklmnop');

    expect(onClose).not.toHaveBeenCalled();
    expect(updatePreferences).not.toHaveBeenCalled();
  });
});
