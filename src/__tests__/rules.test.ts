// @vitest-environment node
//
// Firestore security-rules tests, run against the emulator.
//
// Not part of `npm test`: the emulator is a Java process, so it is started
// separately (see the header comment in firestore.rules or the README notes):
//   npm run emulators        # in one terminal
//   npm run test:rules       # in another
//
// These assert the behaviour the client needs. They fail against rules that
// hard-code the category list or whitelist preference keys, which is the point:
// the client now writes user-defined category names and two extra preference
// fields.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { afterAll, afterEach, beforeAll, describe, it } from 'vitest';

const RULES_PATH = resolve(__dirname, '../../firestore.rules');
const PROJECT_ID = 'fintrack-rules-test';
const USER = 'user-abc';
const OTHER = 'user-xyz';

let testEnv: RulesTestEnvironment;

/** A verified, signed-in user; the rules require email_verified. */
function asUser(uid = USER) {
  return testEnv.authenticatedContext(uid, { email_verified: true }).firestore();
}

const validExpense = (over: Record<string, unknown> = {}) => ({
  ownerId: USER,
  title: 'Rent',
  amount: 1000,
  currency: 'INR',
  exchangeRate: 1,
  convertedAmount: 1000,
  category: 'Housing',
  date: '2026-11-01',
  monthKey: '2026-11',
  notes: '',
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
  ...over,
});

const validBudget = (over: Record<string, unknown> = {}) => ({
  ownerId: USER,
  category: 'Housing',
  monthlyLimit: 5000,
  alertThresholdPercent: 80,
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
  ...over,
});

const validPrefs = (over: Record<string, unknown> = {}) => ({
  ownerId: USER,
  baseCurrency: 'INR',
  monthlyBudgetLimit: 50000,
  themePreference: 'system',
  updatedAt: serverTimestamp(),
  ...over,
});

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      host: '127.0.0.1',
      port: 8080,
      rules: readFileSync(RULES_PATH, 'utf8'),
    },
  });
});

afterAll(async () => {
  await testEnv?.cleanup();
});

afterEach(async () => {
  await testEnv.clearFirestore();
});

describe('preferences', () => {
  it('allows a plain preference write', async () => {
    const db = asUser();
    await assertSucceeds(setDoc(doc(db, `users/${USER}/profile/preferences`), validPrefs()));
  });

  // The client stores custom categories on the preferences document.
  it('allows storing custom categories', async () => {
    const db = asUser();
    await assertSucceeds(
      setDoc(
        doc(db, `users/${USER}/profile/preferences`),
        validPrefs({ customCategories: [{ name: 'Personal Care', color: '#DC2626' }] }),
      ),
    );
  });

  it('allows storing built-in category renames', async () => {
    const db = asUser();
    await assertSucceeds(
      setDoc(
        doc(db, `users/${USER}/profile/preferences`),
        validPrefs({ categoryRenames: { Housing: 'Residence' } }),
      ),
    );
  });

  it('allows updating an existing preferences document to add categories', async () => {
    const db = asUser();
    const ref = doc(db, `users/${USER}/profile/preferences`);
    await assertSucceeds(setDoc(ref, validPrefs()));
    await assertSucceeds(
      updateDoc(ref, {
        customCategories: [{ name: 'Pet Care', color: '#0EA5E9' }],
        updatedAt: serverTimestamp(),
      }),
    );
  });
});

describe('expenses', () => {
  it('allows a built-in category (baseline)', async () => {
    const db = asUser();
    await assertSucceeds(setDoc(doc(db, `users/${USER}/expenses/e1`), validExpense()));
  });

  it('allows a user-defined category name', async () => {
    const db = asUser();
    await assertSucceeds(
      setDoc(doc(db, `users/${USER}/expenses/e2`), validExpense({ category: 'Personal Care' })),
    );
  });

  it('allows a renamed built-in category name', async () => {
    const db = asUser();
    await assertSucceeds(
      setDoc(doc(db, `users/${USER}/expenses/e3`), validExpense({ category: 'Residence' })),
    );
  });

  it('allows the rename cascade (category update in place)', async () => {
    const db = asUser();
    const ref = doc(db, `users/${USER}/expenses/e4`);
    await assertSucceeds(setDoc(ref, validExpense()));
    await assertSucceeds(
      updateDoc(ref, { category: 'Residence', updatedAt: serverTimestamp() }),
    );
  });
});

describe('budgets', () => {
  it('allows a user-defined category name', async () => {
    const db = asUser();
    await assertSucceeds(
      setDoc(doc(db, `users/${USER}/budgets/b1`), validBudget({ category: 'Personal Care' })),
    );
  });

  // The rename cascade moves budgets too; the rule must permit the category key.
  it('allows the rename cascade on an existing budget', async () => {
    const db = asUser();
    const ref = doc(db, `users/${USER}/budgets/b2`);
    await assertSucceeds(setDoc(ref, validBudget()));
    await assertSucceeds(
      updateDoc(ref, { category: 'Residence', updatedAt: serverTimestamp() }),
    );
  });
});

describe('hardening (must stay denied)', () => {
  it('denies writes when signed out', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(setDoc(doc(db, `users/${USER}/expenses/e9`), validExpense()));
  });

  it('denies writes when the email is not verified', async () => {
    const db = testEnv.authenticatedContext(USER, { email_verified: false }).firestore();
    await assertFails(setDoc(doc(db, `users/${USER}/expenses/e10`), validExpense()));
  });

  it('denies writing to another user’s collection', async () => {
    const db = asUser(OTHER);
    await assertFails(setDoc(doc(db, `users/${USER}/expenses/e11`), validExpense()));
  });

  it('denies an empty category name', async () => {
    const db = asUser();
    await assertFails(
      setDoc(doc(db, `users/${USER}/expenses/e12`), validExpense({ category: '' })),
    );
  });

  it('denies an over-long category name', async () => {
    const db = asUser();
    await assertFails(
      setDoc(doc(db, `users/${USER}/expenses/e13`), validExpense({ category: 'x'.repeat(41) })),
    );
  });

  it('denies a category name with disallowed characters', async () => {
    const db = asUser();
    await assertFails(
      setDoc(doc(db, `users/${USER}/expenses/e14`), validExpense({ category: 'Bad<script>' })),
    );
  });

  it('denies a negative expense amount', async () => {
    const db = asUser();
    await assertFails(
      setDoc(doc(db, `users/${USER}/expenses/e15`), validExpense({ amount: -5 })),
    );
  });

  it('denies a malformed date', async () => {
    const db = asUser();
    await assertFails(
      setDoc(doc(db, `users/${USER}/expenses/e16`), validExpense({ date: '01-11-2026' })),
    );
  });

  it('denies an unsupported currency', async () => {
    const db = asUser();
    await assertFails(
      setDoc(doc(db, `users/${USER}/expenses/e17`), validExpense({ currency: 'BTC' })),
    );
  });
});
