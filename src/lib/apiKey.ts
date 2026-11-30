/**
 * Storage for the OpenRouter API key.
 *
 * FinTrack deploys as a static site, so there is no server to hold a secret.
 * Vite inlines every `VITE_*` value into the built bundle at build time, which
 * means a key supplied that way is world-readable in `dist/assets/*.js` — this
 * leaked for real once and OpenRouter revoked the key.
 *
 * So the key comes from the visitor instead and is kept in their own browser.
 * It is never part of the build, so it can never be published.
 *
 * `VITE_OPENROUTER_API_KEY` is still honoured as a fallback for local
 * development. Never set it for a public deployment: the deploy workflow fails
 * the build if a key is found in `dist/`.
 */

export const OPENROUTER_KEY_STORAGE = 'fintrack-openrouter-key';

/** OpenRouter keys look like `sk-or-v1-<hex>`. */
const KEY_PATTERN = /^sk-or-[A-Za-z0-9_-]{10,}$/;

/** True when the value looks like an OpenRouter key. */
export function isValidOpenRouterKey(value: string): boolean {
  return KEY_PATTERN.test(value.trim());
}

function configuredKey(): string | null {
  const fromEnv = import.meta.env?.VITE_OPENROUTER_API_KEY;
  const trimmed = typeof fromEnv === 'string' ? fromEnv.trim() : '';
  return trimmed ? trimmed : null;
}

/**
 * The key to use, or null when none is available.
 * A key the visitor supplied wins over a configured one.
 */
export function getOpenRouterKey(): string | null {
  try {
    const stored = localStorage.getItem(OPENROUTER_KEY_STORAGE);
    if (stored && stored.trim()) return stored.trim();
  } catch {
    // Private-mode or blocked storage: fall through to the configured value.
  }
  return configuredKey();
}

export function hasOpenRouterKey(): boolean {
  return getOpenRouterKey() !== null;
}

/**
 * Store a key the visitor supplied.
 * Throws when the value does not look like an OpenRouter key, so a mistyped or
 * pasted-wrong value fails loudly instead of producing a confusing 401 later.
 */
export function setOpenRouterKey(rawKey: string): void {
  const key = rawKey.trim();
  if (!key) {
    throw new Error('Enter your OpenRouter API key.');
  }
  if (!isValidOpenRouterKey(key)) {
    throw new Error('That does not look like an OpenRouter key. It starts with "sk-or-".');
  }
  localStorage.setItem(OPENROUTER_KEY_STORAGE, key);
}

export function clearOpenRouterKey(): void {
  localStorage.removeItem(OPENROUTER_KEY_STORAGE);
}
