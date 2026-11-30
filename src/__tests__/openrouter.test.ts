import { describe, expect, it, vi, beforeEach } from 'vitest';
import { queryOpenRouter, OpenRouterError } from '../lib/openrouter';

describe('queryOpenRouter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn();
  });

  it('throws OpenRouterError when API key is missing', async () => {
    vi.stubEnv('VITE_OPENROUTER_API_KEY', '');

    await expect(queryOpenRouter('test query', 'context')).rejects.toThrow(OpenRouterError);
    await expect(queryOpenRouter('test query', 'context')).rejects.toThrow(
      'OpenRouter API key not configured'
    );
  });

  it('throws OpenRouterError on network failure', async () => {
    vi.stubEnv('VITE_OPENROUTER_API_KEY', 'test-key');
    vi.mocked(global.fetch).mockRejectedValue(new Error('Network error'));

    await expect(queryOpenRouter('test query', 'context')).rejects.toThrow(OpenRouterError);
    await expect(queryOpenRouter('test query', 'context')).rejects.toThrow('Network error');
  });

  it('throws OpenRouterError on rate limit (429)', async () => {
    vi.stubEnv('VITE_OPENROUTER_API_KEY', 'test-key');
    vi.mocked(global.fetch).mockResolvedValue({
      ok: false,
      status: 429,
      text: () => Promise.resolve('Rate limit exceeded'),
    } as Response);

    await expect(queryOpenRouter('test query', 'context')).rejects.toThrow(OpenRouterError);
    await expect(queryOpenRouter('test query', 'context')).rejects.toThrow('Rate limit exceeded');
  });

  it('throws OpenRouterError on unauthorized (401)', async () => {
    vi.stubEnv('VITE_OPENROUTER_API_KEY', 'test-key');
    vi.mocked(global.fetch).mockResolvedValue({
      ok: false,
      status: 401,
      text: () => Promise.resolve('Invalid API key'),
    } as Response);

    await expect(queryOpenRouter('test query', 'context')).rejects.toThrow(OpenRouterError);
    await expect(queryOpenRouter('test query', 'context')).rejects.toThrow('Invalid API key');
  });

  it('returns AI response on success', async () => {
    vi.stubEnv('VITE_OPENROUTER_API_KEY', 'test-key');
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          choices: [
            {
              message: {
                content: 'Your total spending is 2300 INR',
              },
            },
          ],
        }),
    } as Response);

    const result = await queryOpenRouter('What is my total spending?', 'context here');

    expect(result).toBe('Your total spending is 2300 INR');
    expect(global.fetch).toHaveBeenCalledWith(
      'https://openrouter.ai/api/v1/chat/completions',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer test-key',
        }),
      })
    );
  });

  it('uses llama-3.1-8b-instruct:free model by default', async () => {
    vi.stubEnv('VITE_OPENROUTER_API_KEY', 'test-key');
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          choices: [{ message: { content: 'response' } }],
        }),
    } as Response);

    await queryOpenRouter('query', 'context');

    expect(global.fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        body: expect.stringContaining('meta-llama/llama-3.1-8b-instruct:free'),
      })
    );
  });

  it('includes expense context in request body', async () => {
    vi.stubEnv('VITE_OPENROUTER_API_KEY', 'test-key');
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          choices: [{ message: { content: 'response' } }],
        }),
    } as Response);

    const context = 'Total expenses: 5\nGrand total: 2300 INR';
    await queryOpenRouter('What is my total?', context);

    const callArgs = vi.mocked(global.fetch).mock.calls[0];
    const body = JSON.parse(callArgs[1]?.body as string);

    expect(body.messages).toHaveLength(2);
    expect(body.messages[0].role).toBe('system');
    expect(body.messages[0].content).toContain(context);
    expect(body.messages[1].role).toBe('user');
    expect(body.messages[1].content).toBe('What is my total?');
  });

  it('throws OpenRouterError when response has no choices', async () => {
    vi.stubEnv('VITE_OPENROUTER_API_KEY', 'test-key');
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ choices: [] }),
    } as Response);

    await expect(queryOpenRouter('query', 'context')).rejects.toThrow(OpenRouterError);
    await expect(queryOpenRouter('query', 'context')).rejects.toThrow('No response from AI');
  });
});
