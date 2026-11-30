import { getOpenRouterKey } from './apiKey';

/**
 * Custom error class for OpenRouter API errors.
 * `status` is the HTTP status when the provider rejected the request, and is
 * left undefined for transport/model-availability failures.
 */
export class OpenRouterError extends Error {
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'OpenRouterError';
    this.status = status;
  }
}

/**
 * Map an HTTP failure onto a user-facing message.
 *
 * The raw provider body is deliberately never surfaced: OpenRouter replies to a
 * rejected key with a terse `{"error":{"message":"Missing Authentication header"}}`
 * that tells a user nothing about what to fix.
 */
function friendlyError(status: number): OpenRouterError {
  if (status === 401 || status === 403) {
    return new OpenRouterError(
      'OpenRouter rejected your API key. Check the key saved in Settings — it must start ' +
        'with "sk-or-" and still be active at openrouter.ai/keys.',
      status,
    );
  }
  if (status === 429) {
    return new OpenRouterError('Rate limit exceeded. Please wait a moment and try again.', status);
  }
  if (status === 402) {
    return new OpenRouterError(
      'This OpenRouter account has insufficient credits for the requested model.',
      status,
    );
  }
  return new OpenRouterError(
    `OpenRouter request failed (HTTP ${status}). Please try again later.`,
    status,
  );
}

// Tier 1 — best available free models, tried in order of capability.
//
// OpenRouter retires model ids without notice, so keep this list verified
// against https://openrouter.ai/api/v1/models. If every entry here fails we
// fall through to LOW_COST_MODELS, which bills the account.
const FREE_MODELS = [
  'google/gemma-4-31b-it:free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'nvidia/nemotron-3.5-super-vl:free',
  'google/gemma-4-26b-a4b-it:free',
  'nvidia/nemotron-3.5-lightning:free',
];

// Tier 2 — cheapest models that stay reliable, tried in ascending price.
// Only reached when every free model is unavailable (retired, or rate limited).
// Prices are USD per 1M tokens, verified against the OpenRouter models endpoint.
const LOW_COST_MODELS = [
  'mistralai/mistral-nemo', // $0.029 in / $0.030 out
  'meta-llama/llama-3.1-8b-instruct', // $0.050 in / $0.080 out
  'mistralai/mistral-small-3.2-24b-instruct', // $0.075 in / $0.200 out, 256k ctx
];

/**
 * Try to query OpenRouter with a list of models, falling back to the next if one fails
 */
async function tryModels(
  models: string[],
  query: string,
  context: string,
  apiKey: string,
): Promise<{ response: Response; model: string }> {
  let lastError: Error | null = null;

  for (const model of models) {
    try {
      const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: 'system',
              content: `You are a helpful financial assistant. Use the following expense data to answer the user's questions. Be concise and accurate.\n\nExpense Data:\n${context}`,
            },
            {
              role: 'user',
              content: query,
            },
          ],
        }),
      });

      if (response.ok) {
        return { response, model };
      }

      // Retry the next model when this one is retired (404), transiently rate
      // limited (429 — limits are per model, so a sibling may still be free), or
      // the provider is briefly failing (5xx).
      //
      // Everything else is a request-level failure — a rejected key or an empty
      // balance fails identically for every model — so retrying only delays the
      // same error and, worse, can start billing.
      if (response.status === 404 || response.status === 429 || response.status >= 500) {
        lastError = friendlyError(response.status);
        continue;
      }

      throw friendlyError(response.status);
    } catch (err) {
      // An HTTP failure is terminal. A transport error is not, so fall through
      // to the next model.
      if (err instanceof OpenRouterError) {
        throw err;
      }
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }

  throw lastError instanceof OpenRouterError
    ? lastError
    : new OpenRouterError(
        lastError?.message || 'No available models found. Please try again later.',
      );
}

/**
 * Query the OpenRouter API with a user question and expense context
 * @param query - The user's question about their expenses
 * @param context - The expense context built from the ledger
 * @returns The AI's response text
 */
export async function queryOpenRouter(query: string, context: string): Promise<string> {
  // The visitor's own key when they have supplied one, else a locally
  // configured one. Never read straight from import.meta.env: on a static
  // deployment that value is baked into the public bundle.
  const apiKey = getOpenRouterKey();

  if (!apiKey) {
    throw new OpenRouterError(
      'No OpenRouter API key yet. Add your own key in Settings to use the assistant.',
    );
  }

  let response: Response;
  let usedModel: string;

  try {
    // Try free models first
    const result = await tryModels(FREE_MODELS, query, context, apiKey);
    response = result.response;
    usedModel = result.model;
  } catch (err) {
    // Only fall back to paid models when the free ones were merely unavailable.
    // A rejected key or an empty balance fails the same way for every model, so
    // retrying the paid list just delays an identical error.
    if (err instanceof OpenRouterError && err.status && ![404, 429].includes(err.status) && err.status < 500) {
      throw err;
    }

    const result = await tryModels(LOW_COST_MODELS, query, context, apiKey);
    response = result.response;
    usedModel = result.model;
  }

  const data = await response.json();

  if (!data.choices || data.choices.length === 0) {
    throw new OpenRouterError('No response from AI model');
  }

  return data.choices[0].message.content;
}
