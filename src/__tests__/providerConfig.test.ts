import { describe, expect, it } from 'vitest';
import { AI_PROVIDERS, getSelectedProvider } from '../lib/apiKey';
import { resolveEndpoint } from '../lib/openrouter';

/**
 * Provider configuration is data, and data rots silently.
 *
 * These pin the defects found by checking each provider against its own API
 * docs. Every one of them shipped broken:
 *   - Gemini's endpoint had NO model in the path, so every request 404'd.
 *   - Cohere was marked OpenAI-compatible, but /v1/chat/completions does not
 *     exist and the body shape is different.
 *   - NVIDIA's host (`integrate.nvidia.com`) does not resolve.
 *   - Anthropic's key pattern expected `anthropic-sk-`, which no real key uses.
 *   - Anthropic needs a browser-access header or it refuses the origin.
 *
 * A test cannot know which models a provider currently serves, but it CAN pin
 * the URL shape, the key prefix and the wire family, which is where the bugs
 * actually were.
 */
describe('AI provider configuration', () => {
  it('gives every provider a distinct id and a name', () => {
    const ids = AI_PROVIDERS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of AI_PROVIDERS) {
      expect(p.name.length).toBeGreaterThan(0);
      expect(p.defaultModels.length).toBeGreaterThan(0);
    }
  });

  it('resolves a model into the path for providers that need it', () => {
    const gemini = AI_PROVIDERS.find((p) => p.id === 'google')!;

    // The regression: the endpoint used to contain no model at all.
    expect(gemini.apiEndpoint).toContain('{model}');
    expect(resolveEndpoint(gemini, 'gemini-2.5-flash')).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
    );
    expect(resolveEndpoint(gemini, 'gemini-2.5-flash')).not.toContain('{model}');
  });

  it('url-encodes the model when substituting it into the path', () => {
    const gemini = AI_PROVIDERS.find((p) => p.id === 'google')!;
    // e.g. a tuned model id containing a slash must not break the path
    expect(resolveEndpoint(gemini, 'tunedModels/a b')).toContain('tunedModels%2Fa%20b');
  });

  it('leaves endpoints without a placeholder untouched', () => {
    const openai = AI_PROVIDERS.find((p) => p.id === 'openai')!;
    expect(resolveEndpoint(openai, 'gpt-4o-mini')).toBe(
      'https://api.openai.com/v1/chat/completions',
    );
  });

  it('marks Cohere as its own wire family, not OpenAI-compatible', () => {
    const cohere = AI_PROVIDERS.find((p) => p.id === 'cohere')!;
    expect(cohere.family).toBe('cohere');
    // The OpenAI path does not exist on Cohere's API.
    expect(cohere.apiEndpoint).not.toContain('chat/completions');
    expect(cohere.apiEndpoint).toBe('https://api.cohere.ai/v1/chat');
  });

  it('groups the OpenAI-compatible providers under one family', () => {
    for (const id of ['openrouter', 'openai', 'mistral', 'nvidia']) {
      const provider = AI_PROVIDERS.find((p) => p.id === id)!;
      expect(provider.family).toBe('openai');
    }
  });

  it('points NVIDIA at a host that actually resolves', () => {
    const nvidia = AI_PROVIDERS.find((p) => p.id === 'nvidia')!;
    expect(nvidia.apiEndpoint).toContain('integrate.api.nvidia.com');
    // The old value was missing the `.api` label.
    expect(nvidia.apiEndpoint).not.toMatch(/integrate\.nvidia\.com/);
  });

  it('accepts every provider a realistically-shaped key', () => {
    const samples: Record<string, string> = {
      openrouter: 'sk-or-v1-abcdefghijklmnop',
      openai: 'sk-proj-abcdefghijklmnopqrstuvwxyz',
      anthropic: 'sk-ant-api03-abcdefghijklmnop',
      google: 'AIzaSyA1b2C3d4E5f6G7h8I9j0KLMNOPQRSTUV',
      mistral: 'abcdefghijklmnopqrstuvwxyz123456',
      nvidia: 'nvapi-abcdefghijklmnopqrstuvwxyz',
      cohere: 'abcdefghijklmnopqrstuvwxyz123456',
    };

    for (const [id, key] of Object.entries(samples)) {
      const provider = AI_PROVIDERS.find((p) => p.id === id)!;
      expect(provider.keyPattern.test(key), `${id} rejected ${key}`).toBe(true);
    }
  });

  it('rejects values that are plainly not API keys', () => {
    for (const provider of AI_PROVIDERS) {
      expect(provider.keyPattern.test('user@example.com'), provider.id).toBe(false);
      expect(provider.keyPattern.test(''), provider.id).toBe(false);
    }
  });

  it('gives every provider a link to obtain a key', () => {
    for (const provider of AI_PROVIDERS) {
      expect(provider.keyUrl, provider.id).toMatch(/^https:\/\//);
    }
  });

  it('defaults to OpenRouter, which needs no account of its own to start', () => {
    expect(getSelectedProvider().id).toBe('openrouter');
  });
});
