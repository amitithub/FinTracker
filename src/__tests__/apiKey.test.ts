import { describe, expect, it, beforeEach, vi } from 'vitest';
import {
  getAiKey,
  setAiKey,
  clearAiKey,
  getSelectedProvider,
  setSelectedProvider,
  AI_PROVIDERS,
} from '../lib/apiKey';

describe('AI key storage (multi-provider BYOK)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.unstubAllEnvs();
    vi.stubEnv('VITE_OPENROUTER_API_KEY', '');
  });

  it('reports no key when nothing is stored and none is configured', () => {
    expect(getAiKey()).toBeNull();
  });

  it('persists a key the user supplies so it survives a reload', () => {
    setAiKey('sk-or-v1-abcdefghijklmnop');

    // A fresh read stands in for a page reload.
    expect(getAiKey()).toBe('sk-or-v1-abcdefghijklmnop');
    expect(localStorage.getItem('fintrack-ai-key')).toBeTruthy();
    const stored = JSON.parse(localStorage.getItem('fintrack-ai-key')!);
    expect(stored.providerId).toBe('openrouter');
    expect(stored.key).toBe('sk-or-v1-abcdefghijklmnop');
  });

  it('trims whitespace around a pasted key', () => {
    setAiKey('   sk-or-v1-abcdefghijklmnop  \n');
    expect(getAiKey()).toBe('sk-or-v1-abcdefghijklmnop');
  });

  it('rejects a value that is not an OpenRouter key and stores nothing', () => {
    // Default provider is OpenRouter
    expect(() => setAiKey('test-key')).toThrow(/sk-or-/i);
    expect(getAiKey()).toBeNull();
  });

  it('rejects an empty value', () => {
    expect(() => setAiKey('   ')).toThrow();
    expect(getAiKey()).toBeNull();
  });

  it('falls back to a configured key for local development (VITE_OPENROUTER_API_KEY)', () => {
    vi.stubEnv('VITE_OPENROUTER_API_KEY', 'sk-or-v1-fromenvfromenvfrom');
    expect(getAiKey()).toBe('sk-or-v1-fromenvfromenvfrom');
  });

  it('ignores a blank configured value', () => {
    vi.stubEnv('VITE_OPENROUTER_API_KEY', '   ');
    expect(getAiKey()).toBeNull();
  });

  it('clears a stored key', () => {
    setAiKey('sk-or-v1-abcdefghijklmnop');
    clearAiKey();
    expect(getAiKey()).toBeNull();
  });

  it('gets the default provider (OpenRouter)', () => {
    const provider = getSelectedProvider();
    expect(provider.id).toBe('openrouter');
  });

  it('can switch to a different provider', () => {
    const anthropic = AI_PROVIDERS.find((p) => p.id === 'anthropic')!;
    setSelectedProvider(anthropic);
    const provider = getSelectedProvider();
    expect(provider.id).toBe('anthropic');
    expect(provider.name).toBe('Anthropic');
  });

  it('stores provider selection in localStorage', () => {
    const anthropic = AI_PROVIDERS.find((p) => p.id === 'anthropic')!;
    setSelectedProvider(anthropic);
    const stored = localStorage.getItem('fintrack-ai-key');
    expect(stored).toBeTruthy();
    const parsed = JSON.parse(stored!);
    expect(parsed.providerId).toBe('anthropic');
  });
});
