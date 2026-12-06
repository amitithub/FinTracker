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

/**
 * The request/response shape a provider speaks.
 *
 * Grouping by family rather than switching on provider id keeps the wire format
 * in one place: several providers share OpenAI's schema, and Cohere and Gemini
 * share it with nobody.
 */
export type ProviderFamily = 'openai' | 'anthropic' | 'google' | 'cohere';

export interface AiProvider {
  id: string;
  name: string;
  family: ProviderFamily;
  keyPattern: RegExp;
  /**
   * Chat endpoint. `{model}` is substituted with the model id for providers
   * that carry the model in the path (Gemini) rather than the body.
   */
  apiEndpoint: string;
  defaultModels: string[];
  fallbackModels?: string[];
  /** Where the visitor obtains a key. */
  keyUrl?: string;
}

/**
 * Provider IDs and their metadata, in recommended usage order.
 *
 * Key patterns are deliberately permissive. A regex that rejects a valid key is
 * worse than no validation at all: it blocks a working provider and the visitor
 * has no way to proceed. These catch obvious paste mistakes (an email address,
 * a URL) while accepting any real key shape.
 */
export const AI_PROVIDERS: AiProvider[] = [
  {
    id: 'openrouter',
    name: 'OpenRouter',
    family: 'openai',
    keyPattern: /^sk-or-[A-Za-z0-9_-]{10,}$/,
    apiEndpoint: 'https://openrouter.ai/api/v1/chat/completions',
    keyUrl: 'https://openrouter.ai/keys',
    defaultModels: [
      'google/gemma-4-31b-it:free',
      'nvidia/nemotron-3-ultra-550b-a55b:free',
      'nvidia/nemotron-3.5-super-vl:free',
      'google/gemma-4-26b-a4b-it:free',
      'nvidia/nemotron-3.5-lightning:free',
      // A different upstream from the Google/NVIDIA entries above. Rate limits
      // are per model, so an independent provider is strictly additive: when
      // every Google and NVIDIA free model returns 429, this one may still have
      // quota and the request stays free.
      'baidu/ernie-5.5-flash-preview:free',
    ],
    // Paid fallback models, tried only after every free model is unavailable.
    // Ordered cheapest-first. Prices are deliberately NOT recorded here: they
    // change without notice, and a stale number in a comment reads as a fact.
    // Check the live pricing at https://openrouter.ai/models before relying on
    // the cost of this tier — reaching it means the request is billed.
    fallbackModels: [
      'mistralai/mistral-nemo',
      'meta-llama/llama-3.1-8b-instruct',
      'mistralai/mistral-small-3.2-24b-instruct',
    ],
  },
  {
    id: 'openai',
    name: 'OpenAI',
    family: 'openai',
    // Modern keys start with `sk-` or `sk-proj-`.
    keyPattern: /^sk-[A-Za-z0-9_-]{20,}$/,
    apiEndpoint: 'https://api.openai.com/v1/chat/completions',
    keyUrl: 'https://platform.openai.com/api-keys',
    defaultModels: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'],
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    family: 'anthropic',
    // Real keys look like `sk-ant-api03-…`; the previous `anthropic-sk-`
    // pattern rejected every valid key.
    keyPattern: /^sk-ant-[A-Za-z0-9_-]{10,}$/,
    apiEndpoint: 'https://api.anthropic.com/v1/messages',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    defaultModels: ['claude-sonnet-5-5', 'claude-haiku-5-5'],
  },
  {
    id: 'google',
    name: 'Google AI (Gemini)',
    family: 'google',
    keyPattern: /^AIza[0-9A-Za-z_-]{10,}$/,
    // The model belongs in the PATH for Gemini. It was previously absent
    // entirely, so every request hit a URL with no model and 404'd.
    apiEndpoint:
      'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',
    keyUrl: 'https://aistudio.google.com/app/apikey',
    defaultModels: ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro'],
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    family: 'openai',
    // Mistral keys are plain alphanumeric; the old `mlxc_` prefix matched none.
    keyPattern: /^[A-Za-z0-9]{20,}$/,
    apiEndpoint: 'https://api.mistral.ai/v1/chat/completions',
    keyUrl: 'https://console.mistral.ai/api-keys',
    defaultModels: ['mistral-small-latest', 'mistral-medium-latest', 'mistral-large-latest'],
  },
  {
    id: 'nvidia',
    name: 'NVIDIA NIM',
    family: 'openai',
    keyPattern: /^nvapi-[A-Za-z0-9_-]{10,}$/,
    // Was `integrate.nvidia.com`, which does not resolve — the host is
    // `integrate.api.nvidia.com`.
    apiEndpoint: 'https://integrate.api.nvidia.com/v1/chat/completions',
    keyUrl: 'https://build.nvidia.com/',
    defaultModels: [
      'meta/llama-3.1-8b-instruct',
      'nvidia/llama-3.3-nemotron-super-49b-v1',
    ],
    fallbackModels: [
      'meta/llama-3.1-8b-instruct',
      'nvidia/llama-3.3-nemotron-super-49b-v1',
    ],
  },
  {
    id: 'cohere',
    name: 'Cohere',
    family: 'cohere',
    keyPattern: /^[A-Za-z0-9]{20,}$/,
    // Cohere's chat API is NOT OpenAI-shaped: the path is /v1/chat, the body
    // takes `message` (singular) rather than `messages`, and the reply is a
    // top-level `text` field. The old endpoint 404'd on every request.
    apiEndpoint: 'https://api.cohere.ai/v1/chat',
    keyUrl: 'https://dashboard.cohere.com/api-keys',
    defaultModels: ['command-a-03-2025', 'command-r-plus-08-2024'],
  },
];

/** Storage key for the BYOK provider state (never in build bundle). */
export const AI_KEY_STORAGE = 'fintrack-ai-key';

/** Returns the currently selected AI provider, defaulting to OpenRouter. */
export function getSelectedProvider(): AiProvider {
  try {
    const stored = localStorage.getItem(AI_KEY_STORAGE);
    if (stored) {
      const parsed = JSON.parse(stored);
      return AI_PROVIDERS.find((p) => p.id === parsed.providerId) ?? AI_PROVIDERS[0];
    }
  } catch {
    // fall through
  }
  return AI_PROVIDERS[0];
}

/** Persist the selected AI provider (stored in visitor's browser only). */
export function setSelectedProvider(provider: AiProvider): void {
  try {
    localStorage.setItem(AI_KEY_STORAGE, JSON.stringify({ providerId: provider.id }));
  } catch {
    // Private-mode or blocked storage: silently drop; key will fall back to configured.
  }
}

/** Get the key stored for the currently selected provider, or null. */
export function getAiKey(): string | null {
  try {
    const stored = localStorage.getItem(AI_KEY_STORAGE);
    // JSON stored as {providerId, key} — if it matches current provider, return key
    if (stored) {
      const parsed = JSON.parse(stored);
      const provider = AI_PROVIDERS.find((p) => p.id === parsed.providerId);
      if (provider && provider.keyPattern.test(parsed.key)) {
        return parsed.key;
      }
    }
  } catch {
    // Private-mode or blocked storage: fall through.
  }
  // Fall back to VITE_ env var for local development only
  const fromEnv = import.meta.env?.VITE_OPENROUTER_API_KEY;
  const trimmed = typeof fromEnv === 'string' ? fromEnv.trim() : '';
  return trimmed ? trimmed : null;
}

/** Validate that a key matches the currently selected provider's pattern. */
export function isValidAiKey(key: string): boolean {
  const provider = getSelectedProvider();
  return provider.keyPattern.test(key);
}

/** Store a key for the currently selected AI provider.
 *  Throws when the value does not match the provider's expected format.
 */
export function setAiKey(rawKey: string): void {
  const key = rawKey.trim();
  if (!key) {
    throw new Error('Enter your AI API key.');
  }
  if (!isValidAiKey(key)) {
    const provider = getSelectedProvider();
    throw new Error(
      `That does not look like a valid ${provider.name} key. ` +
        `It should start with "${provider.keyPattern.source
          .split('^')[1]?.split('$')[0] ?? 'correct format'}.`,
    );
  }
  try {
    localStorage.setItem(AI_KEY_STORAGE, JSON.stringify({ providerId: getSelectedProvider().id, key }));
  } catch {
    // Private-mode or blocked storage: silently drop.
  }
}

/** Clear the stored AI key and selected provider from localStorage. */
export function clearAiKey(): void {
  localStorage.removeItem(AI_KEY_STORAGE);
}
