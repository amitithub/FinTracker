import { describe, expect, it, beforeEach, vi } from 'vitest';
import {
  getOpenRouterKey,
  setOpenRouterKey,
  clearOpenRouterKey,
  hasOpenRouterKey,
  OPENROUTER_KEY_STORAGE,
} from '../lib/apiKey';

describe('OpenRouter key storage', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.unstubAllEnvs();
    vi.stubEnv('VITE_OPENROUTER_API_KEY', '');
  });

  it('reports no key when nothing is stored and none is configured', () => {
    expect(getOpenRouterKey()).toBeNull();
    expect(hasOpenRouterKey()).toBe(false);
  });

  it('persists a key the user supplies so it survives a reload', () => {
    setOpenRouterKey('sk-or-v1-abcdefghijklmnop');

    // A fresh read stands in for a page reload.
    expect(getOpenRouterKey()).toBe('sk-or-v1-abcdefghijklmnop');
    expect(hasOpenRouterKey()).toBe(true);
    expect(localStorage.getItem(OPENROUTER_KEY_STORAGE)).toBe('sk-or-v1-abcdefghijklmnop');
  });

  it('trims whitespace around a pasted key', () => {
    setOpenRouterKey('   sk-or-v1-abcdefghijklmnop  \n');
    expect(getOpenRouterKey()).toBe('sk-or-v1-abcdefghijklmnop');
  });

  it('rejects a value that is not an OpenRouter key and stores nothing', () => {
    expect(() => setOpenRouterKey('test-key')).toThrow(/sk-or-/i);
    expect(getOpenRouterKey()).toBeNull();
  });

  it('rejects an empty value', () => {
    expect(() => setOpenRouterKey('   ')).toThrow();
    expect(getOpenRouterKey()).toBeNull();
  });

  it('prefers the key the user supplied over a configured one', () => {
    vi.stubEnv('VITE_OPENROUTER_API_KEY', 'sk-or-v1-fromenvfromenvfrom');
    setOpenRouterKey('sk-or-v1-fromuserfromuser');

    expect(getOpenRouterKey()).toBe('sk-or-v1-fromuserfromuser');
  });

  it('falls back to a configured key for local development', () => {
    vi.stubEnv('VITE_OPENROUTER_API_KEY', 'sk-or-v1-fromenvfromenvfrom');
    expect(getOpenRouterKey()).toBe('sk-or-v1-fromenvfromenvfrom');
  });

  it('ignores a blank configured value', () => {
    vi.stubEnv('VITE_OPENROUTER_API_KEY', '   ');
    expect(getOpenRouterKey()).toBeNull();
  });

  it('clears a stored key', () => {
    setOpenRouterKey('sk-or-v1-abcdefghijklmnop');
    clearOpenRouterKey();
    expect(getOpenRouterKey()).toBeNull();
    expect(hasOpenRouterKey()).toBe(false);
  });
});
