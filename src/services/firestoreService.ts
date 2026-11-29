import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { advanceRecurringDate } from '../lib/analytics';
import { buildSampleDataset } from '../lib/demoData';
import { auth, db } from '../lib/firebase';
import {
  SanitizedBudgetInput,
  SanitizedExpenseInput,
  SanitizedRecurringInput,
} from '../lib/validation';
import {
  CategoryBudget,
  CurrencyCode,
  CustomCategory,
  Expense,
  PreferenceUpdates,
  RecurringBill,
  ThemePreference,
  UserPreferences,
} from '../types/expense';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new FirestoreOperationError(classifyFailureMessage(errInfo.error), errInfo);
}

function requireDb() {
  if (!db) {
    throw new Error('Firestore is not configured. Add VITE_FIREBASE_* secrets or firebase-applet-config.json.');
  }
  return db;
}

/**
 * Classifies a failure so callers can react sensibly.
 *
 * `handleFirestoreError` rethrows a JSON blob rather than the original error, so
 * the code/code-name has to be recovered from that text. Without this
 * distinction the UI cannot tell a transient connectivity problem (where the
 * local write should stand) from a permanent rejection (where it must not).
 */
export type FirestoreFailureKind = 'offline' | 'permission' | 'missing-database' | 'unknown';

/** User-facing wording for each failure kind. Deliberately contains no account data. */
export function describeFailureKind(kind: FirestoreFailureKind): string {
  switch (kind) {
    case 'offline':
      return 'You appear to be offline. The change was saved on this device and will sync when you reconnect.';
    case 'permission':
      // The most common cause by far is that firestore.rules in the repo has not
      // been deployed — linting it in CI does not publish it. Say so, because
      // "check your rules" alone leaves the reader guessing.
      return 'The cloud rejected this change. The deployed Firestore rules are usually the cause — run "npm run deploy:rules" to publish the current rules, then retry.';
    case 'missing-database':
      return 'Cloud storage is not set up for this project. The change was kept on this device only.';
    default:
      return 'Something went wrong talking to the cloud. The change was kept on this device.';
  }
}

/**
 * A Firestore failure carrying a message safe to render in the UI.
 *
 * `handleFirestoreError` previously threw `JSON.stringify(errInfo)` — including
 * the signed-in user's **email and UID** — and every call site pipes
 * `err.message` straight into a toast, so those details were printed into the
 * interface on any failure. The diagnostic payload is still produced and logged
 * for developers, but it is kept off the user-facing message. It is attached as
 * a non-enumerable property so it cannot leak back out via `JSON.stringify` or a
 * `{...error}` spread.
 */
export class FirestoreOperationError extends Error {
  readonly kind: FirestoreFailureKind;

  constructor(kind: FirestoreFailureKind, diagnostics: FirestoreErrorInfo) {
    super(describeFailureKind(kind));
    this.name = 'FirestoreOperationError';
    this.kind = kind;
    Object.defineProperty(this, 'diagnostics', {
      value: diagnostics,
      enumerable: false,
      writable: false,
      configurable: false,
    });
  }
}

/** Pure string classification of a Firestore error message. */
function classifyFailureMessage(message: string): FirestoreFailureKind {
  const m = message.toLowerCase();
  if (
    m.includes('unavailable') ||
    m.includes('client is offline') ||
    m.includes('could not reach') ||
    m.includes('network') ||
    m.includes('deadline exceeded') ||
    m.includes('failed to get document because the client is offline')
  ) {
    return 'offline';
  }
  if (m.includes('database') && (m.includes('not found') || m.includes('does not exist'))) {
    return 'missing-database';
  }
  if (
    m.includes('permission') ||
    m.includes('missing or insufficient') ||
    m.includes('unauthorized') ||
    m.includes('insufficient permissions')
  ) {
    return 'permission';
  }
  return 'unknown';
}

/**
 * Classifies any failure, whether it came through `handleFirestoreError` (which
 * already knows the kind) or is a raw SDK error.
 */
export function classifyFirestoreFailure(err: unknown): FirestoreFailureKind {
  if (err instanceof FirestoreOperationError) return err.kind;

  const raw = err instanceof Error ? err.message : String(err);
  let message = raw;
  // Legacy shape: older errors were thrown as a JSON envelope. Unwrap so a
  // stored/queued instance still classifies correctly.
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && typeof parsed.error === 'string') {
      message = parsed.error;
    }
  } catch {
    // Not a JSON envelope — classify the raw message.
  }
  return classifyFailureMessage(message);
}

/** Human-readable reason, for showing the user why a save did not reach the cloud. */
export function describeFirestoreFailure(err: unknown): string {
  switch (classifyFirestoreFailure(err)) {
    case 'offline':
      return 'Saved on this device — the cloud is unreachable right now and will sync later.';
    case 'permission':
      return 'The cloud rejected this save. Check that the Firestore security rules allow it.';
    case 'missing-database':
      return 'Cloud storage is not set up for this project, so the change was kept on this device only.';
    default:
      return 'Could not reach the cloud. The change was kept on this device.';
  }
}

function generateDocId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now()}_${rand}`;
}

function formatTimestamp(val: unknown): string | undefined {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  return undefined;
}

export function subscribePreferences(
  userId: string,
  onData: (prefs: UserPreferences | null) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${userId}/profile/preferences`;
  const ref = doc(requireDb(), 'users', userId, 'profile', 'preferences');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      onData({
        ownerId: d.ownerId,
        baseCurrency: d.baseCurrency as CurrencyCode,
        monthlyBudgetLimit: Number(d.monthlyBudgetLimit) || 0,
        themePreference: (d.themePreference as ThemePreference) || 'system',
        customCategories: Array.isArray(d.customCategories)
          ? (d.customCategories as CustomCategory[]).filter(
              (c) => c && typeof c.name === 'string',
            )
          : [],
        categoryRenames:
          d.categoryRenames && typeof d.categoryRenames === 'object'
            ? (d.categoryRenames as Record<string, string>)
            : {},
        updatedAt: formatTimestamp(d.updatedAt),
      });
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    },
  );
}

export async function savePreferences(
  userId: string,
  updates: PreferenceUpdates,
): Promise<void> {
  const path = `users/${userId}/profile/preferences`;
  const ref = doc(requireDb(), 'users', userId, 'profile', 'preferences');

  // The category fields are attached only when they actually carry something.
  // The deployed rules whitelist the preference keys, so writing these two
  // unconditionally would reject *every* preference save — including plain
  // budget-cap, currency and theme changes. Omitting them while empty keeps
  // those working for users who have not customised categories, and leaves an
  // existing value untouched because `updateDoc` is a partial merge.
  const categoryFields: Record<string, unknown> = {};
  if (updates.customCategories?.length) {
    categoryFields.customCategories = updates.customCategories;
  }
  if (updates.categoryRenames && Object.keys(updates.categoryRenames).length) {
    categoryFields.categoryRenames = updates.categoryRenames;
  }

  // A single merged write replaces the previous read-before-write. `getDoc()` is
  // server-first and *rejects* when the client is offline rather than serving the
  // local cache, so the old `getDoc` → decide → `setDoc`/`updateDoc` sequence
  // failed with "Failed to get document because the client is offline" on every
  // save (categories, Update Cap, Clear Cap) whenever the network was
  // unavailable — even though the write itself would have been queued fine.
  // `merge: true` creates the document when absent and updates it when present,
  // so no read is needed at all.
  const fields = {
    ownerId: userId,
    baseCurrency: updates.baseCurrency,
    monthlyBudgetLimit: updates.monthlyBudgetLimit,
    themePreference: updates.themePreference,
    ...categoryFields,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, fields, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

/**
 * Moves every record filed under `oldName` to `newName` in one batch, so a
 * rename never orphans an expense, budget or bill.
 */
export async function renameCategoryInCloud(
  userId: string,
  oldName: string,
  newName: string,
): Promise<void> {
  const path = `users/${userId}`;
  try {
    const database = requireDb();
    const batch = writeBatch(database);
    const targets = ['expenses', 'budgets', 'recurring'];
    for (const collectionName of targets) {
      const snap = await getDocs(
        query(collection(database, 'users', userId, collectionName), where('category', '==', oldName)),
      );
      snap.forEach((docSnap) => {
        batch.update(docSnap.ref, { category: newName, updatedAt: serverTimestamp() });
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeExpenses(
  userId: string,
  onData: (expenses: Expense[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${userId}/expenses`;
  const q = query(collection(requireDb(), 'users', userId, 'expenses'), where('ownerId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      const items: Expense[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          ownerId: d.ownerId,
          title: d.title,
          amount: Number(d.amount),
          currency: d.currency,
          exchangeRate: Number(d.exchangeRate),
          convertedAmount: Number(d.convertedAmount),
          category: d.category,
          date: d.date,
          monthKey: d.monthKey,
          notes: d.notes || '',
          ...(d.recurringId ? { recurringId: d.recurringId } : {}),
          createdAt: formatTimestamp(d.createdAt),
          updatedAt: formatTimestamp(d.updatedAt),
        };
      });
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    },
  );
}

export async function createExpense(userId: string, input: SanitizedExpenseInput): Promise<string> {
  const id = generateDocId('exp');
  const path = `users/${userId}/expenses/${id}`;
  try {
    await setDoc(doc(requireDb(), 'users', userId, 'expenses', id), {
      ownerId: userId,
      title: input.title,
      amount: input.amount,
      currency: input.currency,
      exchangeRate: input.exchangeRate,
      convertedAmount: input.convertedAmount,
      category: input.category,
      date: input.date,
      monthKey: input.monthKey,
      notes: input.notes,
      ...(input.recurringId ? { recurringId: input.recurringId } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function batchCreateExpenses(
  userId: string,
  items: SanitizedExpenseInput[],
): Promise<void> {
  if (items.length === 0) return;
  const path = `users/${userId}/expenses`;
  const batchSuffix = Date.now().toString(36);
  try {
    const database = requireDb();
    const CHUNK_SIZE = 400;
    for (let start = 0; start < items.length; start += CHUNK_SIZE) {
      const slice = items.slice(start, start + CHUNK_SIZE);
      const batch = writeBatch(database);
      for (let i = 0; i < slice.length; i++) {
        const input = slice[i];
        const id = `exp_imp_${batchSuffix}_${start + i}`;
        batch.set(doc(database, 'users', userId, 'expenses', id), {
          ownerId: userId,
          title: input.title,
          amount: input.amount,
          currency: input.currency,
          exchangeRate: input.exchangeRate,
          convertedAmount: input.convertedAmount,
          category: input.category,
          date: input.date,
          monthKey: input.monthKey,
          notes: input.notes,
          ...(input.recurringId ? { recurringId: input.recurringId } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateExpense(
  userId: string,
  expenseId: string,
  input: SanitizedExpenseInput,
): Promise<void> {
  const path = `users/${userId}/expenses/${expenseId}`;
  try {
    await updateDoc(doc(requireDb(), 'users', userId, 'expenses', expenseId), {
      title: input.title,
      amount: input.amount,
      currency: input.currency,
      exchangeRate: input.exchangeRate,
      convertedAmount: input.convertedAmount,
      category: input.category,
      date: input.date,
      monthKey: input.monthKey,
      notes: input.notes,
      ...(input.recurringId ? { recurringId: input.recurringId } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteExpense(userId: string, expenseId: string): Promise<void> {
  const path = `users/${userId}/expenses/${expenseId}`;
  try {
    await deleteDoc(doc(requireDb(), 'users', userId, 'expenses', expenseId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeBudgets(
  userId: string,
  onData: (budgets: CategoryBudget[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${userId}/budgets`;
  const q = query(collection(requireDb(), 'users', userId, 'budgets'), where('ownerId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      const items: CategoryBudget[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          ownerId: d.ownerId,
          category: d.category,
          monthlyLimit: Number(d.monthlyLimit),
          alertThresholdPercent: Number(d.alertThresholdPercent),
          createdAt: formatTimestamp(d.createdAt),
          updatedAt: formatTimestamp(d.updatedAt),
        };
      });
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    },
  );
}

export async function upsertBudget(
  userId: string,
  existingBudgetId: string | null,
  input: SanitizedBudgetInput,
): Promise<string> {
  const id = existingBudgetId || generateDocId('bgt');
  const path = `users/${userId}/budgets/${id}`;
  try {
    if (existingBudgetId) {
      await updateDoc(doc(requireDb(), 'users', userId, 'budgets', id), {
        monthlyLimit: input.monthlyLimit,
        alertThresholdPercent: input.alertThresholdPercent,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(requireDb(), 'users', userId, 'budgets', id), {
        ownerId: userId,
        category: input.category,
        monthlyLimit: input.monthlyLimit,
        alertThresholdPercent: input.alertThresholdPercent,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, existingBudgetId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteBudget(userId: string, budgetId: string): Promise<void> {
  const path = `users/${userId}/budgets/${budgetId}`;
  try {
    await deleteDoc(doc(requireDb(), 'users', userId, 'budgets', budgetId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeRecurringBills(
  userId: string,
  onData: (bills: RecurringBill[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${userId}/recurring`;
  const q = query(collection(requireDb(), 'users', userId, 'recurring'), where('ownerId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      const items: RecurringBill[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          ownerId: d.ownerId,
          title: d.title,
          amount: Number(d.amount),
          currency: d.currency,
          category: d.category,
          cadence: d.cadence,
          nextDueDate: d.nextDueDate,
          autoRemind: Boolean(d.autoRemind),
          lastPaidDate: d.lastPaidDate || '',
          createdAt: formatTimestamp(d.createdAt),
          updatedAt: formatTimestamp(d.updatedAt),
        };
      });
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    },
  );
}

export async function createRecurringBill(
  userId: string,
  input: SanitizedRecurringInput,
): Promise<string> {
  const id = generateDocId('rec');
  const path = `users/${userId}/recurring/${id}`;
  try {
    await setDoc(doc(requireDb(), 'users', userId, 'recurring', id), {
      ownerId: userId,
      title: input.title,
      amount: input.amount,
      currency: input.currency,
      category: input.category,
      cadence: input.cadence,
      nextDueDate: input.nextDueDate,
      autoRemind: input.autoRemind,
      lastPaidDate: input.lastPaidDate,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateRecurringBill(
  userId: string,
  billId: string,
  input: SanitizedRecurringInput,
): Promise<void> {
  const path = `users/${userId}/recurring/${billId}`;
  try {
    await updateDoc(doc(requireDb(), 'users', userId, 'recurring', billId), {
      title: input.title,
      amount: input.amount,
      currency: input.currency,
      category: input.category,
      cadence: input.cadence,
      nextDueDate: input.nextDueDate,
      autoRemind: input.autoRemind,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function markRecurringBillPaid(
  userId: string,
  bill: RecurringBill,
  convertedAmount: number,
  exchangeRate: number,
  paidDate: string,
): Promise<void> {
  const expId = generateDocId('exp');
  const path = `users/${userId}/recurring/${bill.id}`;
  try {
    const batch = writeBatch(requireDb());
    batch.set(doc(requireDb(), 'users', userId, 'expenses', expId), {
      ownerId: userId,
      title: bill.title,
      amount: bill.amount,
      currency: bill.currency,
      exchangeRate,
      convertedAmount,
      category: bill.category,
      date: paidDate,
      monthKey: paidDate.slice(0, 7),
      notes: `Recurring ${bill.cadence} bill payment`,
      recurringId: bill.id,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(requireDb(), 'users', userId, 'recurring', bill.id), {
      nextDueDate: advanceRecurringDate(bill.nextDueDate, bill.cadence),
      lastPaidDate: paidDate,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteRecurringBill(userId: string, billId: string): Promise<void> {
  const path = `users/${userId}/recurring/${billId}`;
  try {
    await deleteDoc(doc(requireDb(), 'users', userId, 'recurring', billId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function seedSampleHistoryToCloud(userId: string): Promise<void> {
  const sample = buildSampleDataset(userId);
  const path = `users/${userId}/expenses`;
  const seedSuffix = Date.now().toString(36);
  try {
    const prefsRef = doc(requireDb(), 'users', userId, 'profile', 'preferences');
    const batch = writeBatch(requireDb());
    // Merged write instead of read-then-decide: `getDoc` rejects when offline,
    // which aborted seeding entirely (see savePreferences for the same fix).
    batch.set(
      prefsRef,
      {
        ownerId: userId,
        baseCurrency: sample.preferences.baseCurrency,
        monthlyBudgetLimit: sample.preferences.monthlyBudgetLimit,
        themePreference: sample.preferences.themePreference,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    for (const exp of sample.expenses) {
      batch.set(doc(requireDb(), 'users', userId, 'expenses', `${exp.id}_${seedSuffix}`), {
        ownerId: userId,
        title: exp.title,
        amount: exp.amount,
        currency: exp.currency,
        exchangeRate: exp.exchangeRate,
        convertedAmount: exp.convertedAmount,
        category: exp.category,
        date: exp.date,
        monthKey: exp.monthKey,
        notes: exp.notes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const bgt of sample.budgets) {
      batch.set(doc(requireDb(), 'users', userId, 'budgets', `${bgt.id}_${seedSuffix}`), {
        ownerId: userId,
        category: bgt.category,
        monthlyLimit: bgt.monthlyLimit,
        alertThresholdPercent: bgt.alertThresholdPercent,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const rec of sample.recurringBills) {
      batch.set(doc(requireDb(), 'users', userId, 'recurring', `${rec.id}_${seedSuffix}`), {
        ownerId: userId,
        title: rec.title,
        amount: rec.amount,
        currency: rec.currency,
        category: rec.category,
        cadence: rec.cadence,
        nextDueDate: rec.nextDueDate,
        autoRemind: rec.autoRemind,
        lastPaidDate: rec.lastPaidDate,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function restoreBackupToCloud(
  userId: string,
  backup: {
    preferences: {
      baseCurrency: CurrencyCode;
      monthlyBudgetLimit: number;
      themePreference: ThemePreference;
      customCategories?: CustomCategory[];
      categoryRenames?: Record<string, string>;
    };
    expenses: SanitizedExpenseInput[];
    budgets: SanitizedBudgetInput[];
    recurringBills: SanitizedRecurringInput[];
  },
): Promise<void> {
  const path = `users/${userId}/expenses`;
  const restoreSuffix = Date.now().toString(36);
  try {
    const database = requireDb();
    const prefsRef = doc(database, 'users', userId, 'profile', 'preferences');

    type WriteOp = () => void;
    const ops: WriteOp[] = [];
    let currentBatch = writeBatch(database);
    let opCount = 0;

    const commitAndReset = async () => {
      if (opCount > 0) {
        await currentBatch.commit();
        currentBatch = writeBatch(database);
        opCount = 0;
      }
    };

    const enqueue = async (fn: (b: ReturnType<typeof writeBatch>) => void) => {
      fn(currentBatch);
      opCount += 1;
      if (opCount >= 400) {
        await commitAndReset();
      }
    };

    await enqueue((b) => {
      // Merged write instead of read-then-decide: `getDoc` rejects when offline,
      // which aborted the restore (see savePreferences for the same fix).
      const restoredPrefs: Record<string, unknown> = {
        ownerId: userId,
        baseCurrency: backup.preferences.baseCurrency,
        monthlyBudgetLimit: backup.preferences.monthlyBudgetLimit,
        themePreference: backup.preferences.themePreference,
        updatedAt: serverTimestamp(),
      };
      // Only restore category metadata when the backup actually carries it, so a
      // v1 backup written before custom categories existed does not blank them.
      if (backup.preferences.customCategories?.length) {
        restoredPrefs.customCategories = backup.preferences.customCategories;
      }
      if (
        backup.preferences.categoryRenames &&
        Object.keys(backup.preferences.categoryRenames).length
      ) {
        restoredPrefs.categoryRenames = backup.preferences.categoryRenames;
      }
      b.set(prefsRef, restoredPrefs, { merge: true });
    });

    for (let i = 0; i < backup.expenses.length; i++) {
      const exp = backup.expenses[i];
      const expId = `exp_bk_${restoreSuffix}_${i}`;
      await enqueue((b) => {
        b.set(doc(database, 'users', userId, 'expenses', expId), {
          ownerId: userId,
          title: exp.title,
          amount: exp.amount,
          currency: exp.currency,
          exchangeRate: exp.exchangeRate,
          convertedAmount: exp.convertedAmount,
          category: exp.category,
          date: exp.date,
          monthKey: exp.monthKey,
          notes: exp.notes,
          ...(exp.recurringId ? { recurringId: exp.recurringId } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    }

    for (let i = 0; i < backup.budgets.length; i++) {
      const bgt = backup.budgets[i];
      const bgtId = `bgt_bk_${restoreSuffix}_${i}`;
      await enqueue((b) => {
        b.set(doc(database, 'users', userId, 'budgets', bgtId), {
          ownerId: userId,
          category: bgt.category,
          monthlyLimit: bgt.monthlyLimit,
          alertThresholdPercent: bgt.alertThresholdPercent,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    }

    for (let i = 0; i < backup.recurringBills.length; i++) {
      const rec = backup.recurringBills[i];
      const recId = `rec_bk_${restoreSuffix}_${i}`;
      await enqueue((b) => {
        b.set(doc(database, 'users', userId, 'recurring', recId), {
          ownerId: userId,
          title: rec.title,
          amount: rec.amount,
          currency: rec.currency,
          category: rec.category,
          cadence: rec.cadence,
          nextDueDate: rec.nextDueDate,
          autoRemind: rec.autoRemind,
          lastPaidDate: rec.lastPaidDate,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    }

    await commitAndReset();
    void ops;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
