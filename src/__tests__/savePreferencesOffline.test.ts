// Regression tests for the reported bug:
//
//   {"error":"Failed to get document because the client is offline.",
//    "operationType":"write","path":"users/<uid>/profile/preferences"}
//
// Saving a category, Update Cap, and Clear Cap all failed with this while
// signed in. Cause: `savePreferences` read the document first to decide between
// setDoc and updateDoc, and `getDoc()` rejects when offline instead of serving
// the cache. These tests pin the fix at the service seam: the save must succeed
// without performing a server-first read.

import { beforeEach, describe, expect, it, vi } from 'vitest';

const setDocMock = vi.fn();
const getDocMock = vi.fn();
const updateDocMock = vi.fn();

vi.mock('firebase/firestore', () => ({
  doc: vi.fn((_db: unknown, ...parts: string[]) => ({ path: parts.join('/') })),
  collection: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  getDoc: (...args: unknown[]) => getDocMock(...args),
  getDocs: vi.fn().mockResolvedValue({ docs: [], forEach: () => {} }),
  setDoc: (...args: unknown[]) => setDocMock(...args),
  updateDoc: (...args: unknown[]) => updateDocMock(...args),
  deleteDoc: vi.fn(),
  writeBatch: vi.fn(() => ({ set: vi.fn(), update: vi.fn(), commit: vi.fn() })),
  serverTimestamp: vi.fn(() => 'SERVER_TS'),
  onSnapshot: vi.fn(() => vi.fn()),
  Timestamp: class {},
}));

// Only the exports firestoreService actually consumes are needed here.
vi.mock('../lib/firebase', () => ({
  db: {},
  auth: { currentUser: null },
}));

const OFFLINE_MESSAGE = 'Failed to get document because the client is offline.';

const prefs = {
  baseCurrency: 'INR' as const,
  monthlyBudgetLimit: 75000,
  themePreference: 'system' as const,
};

beforeEach(() => {
  vi.clearAllMocks();
  // The reported offline condition: any server-first read rejects.
  getDocMock.mockRejectedValue(new Error(OFFLINE_MESSAGE));
  setDocMock.mockResolvedValue(undefined);
  updateDocMock.mockResolvedValue(undefined);
});

describe('savePreferences while offline', () => {
  it('resolves instead of throwing the "client is offline" error', async () => {
    const { savePreferences } = await import('../services/firestoreService');
    await expect(savePreferences('user-1', prefs)).resolves.toBeUndefined();
  });

  it('does not perform a server-first read at all', async () => {
    const { savePreferences } = await import('../services/firestoreService');
    await savePreferences('user-1', prefs);
    expect(getDocMock).not.toHaveBeenCalled();
  });

  it('writes with merge so it creates or updates without needing to know which', async () => {
    const { savePreferences } = await import('../services/firestoreService');
    await savePreferences('user-1', prefs);
    expect(setDocMock).toHaveBeenCalledTimes(1);
    const [, payload, options] = setDocMock.mock.calls[0];
    expect(options).toEqual({ merge: true });
    expect(payload).toMatchObject({
      ownerId: 'user-1',
      monthlyBudgetLimit: 75000,
      baseCurrency: 'INR',
      themePreference: 'system',
    });
  });

  // The deployed rules reject the category keys, so a plain cap/currency/theme
  // save must not carry them. This is what keeps Update Cap and Clear Cap working
  // for users who have not customised categories.
  it('omits empty category fields', async () => {
    const { savePreferences } = await import('../services/firestoreService');
    await savePreferences('user-1', { ...prefs, customCategories: [], categoryRenames: {} });
    const [, payload] = setDocMock.mock.calls[0];
    expect(payload).not.toHaveProperty('customCategories');
    expect(payload).not.toHaveProperty('categoryRenames');
  });

  it('includes category fields when the user has customised them', async () => {
    const { savePreferences } = await import('../services/firestoreService');
    await savePreferences('user-1', {
      ...prefs,
      customCategories: [{ name: 'Personal Care', color: '#DC2626' }],
      categoryRenames: { Housing: 'Residence' },
    });
    const [, payload] = setDocMock.mock.calls[0];
    expect(payload.customCategories).toEqual([{ name: 'Personal Care', color: '#DC2626' }]);
    expect(payload.categoryRenames).toEqual({ Housing: 'Residence' });
  });

  it('clearing the cap (limit 0) still saves', async () => {
    const { savePreferences } = await import('../services/firestoreService');
    await savePreferences('user-1', { ...prefs, monthlyBudgetLimit: 0 });
    const [, payload] = setDocMock.mock.calls[0];
    expect(payload.monthlyBudgetLimit).toBe(0);
  });
});
