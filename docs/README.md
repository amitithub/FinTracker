# FinTrack — Documentation Index

Numbered in reading order: what the app is → how to rebuild it → what you need to know.

## 0. Overview

Setup, features, and screenshots live in the root [`README.md`](../README.md).

## 1. Architecture

- [`ARCHITECTURE.md`](../ARCHITECTURE.md) — current system design, component wiring and data flow.
- [`../README.md`](../README.md) — overview and the Mermaid architecture diagram.

## 2. Security

- [`02-security-spec.md`](02-security-spec.md) — security invariants.

## 3. Implementation Plan

- [`03-implementation-plan.md`](03-implementation-plan.md) — phased plan and delivery status.

## 4. Feature Docs

- [`05-ai-assistant.md`](05-ai-assistant.md) — 7 providers, model tiers, key handling.
- [`07-visualizations.md`](07-visualizations.md) — chart rules, colour palettes, 3D.
- [`08-email-and-notifications.md`](08-email-and-notifications.md) — EmailJS setup; Telegram status.

## 5. Production Guide

- [`Production_fintrack.md`](Production_fintrack.md) — concise build, deploy, rollback guide.

---

## Documentation files

| File | Purpose |
|---|---|
| `README.md` (root) | Project overview, setup, deployment. |
| `ARCHITECTURE.md` | Architecture and data flow. |
| `docs/README.md` | This index. |
| `docs/02-security-spec.md` | Security invariants. |
| `docs/03-implementation-plan.md` | Phased implementation plan. |
| `docs/05-ai-assistant.md` | AI providers, model tiers, key handling. |
| `docs/07-visualizations.md` | Chart selection, colour rules, the 3D view. |
| `docs/08-email-and-notifications.md` | Email reports; Telegram status. |
| `docs/Production_fintrack.md` | Production build and deploy guide. |

## Screenshots — `docs/screenshots/`

| File | Shows |
|---|---|
| `overview-shell.png` | Overview shell — KPIs, trend, donut, spend pace. |
| `app-home.png` | App home screen. |
| `sample-demo-data.png` | Sample demo data — categories, backup/restore. |
| `ai-assistant.png` | AI assistant, desktop. |
| `ai-assistant-mobile.jpg` | AI assistant on a phone. |
| `ai-assistant-desktop.png` | AI assistant on desktop, mid-conversation. |

## Removed (consolidated)

- `docs/04-fix-log-2026-11-30.md` and `docs/06-fix-log-2026-12-01.md` — their content is folded into the feature docs.
- Error screenshots (`firebase_error.png`, `Firebase error2.png`, `setting-firebase_01.png`, `settings_google consle.png`) — Firebase console captures that were reference material only.
- `scripts/checkpoint.sh` and `scripts/checkpoint-publish.sh` — checkpoint/rollback was removed from the CI/CD pipeline per requirements.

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
- `functions/` — Firebase Functions project for the Telegram attempt; see [`08-email-and-notifications.md`](08-email-and-notifications.md).