import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AIExpenseAssistant } from '../components/ai/AIExpenseAssistant';
import { useLedger } from '../contexts/LedgerContext';
import { buildExpenseContext } from '../lib/aiContextBuilder';
import { queryAiAssistant } from '../lib/openrouter';
import { Expense } from '../types/expense';

vi.mock('../contexts/LedgerContext');
vi.mock('../lib/openrouter');
vi.mock('../lib/aiContextBuilder');

const mockUseLedger = vi.mocked(useLedger);
const mockBuildExpenseContext = vi.mocked(buildExpenseContext);
const mockQueryAiAssistant = vi.mocked(queryAiAssistant);

const mockExpenses: Expense[] = [
  {
    id: 'exp_1',
    ownerId: 'user_1',
    title: 'Lunch',
    amount: 200,
    currency: 'INR',
    exchangeRate: 1,
    convertedAmount: 200,
    category: 'Food & Dining',
    date: '2024-01-10',
    monthKey: '2024-01',
    notes: '',
  },
];

describe('AIExpenseAssistant', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseLedger.mockReturnValue({
      expenses: mockExpenses,
    } as any);
    mockBuildExpenseContext.mockReturnValue('Mocked context');
    // Vitest loads .env, so a developer's real key would otherwise leak into the
    // tests and defeat the key gate. Pin it empty and supply a key explicitly.
    vi.stubEnv('VITE_OPENROUTER_API_KEY', '');
    localStorage.setItem('fintrack-openrouter-key', 'sk-or-v1-testtesttest');
    // Set up multi-provider BYOK state for tests
    localStorage.setItem('fintrack-ai-key', JSON.stringify({
      providerId: 'openrouter',
      key: 'sk-or-v1-testtesttest',
    }));
  });

  it('renders the chat input and welcome message', () => {
    render(<AIExpenseAssistant />);

    expect(screen.getByPlaceholderText(/ask about your expenses/i)).toBeInTheDocument();
    expect(screen.getByText(/how can i help you today/i)).toBeInTheDocument();
  });

  it('offers exactly two example prompts so the composer stays in view', () => {
    render(<AIExpenseAssistant />);

    // The empty state must stay short enough that the input + Send button are
    // never pushed out of the panel on a phone. Four stacked prompts (~56px
    // each) overflowed the mobile panel and clipped the composer.
    expect(screen.getByText(/try asking/i)).toBeInTheDocument();
    expect(
      screen.getAllByRole('button', { name: /^(what|how|show)\b/i }),
    ).toHaveLength(2);
  });

  it('keeps the composer outside the scrollable transcript so Send is always reachable', () => {
    render(<AIExpenseAssistant />);

    const transcript = screen.getByRole('log', { name: /chat messages/i });
    const form = screen.getByPlaceholderText(/ask about your expenses/i).closest('form')!;

    // The transcript must be allowed to shrink (min-h-0) and the composer must
    // live outside it, otherwise the panel's overflow-hidden clips the form.
    expect(transcript.className).toContain('min-h-0');
    expect(transcript.contains(form)).toBe(false);
  });

  it('asks the visitor for their own key when none is available', () => {
    localStorage.clear();

    render(<AIExpenseAssistant />);

    // When localStorage is cleared but fintrack-ai-key is set, the UI checks
    // getAiKey() which falls back to VITE_OPENROUTER_API_KEY (which is stubbed '').
    // Since that's empty, the key prompt should show.
    expect(screen.getByLabelText(/openrouter api key/i)).toBeInTheDocument();
    // The composer must not be reachable until a key exists.
    expect(screen.queryByPlaceholderText(/ask about your expenses/i)).not.toBeInTheDocument();
  });

  it('stores the key the visitor supplies and reveals the composer', async () => {
    localStorage.clear();

    render(<AIExpenseAssistant />);

    fireEvent.change(screen.getByLabelText(/openrouter api key/i), {
      target: { value: 'sk-or-v1-abcdefghijklmnop' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save key/i }));

    expect(await screen.findByPlaceholderText(/ask about your expenses/i)).toBeInTheDocument();
    // Verify the key was stored as JSON with providerId
    const stored = localStorage.getItem('fintrack-ai-key');
    expect(stored).toBeTruthy();
    const parsed = JSON.parse(stored!);
    expect(parsed.providerId).toBe('openrouter');
  });

  it('rejects a value that is not an OpenRouter key without storing it', () => {
    localStorage.clear();

    render(<AIExpenseAssistant />);

    fireEvent.change(screen.getByLabelText(/openrouter api key/i), {
      target: { value: 'not-a-key' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save key/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(/sk-or-/i);
    expect(localStorage.getItem('fintrack-ai-key')).toBeNull();
    expect(screen.queryByPlaceholderText(/ask about your expenses/i)).not.toBeInTheDocument();
  });

  it('shows a warning when the ledger is empty', () => {
    mockUseLedger.mockReturnValue({ expenses: [] } as any);

    render(<AIExpenseAssistant />);

    expect(screen.getByText(/no expenses recorded/i)).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/ask about your expenses/i)).not.toBeInTheDocument();
  });

  it('displays an error message if the API call fails', async () => {
    mockQueryAiAssistant.mockRejectedValue(new Error('OpenRouter API key not configured'));

    render(<AIExpenseAssistant />);

    const input = screen.getByPlaceholderText(/ask about your expenses/i);
    const form = input.closest('form')!;

    fireEvent.change(input, { target: { value: 'What is my total?' } });
    fireEvent.submit(form);

    await waitFor(() => {
      expect(screen.getByText(/OpenRouter API key not configured/i)).toBeInTheDocument();
    });
  });

  it('submits a query, shows loading state, and displays the AI response', async () => {
    mockQueryAiAssistant.mockResolvedValue('Your total spending is 200 INR');

    render(<AIExpenseAssistant />);

    const input = screen.getByPlaceholderText(/ask about your expenses/i);
    const form = input.closest('form')!;

    fireEvent.change(input, { target: { value: 'What is my total?' } });
    fireEvent.submit(form);

    // Check loading state
    expect(screen.getByText(/thinking/i)).toBeInTheDocument();

    // Wait for response
    await waitFor(() => {
      expect(screen.getByText('Your total spending is 200 INR')).toBeInTheDocument();
    });

    // Verify mocks were called correctly
    expect(mockBuildExpenseContext).toHaveBeenCalledWith(mockExpenses);
    expect(mockQueryAiAssistant).toHaveBeenCalledWith('What is my total?', 'Mocked context');
  });
});
