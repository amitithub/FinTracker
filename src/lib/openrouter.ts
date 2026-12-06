import {
  AiProvider,
  AI_PROVIDERS,
  getAiKey,
  getSelectedProvider,
} from './apiKey';

/**
 * Custom error class for AI provider errors.
 * `status` is the HTTP status when the provider rejected the request, and is
 * left undefined for transport/model-availability failures.
 */
export class AiError extends Error {
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'AiError';
    this.status = status;
  }
}

/**
 * Map an HTTP failure onto a user-facing message.
 * The raw provider body is deliberately never surfaced.
 */
function friendlyError(status: number): AiError {
  if (status === 401 || status === 403) {
    return new AiError(
      'Your AI API key was rejected. Check the key saved in Settings — it must be active and valid for the selected provider.',
      status,
    );
  }
  if (status === 429) {
    return new AiError('Rate limit exceeded. Please wait a moment and try again.', status);
  }
  if (status === 402) {
    return new AiError(
      'This AI account has insufficient credits for the requested model.',
      status,
    );
  }
  return new AiError(
    `AI request failed (HTTP ${status}). Please try again later.`,
    status,
  );
}

/**
 * Build the system prompt instructing the model to respond with structured formatting.
 * Included in every AI request to encourage bullet points / numbered lists.
 */
function buildSystemPrompt(): string {
  return `You are a helpful financial assistant. Use the following expense data to answer the user's questions.
Be concise and accurate.
Format your response using either:
- Markdown bullet points (starting with -, *, or •), OR
- Numbered lists (1., 2., 3., etc.)

Expense Data:`;
}

/** Resolve the chat endpoint, substituting the model into the path if needed. */
export function resolveEndpoint(provider: AiProvider, model: string): string {
  return provider.apiEndpoint.replace('{model}', encodeURIComponent(model));
}

/**
 * Build the request body for a provider.
 *
 * Keyed on the wire FORMAT (`family`), not the provider id: several providers
 * share OpenAI's schema, while Gemini and Cohere share it with nobody. Switching
 * on id meant a new OpenAI-compatible provider silently fell through to a
 * default that happened to be right, and Cohere was wrongly assumed compatible.
 */
function buildRequestBody(
  provider: AiProvider,
  model: string,
  context: string,
  query: string,
): unknown {
  const messages = [
    { role: 'system', content: buildSystemPrompt() + '\n\n' + context },
    { role: 'user', content: query },
  ];

  switch (provider.family) {
    case 'anthropic':
      return {
        model,
        system: buildSystemPrompt() + '\n\n' + context,
        messages: messages.slice(1),
        max_tokens: 1000,
      };

    case 'google':
      return {
        contents: [
          {
            role: 'user',
            parts: [{ text: buildSystemPrompt() + '\n\n' + context + '\n\nUser: ' + query }],
          },
        ],
        generationConfig: { maxOutputTokens: 1000 },
      };

    case 'cohere':
      // Cohere takes a single `message`, not a messages array. The system
      // prompt goes in `preamble` (its equivalent of a system role).
      return {
        model,
        message: query,
        preamble: buildSystemPrompt() + '\n\n' + context,
        max_tokens: 1000,
      };

    case 'openai':
    default:
      return { model, messages };
  }
}

/**
 * Extract the assistant's reply from a provider-specific response body.
 * Every branch returns a non-empty string or throws — never a silent undefined.
 */
function extractResponseText(provider: AiProvider, body: any): string {
  const missing = () => {
    throw new AiError(
      `${provider.name} returned no text for this request. The account may lack access to the selected model.`,
    );
  };

  switch (provider.family) {
    case 'anthropic': {
      const text = body?.content?.find?.((c: any) => c?.type === 'text')?.text;
      return typeof text === 'string' ? text : missing();
    }
    case 'google': {
      const text = body?.candidates?.[0]?.content?.parts?.[0]?.text;
      return typeof text === 'string' ? text : missing();
    }
    case 'cohere': {
      // Cohere's chat API returns a top-level `text`.
      const text = body?.text;
      return typeof text === 'string' ? text : missing();
    }
    case 'openai':
    default: {
      const text = body?.choices?.[0]?.message?.content;
      return typeof text === 'string' ? text : missing();
    }
  }
}

/**
 * Headers for a provider.
 *
 * Anthropic requires `anthropic-dangerous-direct-browser-access` for a request
 * to succeed from a page — without it the API rejects the browser origin, so
 * every Anthropic call failed regardless of key.
 */
function providerHeaders(provider: AiProvider, apiKey: string): Record<string, string> {
  switch (provider.family) {
    case 'anthropic':
      return {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
        'content-type': 'application/json',
      };
    case 'google':
      return {
        'x-goog-api-key': apiKey,
        'content-type': 'application/json',
      };
    default:
      return {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      };
  }
}

/**
 * Query the AI API with a user question and expense context.
 * Supports multiple AI providers selected via the BYOK Settings modal.
 * @param query - The user's question about their expenses
 * @param context - The expense context built from the ledger
 * @returns The AI's response text
 */
export async function queryAiAssistant(query: string, context: string): Promise<string> {
  const apiKey = getAiKey();
  const provider = getSelectedProvider();

  if (!apiKey) {
    throw new AiError(
      'No AI API key yet. Add your own key in Settings to use the assistant.',
    );
  }

  // Collect all models: default models first, then provider-specific fallback models
  const allModels = provider.id === 'openrouter'
    ? [...provider.defaultModels, ...(provider.fallbackModels || [])]
    : [...provider.defaultModels];
  let lastError: Error | null = null;
  // Try each model in order of preference
  for (const model of allModels) {
    try {
      const response = await fetch(resolveEndpoint(provider, model), {
        method: 'POST',
        headers: providerHeaders(provider, apiKey),
        body: JSON.stringify(buildRequestBody(provider, model, context, query)),
      });

      if (response.ok) {
        const data = await response.json();
        return extractResponseText(provider, data);
      }

      // Transient failures — retry next model
      if (response.status === 404 || response.status === 429 || response.status >= 500) {
        lastError = friendlyError(response.status);
        continue;
      }

      throw friendlyError(response.status);
    } catch (err) {
      if (err instanceof AiError) {
        throw err;
      }
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }

  // All models failed — throw the last error
  throw lastError instanceof AiError ? lastError : new AiError(lastError?.message || 'No available models found.');
}

/**
 * Query OpenRouter with backward-compatible signature.
 * Kept for existing imports; new code should use queryAiAssistant.
 * @deprecated Use queryAiAssistant instead for multi-provider support
 */
export async function queryOpenRouter(query: string, context: string): Promise<string> {
  const openrouter = AI_PROVIDERS.find((p) => p.id === 'openrouter')!;
  const apiKey = getAiKey();

  if (!apiKey) {
    throw new AiError(
      'No AI API key yet. Add your own key in Settings to use the assistant.',
    );
  }

  let data: any;
  let lastError: Error | null = null;

  // Free tier first, then paid tier fallback
  const freeModels = openrouter.defaultModels.filter((m) => /:free$/.test(m));
  const paidModels = openrouter.defaultModels.filter((m) => !/:free$/.test(m));
  const models = [...freeModels, ...paidModels];

  for (const model of models) {
    try {
      const response = await fetch(openrouter.apiEndpoint, {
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
        data = await response.json();
        return data.choices?.[0]?.message?.content || 'No response from AI model';
      }

      if (response.status === 404 || response.status === 429 || response.status >= 500) {
        lastError = friendlyError(response.status);
        continue;
      }

      throw friendlyError(response.status);
    } catch (err) {
      if (err instanceof AiError) {
        throw err;
      }
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }

  throw lastError instanceof AiError ? lastError : new AiError(lastError?.message || 'No available OpenRouter models found.');
}
