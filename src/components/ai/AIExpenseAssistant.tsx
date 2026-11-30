import React, { useState, FormEvent } from 'react';
import { Sparkles } from 'lucide-react';
import { useLedger } from '../../contexts/LedgerContext';
import { buildExpenseContext } from '../../lib/aiContextBuilder';
import { queryOpenRouter } from '../../lib/openrouter';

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

  const isEmpty = expenses.length === 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!input.trim() || loading || isEmpty) return;

    const userMessage = input.trim();
    setInput('');

    setMessages((prev) => [...prev, { role: 'user', content: userMessage }]);
    setLoading(true);

    try {
      const context = buildExpenseContext(expenses);
      const response = await queryOpenRouter(userMessage, context);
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
      </form>
    </div>
  );
}
