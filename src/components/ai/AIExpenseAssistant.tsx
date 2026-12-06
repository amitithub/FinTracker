import React, { useEffect, useState, FormEvent } from 'react';
import { KeyRound, Sparkles, Settings, ChevronDown, Check } from 'lucide-react';
import { useLedger } from '../../contexts/LedgerContext';
import { buildExpenseContext } from '../../lib/aiContextBuilder';
import { queryAiAssistant } from '../../lib/openrouter';
import { getAiKey, getSelectedProvider, setSelectedProvider, setAiKey, AI_PROVIDERS } from '../../lib/apiKey';

interface Message {
  role: 'user' | 'assistant' | 'error';
  content: string;
}

// Keep this list short: each prompt is a tall tap target, and on a phone the
// empty state shares the panel with the composer. Too many prompts push the
// input + Send button below the fold.
const EXAMPLE_QUESTIONS = [
  'What are my top spending categories?',
  'How much did I spend this month?',
];

export function AIExpenseAssistant() {
  const { expenses } = useLedger();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  // Multi-provider BYOK state
  const [selectedProvider, setSelectedProviderState] = useState(() => getSelectedProvider());
  const [hasKey, setHasKey] = useState(() => getAiKey() !== null);
  const [keyInput, setKeyInput] = useState('');
  const [keyError, setKeyError] = useState<string | null>(null);
  const [keyStatus, setKeyStatus] = useState<'checking' | 'success' | 'error' | null>(null);
  const [showProviderSelect, setShowProviderSelect] = useState(false);

  const isEmpty = expenses.length === 0;

  // Keep provider selection in sync with storage (e.g., if changed in Settings)
  useEffect(() => {
    const provider = getSelectedProvider();
    setSelectedProviderState(provider);
    setHasKey(getAiKey() !== null);
  }, []);

  const handleProviderChange = (provider: typeof AI_PROVIDERS[0]) => {
    setSelectedProvider(provider);
    setSelectedProviderState(provider);
    setHasKey(getAiKey() !== null);
    setShowProviderSelect(false);
    setKeyInput('');
    setKeyError(null);
  };

  const handleSaveKey = async (e: FormEvent) => {
    e.preventDefault();
    try {
      setAiKey(keyInput);
      setKeyInput('');
      setKeyError(null);
      setHasKey(true);
      // Test the key by listing models (validates connectivity without spending)
      await testConnection(keyInput);
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : 'Could not save that key.');
    }
  };

  const testConnection = async (apiKey: string): Promise<void> => {
    setKeyStatus('checking');
    try {
      const provider = getSelectedProvider();
      // Lightweight check: fetch models list from OpenRouter (key-agnostic) or
      // send a minimal chat request to validate the key against the provider.
      if (provider.id === 'openrouter') {
        const response = await fetch('https://openrouter.ai/api/v1/models', {
          headers: { Authorization: `Bearer ${apiKey}` },
        });
        if (!response.ok) throw new Error(`Key rejected (HTTP ${response.status})`);
      } else {
        // For non-OpenRouter providers, send a minimal chat request.
        const context = buildExpenseContext(expenses);
        await queryAiAssistant('Hello', context);
      }
      setKeyStatus('success');
    } catch (err) {
      setKeyStatus('error');
      setKeyError(
        err instanceof Error ? err.message : 'Connection failed — check your key and try again.',
      );
      throw err;
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!input.trim() || loading || isEmpty) return;

    const userMessage = input.trim();
    setInput('');

    setMessages((prev) => [...prev, { role: 'user', content: userMessage }]);
    setLoading(true);

    try {
      const context = buildExpenseContext(expenses);
      const response = await queryAiAssistant(userMessage, context);
      setMessages((prev) => [...prev, { role: 'assistant', content: response }]);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to get response';
      setMessages((prev) => [...prev, { role: 'error', content: errorMessage }]);
    } finally {
      setLoading(false);
    }
  };

  const handleExampleClick = (question: string) => {
    setInput(question);
  };

  // No key available — show provider selector + key entry
  if (!hasKey) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-6 text-center overflow-y-auto">
        <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center mb-4 shrink-0">
          <KeyRound className="w-8 h-8 text-white" />
        </div>
        <div className="text-lg font-semibold text-slate-900 dark:text-slate-100 mb-2">
          Add your AI API key
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-400 mb-5 max-w-md">
          FinTrack runs entirely in your browser, so it has no server to keep a key on. Your key is
          stored only in this browser and is never sent anywhere except the AI provider you choose.
        </p>

        {/* Provider Selector */}
        <div className="w-full max-w-md text-left mb-4">
          <label
            htmlFor="ai-provider"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
          >
            AI Provider
          </label>
          <div className="relative">
            <select
              id="ai-provider"
              value={selectedProvider.id}
              onChange={(e) => {
                const provider = AI_PROVIDERS.find((p) => p.id === e.target.value)!;
                handleProviderChange(provider);
              }}
              className="w-full px-4 py-2.5 rounded-xl border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 appearance-none focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent pr-10"
            >
              {AI_PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Selected: {selectedProvider.name}
          </p>
        </div>

        {/* Key Input Form */}
        <form onSubmit={handleSaveKey} className="w-full max-w-md text-left">
          <label
            htmlFor="ai-key"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
          >
            {selectedProvider.name} API key
          </label>
          <input
            id="ai-key"
            type="password"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            placeholder={selectedProvider.name === 'OpenRouter' ? 'sk-or-v1-...' : 'Paste your API key...'}
            autoComplete="off"
            className="w-full px-4 py-2.5 rounded-xl border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          />
          {keyError && (
            <p role="alert" className="mt-2 text-xs text-rose-600 dark:text-rose-400">
              {keyError}
            </p>
          )}
          <button
            type="submit"
            className="mt-3 w-full px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
          >
            Save key
          </button>

          {/* Connection status feedback */}
          {keyStatus === 'checking' && (
            <p className="mt-2 text-xs text-blue-600 dark:text-blue-400">Checking key…</p>
          )}
          {keyStatus === 'success' && (
            <p className="mt-2 text-xs text-green-600 dark:text-green-400">
              ✓ Key connected successfully
            </p>
          )}
          {keyStatus === 'error' && (
            <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">
              Connection failed — check your key and try again
            </p>
          )}
        </form>

        <p className="mt-4 text-xs text-slate-500 dark:text-slate-400 max-w-md">
          Get a key from your provider&apos;s dashboard. FinTrack stores it only in this browser.
        </p>
      </div>
    );
  }

  if (isEmpty) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-8 text-center">
        <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center mb-4">
          <Sparkles className="w-10 h-10 text-white" />
        </div>
        <div className="text-xl font-semibold text-slate-700 dark:text-slate-300 mb-2">
          No expenses recorded
        </div>
        <div className="text-base text-slate-500 dark:text-slate-400">
          Add some expenses first, then ask me anything about your spending!
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900">
      {/* Chat Messages */}
      <div
        role="log"
        aria-label="Chat messages"
        aria-live="polite"
        className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4"
      >
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center py-12">
            {/* Large AI Icon */}
            <div className="w-24 h-24 rounded-3xl bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center mb-6 shadow-lg">
              <Sparkles className="w-12 h-12 text-white" />
            </div>

            {/* Welcome Message */}
            <div className="text-center mb-8">
              <div className="text-2xl font-semibold text-slate-900 dark:text-slate-100 mb-2">
                I am your Fintrack AI assistant
              </div>
              <div className="text-lg text-slate-600 dark:text-slate-400">
                How can I help you today?
              </div>
            </div>

            {/* Example Questions */}
            <div className="w-full max-w-2xl space-y-3">
              <div className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-3">
                Try asking:
              </div>
              {EXAMPLE_QUESTIONS.map((question, idx) => (
                <button
                  key={idx}
                  onClick={() => handleExampleClick(question)}
                  className="w-full text-left px-5 py-4 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-blue-500 dark:hover:border-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/20 transition-all text-base text-slate-700 dark:text-slate-300 font-medium"
                >
                  {question}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg, idx) => (
          <div
            key={idx}
            className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            {msg.role === 'assistant' && (
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center mr-3 shrink-0">
                <Sparkles className="w-5 h-5 text-white" />
              </div>
            )}
            <div
              className={`max-w-[75%] rounded-2xl px-5 py-3 text-base ${
                msg.role === 'user'
                  ? 'bg-blue-600 text-white'
                  : msg.role === 'error'
                  ? 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 border-2 border-red-200 dark:border-red-800'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
              }`}
            >
              {msg.content}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex justify-start">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center mr-3 shrink-0">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 rounded-2xl px-5 py-3">
              <span className="inline-flex items-center gap-1">
                <span className="animate-pulse">●</span>
                <span className="animate-pulse delay-75">●</span>
                <span className="animate-pulse delay-150">●</span>
                <span className="ml-2 text-base">Thinking...</span>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Input Form */}
      <form onSubmit={handleSubmit} className="border-t border-slate-200 dark:border-slate-800 p-6">
        <div className="flex flex-col gap-3">
          {/* Provider indicator (small, non-intrusive) */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Using {selectedProvider.name}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowProviderSelect(!showProviderSelect)}
              className="text-xs text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
              aria-label="Change AI provider"
            >
              <Settings className="w-3.5 h-3.5" />
              Change provider
            </button>
          </div>

          {/* Inline provider selector dropdown */}
          {showProviderSelect && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2 space-y-1">
              {AI_PROVIDERS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleProviderChange(p)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                    selectedProvider.id === p.id
                      ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {selectedProvider.id === p.id && <Check className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
                    <span>{p.name}</span>
                  </div>
                </button>
              ))}
            </div>
          )}

          <div className="flex gap-3">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about your expenses..."
              disabled={loading || isEmpty}
              className="flex-1 px-5 py-3 rounded-xl border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-base text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:opacity-50 disabled:cursor-not-allowed"
            />
            <button
              type="submit"
              disabled={loading || isEmpty || !input.trim()}
              className="px-8 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-base font-semibold disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              Send
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
