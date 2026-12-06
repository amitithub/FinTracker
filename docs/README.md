# FinTrack — Documentation Index

Numbered in reading order: what the app is → how to rebuild it → what you need to know.

## 0. Overview & Screenshots

Setup, features, and screenshots live in the root [`README.md`](../README.md). Additional screenshots
are in `screenshots/`.

## 1. Architecture

- [`01-architecture-blueprint.md`](01-architecture-blueprint.md) — how to rebuild the app from an empty
  repository, including the master prompt and the secrets checklist.
- [`ARCHITECTURE.md`](../ARCHITECTURE.md) — the current system design, component wiring and data flow.

## 2. Security

- [`02-security-spec.md`](02-security-spec.md) — the security invariants and the Dirty Dozen rule audit
  cases.

## 3. Implementation Plan

- [`03-implementation-plan.md`](03-implementation-plan.md) — the original phased plan and what each
  phase delivered.

## 4. Fix Logs

- [`04-fix-log-2026-11-30.md`](04-fix-log-2026-11-30.md) — expense save/delete hangs, edit rollback, and
  the related CRUD fixes.
- [`06-fix-log-2026-12-01.md`](06-fix-log-2026-12-01.md) — AI assistant: mobile layout, floating
  trigger, provider errors, the key leak, and the switch to visitor-supplied keys.

## 5. AI Assistant

- [`05-ai-assistant.md`](05-ai-assistant.md) — the seven supported providers, wire formats, model tiers,
  the free → paid escalation, and key handling.

## 6. Visualizations

- [`07-visualizations.md`](07-visualizations.md) — which chart for which job, the colour rules per chart,
  the 3D view, and how to validate a palette.

## 7. Email & Notifications

- [`08-email-and-notifications.md`](08-email-and-notifications.md) — EmailJS setup, the 50KB message cap
  and how the report body respects it, failure mapping, and the current state of Telegram.

## 8. Production Guide

- [`Production_fintrack.md`](Production_fintrack.md) — end-to-end build, deploy, and extension guide.

---

## Documentation files

| File | Purpose |
|---|---|
| `README.md` (root) | Project overview, setup, and deployment. |
| `ARCHITECTURE.md` | Architecture and data flow. |
| `docs/README.md` | This index. |
| `docs/01-architecture-blueprint.md` | Rebuild-from-scratch blueprint and secrets checklist. |
| `docs/02-security-spec.md` | Security invariants & rule audit cases. |
| `docs/03-implementation-plan.md` | Phased implementation plan. |
| `docs/04-fix-log-2026-11-30.md` | Fix log — CRUD hangs and rollback. |
| `docs/05-ai-assistant.md` | AI providers, model tiers, key handling. |
| `docs/06-fix-log-2026-12-01.md` | Fix log — AI layout, trigger, provider errors, key leak. |
| `docs/07-visualizations.md` | Chart selection, colour rules, the 3D view. |
| `docs/08-email-and-notifications.md` | Email reports; Telegram status. |
| `docs/Production_fintrack.md` | Production build and deploy guide. |

### Screenshots — `docs/screenshots/`

| File | Shows |
|---|---|
| `overview-shell.png` | Overview shell — KPIs, trend, donut, spend pace. |
| `app-home.png` | App home screen. |
| `sample-demo-data.png` | Sample demo data — categories, backup/restore. |
| `ai-assistant.png` | AI assistant, desktop. |
| `ai-assistant-mobile.jpg` | AI assistant on a phone — composer above the nav bar. |
| `ai-assistant-desktop.png` | AI assistant on desktop, mid-conversation. |

### Firebase console screenshots

`firebase_error.png`, `Firebase error2.png`, `setting-firebase_01.png` and
`settings_google consle.png` are captures of the Cloud Run / IAM screens taken while diagnosing the
Telegram deploy. They are reference material for
[`08-email-and-notifications.md`](08-email-and-notifications.md#why-it-does-not-work).

---

## Key source files

| Path | Role |
|---|---|
| `src/lib/firebase.ts` | SDK init, offline persistence, gated connection probe. |
| `src/services/firestoreService.ts` | Owner-scoped Firestore queries, writes, atomic batches. |
| `src/contexts/LedgerContext.tsx` | Ledger state, sync, persistence, category cascade. |
| `src/contexts/AuthContext.tsx` | Email/Google auth, demo mode. |
| `src/lib/apiKey.ts` | AI provider registry and per-visitor key storage. |
| `src/lib/openrouter.ts` | Provider calls; request/response per wire family. |
| `src/lib/emailNotifier.ts` | EmailJS send and failure mapping. |
| `src/lib/export.ts` | CSV / PDF / JSON backup and restore. |
| `src/lib/validation.ts` | Payload validation with an optional allow-list. |
| `src/lib/categories.ts` | Single source of truth for the category list. |
| `src/components/charts/` | `SpendingTrendChart`, `DailySpendLineChart`, `CategoryDonutChart`, `ThreeChart`. |
| `src/components/views/` | `OverviewView`, `ReportsView`, `BudgetsView`, `RecurringView`. |
| `src/components/modals/` | `ExpenseModal`, `ImportExpensesModal`, `SettingsModal`. |
| `src/__tests__/` | Vitest unit, UI, security and provider-config suites. |

## Other relevant files

- `firebase.json` / `.firebaserc` — Firebase project config (`intrepid-signal-388214`), emulator ports.
- `scripts/emulators.mjs` — starts the Firestore emulator (locates a JDK automatically).
- `.github/workflows/deploy.yml` — lint, test, build, deploy to `gh-pages`.
- `.github/workflows/rollback.yml` — restore a previous deployment.
- `functions/` — Firebase Functions project for the Telegram work; see
  [`08-email-and-notifications.md`](08-email-and-notifications.md).
