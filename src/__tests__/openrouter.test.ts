import { describe, expect, it, vi, beforeEach } from 'vitest';
import { queryOpenRouter, OpenRouterError } from '../lib/openrouter';

describe('queryOpenRouter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn();
    // Vitest loads .env; a developer's real key must not leak into these tests.
    vi.stubEnv('VITE_OPENROUTER_API_KEY', '');
    localStorage.clear();
  });

  it('throws OpenRouterError when API key is missing', async () => {
    vi.stubEnv('VITE_OPENROUTER_API_KEY', '');
    localStorage.clear();

    const err = (await queryOpenRouter('test query', 'context').catch((e) => e)) as Error;

    expect(err).toBeInstanceOf(OpenRouterError);
    // The message must point at Settings, which is where a key is now supplied.
    expect(err.message).toMatch(/settings/i);
  });

  it('throws OpenRouterError on network failure', async () => {
    vi.stubEnv('VITE_OPENROUTER_API_KEY', 'test-key');
    vi.mocked(global.fetch).mockRejectedValue(new Error('Network error'));

    await expect(queryOpenRouter('test query', 'context')).rejects.toThrow(OpenRouterError);
    await expect(queryOpenRouter('test query', 'context')).rejects.toThrow('Network error');
  });

  it('throws OpenRouterError on rate limit (429) without leaking the raw body', async () => {
    vi.stubEnv('VITE_OPENROUTER_API_KEY', 'test-key');
    vi.mocked(global.fetch).mockResolvedValue({
      ok: false,
      status: 429,
      text: () => Promise.resolve('{"error":{"message":"Rate limit exceeded","code":429}}'),
    } as Response);

    const err = (await queryOpenRouter('test query', 'context').catch((e) => e)) as Error;

    expect(err).toBeInstanceOf(OpenRouterError);
    expect(err.message).toMatch(/rate limit/i);
    expect(err.message).not.toContain('{"error"');
  });

  it('throws OpenRouterError on unauthorized (401) with an actionable message', async () => {
    vi.stubEnv('VITE_OPENROUTER_API_KEY', 'placeholder-not-a-real-key');
    vi.mocked(global.fetch).mockResolvedValue({
      ok: false,
      status: 401,
      // The real body OpenRouter returns for a non "sk-or-..." key.
      text: () =>
        Promise.resolve('{"error":{"message":"Missing Authentication header","code":401}}'),
    } as Response);

    const err = (await queryOpenRouter('test query', 'context').catch((e) => e)) as Error;

    expect(err).toBeInstanceOf(OpenRouterError);
    expect(err.message).toMatch(/api key/i);
    // The user supplies the key, so the message must point at Settings — not at
    // .env or GitHub secrets, which is where it used to be configured.
    expect(err.message).toMatch(/settings/i);
    expect(err.message).not.toMatch(/\.env|github/i);
    // The raw provider body must never reach the user.
    expect(err.message).not.toContain('Missing Authentication header');
  });

  it('does not retry every model when the API key is rejected', async () => {
    vi.stubEnv('VITE_OPENROUTER_API_KEY', 'placeholder-not-a-real-key');
    vi.mocked(global.fetch).mockResolvedValue({
      ok: false,
      status: 401,
      text: () => Promise.resolve('{"error":{"message":"Missing Authentication header","code":401}}'),
    } as Response);

    await queryOpenRouter('test query', 'context').catch(() => {});

    // A rejected key fails identically for every model, so falling through the
    // free + paid model lists just burns time before showing the same error.
    expect(global.fetch).toHaveBeenCalledTimes(1);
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

  it('prefers a free model and never silently spends on a paid one', async () => {
    vi.stubEnv('VITE_OPENROUTER_API_KEY', 'test-key');
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          choices: [{ message: { content: 'response' } }],
        }),
    } as Response);

    await queryOpenRouter('query', 'context');

    const firstBody = JSON.parse(vi.mocked(global.fetch).mock.calls[0][1]?.body as string);

    // The default model must be a :free one. Pointing the first choice at a paid
    // model quietly bills the user on every question.
    expect(firstBody.model).toMatch(/:free$/);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('falls back to a paid model only after every free model is unavailable', async () => {
    vi.stubEnv('VITE_OPENROUTER_API_KEY', 'test-key');
    // Keyed off the requested model rather than a call count, so editing the
    // model lists doesn't silently turn this into a different test.
    vi.mocked(global.fetch).mockImplementation((_url, init) => {
      const model = JSON.parse((init?.body as string) ?? '{}').model ?? '';
      if (/:free$/.test(model)) {
        return Promise.resolve({ ok: false, status: 404, text: () => Promise.resolve('') } as Response);
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ choices: [{ message: { content: 'paid response' } }] }),
      } as Response);
    });

    const result = await queryOpenRouter('query', 'context');

    expect(result).toBe('paid response');
    const calledModels = vi
      .mocked(global.fetch)
      .mock.calls.map(([, init]) => JSON.parse((init?.body as string) ?? '{}').model as string);
    // Every free model must be exhausted before any paid one is touched.
    expect(calledModels.filter((m) => /:free$/.test(m)).length).toBeGreaterThan(0);
    expect(calledModels.slice(0, -1).every((m) => /:free$/.test(m))).toBe(true);
    expect(calledModels[calledModels.length - 1]).not.toMatch(/:free$/);
  });

  it('tries the next free model when one is rate limited, without spending', async () => {
    vi.stubEnv('VITE_OPENROUTER_API_KEY', 'test-key');
    vi.mocked(global.fetch).mockImplementation((_url, init) => {
      const model = JSON.parse((init?.body as string) ?? '{}').model ?? '';
      if (model === 'google/gemma-4-31b-it:free') {
        return Promise.resolve({
          ok: false,
          status: 429,
          text: () => Promise.resolve('{"error":{"message":"rate limited","code":429}}'),
        } as Response);
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ choices: [{ message: { content: 'free response' } }] }),
      } as Response);
    });

    const result = await queryOpenRouter('query', 'context');

    expect(result).toBe('free response');
    const calledModels = vi
      .mocked(global.fetch)
      .mock.calls.map(([, init]) => JSON.parse((init?.body as string) ?? '{}').model as string);
    // A per-model rate limit must not push the request onto a paid model.
    expect(calledModels.every((m) => /:free$/.test(m))).toBe(true);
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
