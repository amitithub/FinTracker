/**
 * Custom error class for OpenRouter API errors
 */
export class OpenRouterError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OpenRouterError';
  }
}

// Free models from OpenRouter (tried in order)
const FREE_MODELS = [
  'meta-llama/llama-3.1-8b-instruct:free',
  'google/gemma-2-9b-it:free',
  'mistralai/mistral-7b-instruct:free',
];

// Low-cost fallback models (if all free models fail)
const LOW_COST_MODELS = [
  'meta-llama/llama-3.1-8b-instruct',
  'google/gemma-2-9b-it',
  'mistralai/mistral-7b-instruct',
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

      // If it's a 404 (model not available), try the next model
      if (response.status === 404) {
        continue;
      }

      // For other errors, throw immediately
      const errorText = await response.text();
      throw new OpenRouterError(`OpenRouter API error: ${errorText}`);
    } catch (err) {
      // Store the error and try the next model
      lastError = err instanceof Error ? err : new Error(String(err));

      // If it's not an OpenRouterError, it's a network error - try next model
      if (!(err instanceof OpenRouterError)) {
        continue;
      }
      throw err;
    }
  }

  // If all models failed, wrap the last error in OpenRouterError
  if (lastError) {
    if (lastError instanceof OpenRouterError) {
      throw lastError;
    }
    throw new OpenRouterError(lastError.message);
  }

  throw new OpenRouterError('No available models found. Please try again later.');
}

/**
 * Query the OpenRouter API with a user question and expense context
 * @param query - The user's question about their expenses
 * @param context - The expense context built from the ledger
 * @returns The AI's response text
 */
export async function queryOpenRouter(query: string, context: string): Promise<string> {
  const apiKey = import.meta.env.VITE_OPENROUTER_API_KEY;

  if (!apiKey) {
    throw new OpenRouterError('OpenRouter API key not configured. Please add VITE_OPENROUTER_API_KEY to your .env file.');
  }

  let response: Response;
  let usedModel: string;

  try {
    // Try free models first
    const result = await tryModels(FREE_MODELS, query, context, apiKey);
    response = result.response;
    usedModel = result.model;
  } catch (err) {
    // If all free models fail, try low-cost models
    try {
      const result = await tryModels(LOW_COST_MODELS, query, context, apiKey);
      response = result.response;
      usedModel = result.model;
    } catch (fallbackErr) {
      throw fallbackErr;
    }
  }

  if (!response.ok) {
    const errorText = await response.text();

    if (response.status === 429) {
      throw new OpenRouterError('Rate limit exceeded. Please wait a moment and try again.');
    }

    if (response.status === 401) {
      throw new OpenRouterError('Invalid API key. Please check your OpenRouter API key configuration.');
    }

    throw new OpenRouterError(`OpenRouter API error: ${errorText}`);
  }

  const data = await response.json();

  if (!data.choices || data.choices.length === 0) {
    throw new OpenRouterError('No response from AI model');
  }

  return data.choices[0].message.content;
}
