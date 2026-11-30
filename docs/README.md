# FinTrack — Documentation Index

Numbered in reading order: what the app is → how to rebuild it → what you need to know.

## 0. Overview & Screenshots

User-facing screenshots and setup instructions live in the root [`README.md`](../README.md):

- **Figure 1 — Overview shell:** KPI strip, budget alert banner, 6-month spending trend (line/bar switcher), category breakdown donut ring, spend pace chart (`docs/views.png`).
- **Figure 2 — Sample demo data:** recurring bills, category breakdown with percentages/amounts, category filter, CSV/JSON backup & restore entry points (`docs/Sample Demo Screenshots.png`).

Start at the root [`README.md`](../README.md) for full setup, Firebase console steps, and GitHub Pages deployment instructions.

## 1. Architecture

- **Architecture overview & component wiring** — see [`01-architecture-blueprint.md`](01-architecture-blueprint.md).
- **Mermaid diagram** is embedded in the root [`README.md`](../README.md#architecture) showing Auth → LedgerContext → Firestore owner-scoped paths → UI views/charts → backup/import round-trip.

## 2. Security

- See [`02-security-spec.md`](02-security-spec.md) for the full security invariants and Dirty Dozen rule audit cases.

## 3. Implementation Plan

- See [`03-implementation-plan.md`](03-implementation-plan.md) for the original phased plan and remaining work.

## 4. Fix Log

- See [`04-fix-log-2026-11-30.md`](04-fix-log-2026-11-30.md) for a chronological log of every fix applied, verified, and why it matters.

## Documentation files

| File | Purpose |
|---|---|
| `docs/README.md` | Documentation index — start here. |
| `docs/01-architecture-blueprint.md` | Architecture diagram and component wiring. |
| `docs/02-security-spec.md` | Security invariants & Dirty Dozen rule audit cases. |
| `docs/03-implementation-plan.md` | Original phased implementation plan. |
| `docs/04-fix-log-2026-11-30.md` | Chronological log of fixes applied; verified vs. still open. |
| `docs/views.png` | Overview shell screenshot — KPIs, trend, donut, spend pace. |
| `docs/Sample Demo Screenshots.png` | Sample demo data screenshot — categories, backup/restore. |

## Other relevant files

- `.gitignore` / `.claude/` — project-specific ignores and plugin settings.
- `firebase.json` / `.firebaserc` — Firebase project configuration (`intrepid-signal-388214`) and emulator ports.
- `firebase.json` + `scripts/emulators.mjs` — Firestore emulator startup (`npm run emulators`).
- `firebase.json` + `.firebaserc` — project ID `intrepid-signal-388214`; rules at `firestore.rules`.
- `scripts/emulators.mjs` — starts the Firestore emulator (JDK 25 from Android Studio, auto-located).
- `package.json` / `package-lock.json` / `bun.lock` — project dependencies (no Firebase CLI installed; emulator launched manually).
- `src/lib/firebase.ts` — SDK init, `enableIndexedDbPersistence`, `testFirestoreConnection()` gated, `clean()` trimming.
- `src/services/firestoreService.ts` — owner-scoped Firestore queries, writes & atomic batches.
- `src/contexts/LedgerContext.tsx` — ledger state, persistence, subscription, category cascade.
- `src/lib/localStorageData.ts` — demo persistence + owner-scoped cloud cache.
- `src/lib/categories.ts` — single source of truth for the category list; built-ins renamed in place + customs.
- `src/lib/validation.ts` — payload validation with optional allow-list (accepts custom/renamed categories).
- `src/lib/export.ts` — `generateBackupJson` + `parseAndValidateBackup`.
- `src/lib/firebase.ts` — SDK init, `enableIndexedDbPersistence`, gated `testFirestoreConnection()`, `clean()` trimming.
- `src/components/modals/ExpenseModal.tsx` — create/edit expense, bounded-wait on cloud writes, bounded-wait on delete.
- `src/components/modals/SettingsModal.tsx` — Manage Categories + cap/theme/backup/restore.
- `src/components/views/OverviewView.tsx` — KPI strip, line/bar/donut charts, burn pace & activity.
- `src/components/views/BudgetsView.tsx` — overall cap & per-category budgets.
- `src/components/views/RecurringView.tsx` — recurring bills + add/edit.
- `src/components/views/ReportsView.tsx` — category/date period filter, backup JSON, CSV export.
- `src/components/charts/CategoryDonutChart.tsx` — donut chart with category names, 7-item cap, rename-aware coloring.
- `src/lib/categories.ts` — single source of truth: built-ins (renamed in place) + customs.
- `src/lib/localStorageData.ts` — demo persistence + owner-scoped cloud cache.
- `src/contexts/LedgerContext.tsx` — ledger state, sync, persistence, category mutations.
