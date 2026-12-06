# FinTrack — From-Scratch Blueprint

## Goal
Build **FinTrack**, a zero-cost personal & household expense tracker that syncs via Firebase and deploys free to GitHub Pages. Every AI and email key is supplied by the visitor and stored only in their browser — the app contains zero server-side secrets.

## Core Capabilities

1. **Cross-device sync**: Firebase Auth + Firestore (owner-scoped paths `users/{uid}/*`)
2. **Offline/preview fallback**: 6-month sample ledger works immediately without Firebase credentials
3. **Full CRUD**: Expenses, budgets, recurring bills, imports/exports (CSV/Excel/JSON)
4. **Live currency conversion**: Frankfurter API (free, no key)
5. **AI expense assistant**: 7 providers (OpenRouter default, Anthropic, Google AI, OpenAI, Mistral, NVIDIA, Cohere); visitor's own key (BYOK); free-first model escalation
6. **Structured chat formatting**: bullet points / numbered lists enforced in every AI response
7. **Three.js 3D charts**: optional; always-mounted canvas; WebGL fallback draws 2D chart
8. **Email report delivery**: EmailJS from browser (visitor's own key); 50KB message cap

## Tech Stack

- **Frontend**: React 19 + TypeScript + Vite 8 + Tailwind CSS v4 + lucide-react + motion
- **Backend**: Firebase Spark (Auth + Firestore)
- **Browser-direct**: AI via OpenRouter (7 providers); EmailJS; three.js CDN (3D chart); Frankfurter FX
- **Testing**: Vitest + React Testing Library + jsdom + @firebase/rules-unit-testing
- **Hosting**: GitHub Pages (static) or any static host

---

## Master Prompt (for any AI coding agent)

> Build **FinTrack**, a responsive React 19 + TypeScript + Vite + Tailwind CSS v4 personal expense tracker with Firebase Spark free-tier sync, multi-currency conversion (default INR), interactive labeled line/bar/donut charts (with optional Three.js 3D), advanced filtering, CSV/PDF/JSON backup & restore, automated `gh-pages` deployment, and zero server-side secrets. Every AI and email key is supplied by the visitor and stored only in their browser.

**Strict architectural and security rules:**

1. **Styling**: Tailwind CSS v4 with `@import "tailwindcss";` and `@custom-variant dark (&:where(.dark, .dark *));` in `src/index.css`. Fonts: Plus Jakarta Sans (display), DM Sans (body), JetBrains Mono (tabular-nums). Zero-flash boot script + `<ErrorBoundary>`.

2. **Domain & Validation** (`src/types/expense.ts`, `src/lib/validation.ts`):
   - `MAX_TITLE_LENGTH = 120`, `MAX_NOTES_LENGTH = 500`, `MAX_AMOUNT = 100_000_000`
   - `sanitizeText` strips ASCII control chars `[\u0000-\u001F\u007F]`
   - `isValidCalendarDate` verifies real UTC calendar round-trip

3. **Currency** (`src/lib/currency.ts`):
   - Fetch from `https://api.frankfurter.dev/v1/latest?base=<BASE>&symbols=...` (CORS-enabled; NOT `.app`)
   - Silent fallback to static reference rates

4. **Analytics & Charts** (`src/lib/analytics.ts`, `src/components/charts/`):
   - `SpendingTrendChart`: 6-month line/area + bar mode; budget-cap line; labels toggle; Y-axis ticks; month selector
   - `DailySpendLineChart`: cumulative vs daily burn; peak readout; hover crosshair
   - `CategoryDonutChart`: part-to-whole; horizontal proportion bars; clickable to filter Reports

5. **Filtering, CSV/Excel import & export** (`src/lib/export.ts`, `src/lib/importExpenses.ts`, `ReportsView.tsx`, `ImportExpensesModal.tsx`, `SettingsModal.tsx`):
   - Filters: category, date-period (`all`, `month`, `3m`, `6m`, `ytd`, specific month, custom range), description search, original currency, min/max amount, sort (`date-desc`, `date-asc`, `amount-desc`, `amount-asc`)
   - CSV/Excel upload: parse `.csv`/`.tsv` (formula-shield stripped) and `.xlsx` (read-excel-file/universal); auto header mapping; manual override dropdowns; duplicate detection; negative-debit conversion; batchCreateExpenses (`<= 400` writes/batch)
   - CSV export: escapes RFC-4180 cells; prepends `'` to values starting with `=`, `+`, `-`, `@`, `\t`, `\r` to prevent formula injection
   - Full JSON backup & validated restore: supports Preview Mode and chunked Firestore batches (`<= 400` writes/batch); rejects malformed/non-FinTrack/oversized (>5MB / >5,000 items) files

6. **Firebase Zero-Trust Architecture** (`src/lib/firebase.ts`, `firestore.rules`, `firebase-blueprint.json`):
   - Read config from `import.meta.env.VITE_FIREBASE_*` first (trimmed) and optional `firebase-applet-config.json` via `import.meta.glob` second
   - Export `isFirebaseConfigured` and `firebaseInitError`. Never crash at module load if keys are missing — allow Preview Mode.
   - **Never commit `firebase-applet-config.json`** (add to `.gitignore` to avoid GitHub Secret Scanning alerts)
   - Owner-scoped paths: `users/{userId}/profile/preferences`, `users/{userId}/expenses/{expenseId}`, `users/{userId}/budgets/{budgetId}`, `users/{userId}/recurring/{billId}`
   - Enforce `rules_version = '2'`; global default-deny catch-all; `request.auth.token.email_verified == true`; `request.auth.uid == userId`; strict `keys().hasAll(...)`/`keys().hasOnly(...)`/`affectedKeys().hasOnly(...)`; immutable `ownerId`/`createdAt`; `updatedAt == request.time`
   - Validate with `@firebase/eslint-plugin-security-rules`

7. **Automated Testing & Security Verification** (`src/__tests__/`):
   - Unit tests for analytics, currency formatting/fallback, date math, validation, CSV formula neutralization, JSON backup/restore validation, UI E2E CRUD/theme/filter flows, security/penetration tests (formula injection, path traversal, impossible dates, firestore.rules assertions, unconfigured Firebase fallback)
   - Integration tests for context providers, services, AI assistant
   - Security/penetration tests

8. **GitHub Pages Deployment, Checkpoints & Rollback** (`vite.config.ts`, `.github/workflows/deploy.yml`, `.github/workflows/rollback.yml`):
   - `base: './'` in `vite.config.ts`
   - `deploy.yml` triggers on `push` to `main` + `workflow_dispatch`; runs `npm run lint`, `npm run lint:rules`, `npm test`; injects the 7 `VITE_FIREBASE_*` vars from `${{ secrets.VITE_FIREBASE_* || vars.VITE_FIREBASE_* }}` during `npm run build` (the OpenRouter key is deliberately **not** passed — see `docs/05-ai-assistant.md`); fails the build if a key is found in `dist/`; verifies `./assets/` in `dist/index.html`; creates `dist/.nojekyll` and `dist/404.html`; uploads `dist/` as an artifact (30-day retention); then deploys `./dist` to `gh-pages` as an orphan commit via explicit git commands. **No checkpoint script runs** — rollback is done from GitHub.
   - `rollback.yml` (`workflow_dispatch`) validates `checkpoint_ref` and either restores `gh-pages-backup` directly or checks out a `checkpoint-*` tag; runs lint/tests/build; redeploys `gh-pages` (optionally creating a `restore/*` recovery branch)

## Implementation Order

1. Scaffold & Tooling: Initialize Vite + React + TypeScript + Tailwind v4
2. Domain & Pure Logic: `src/types/expense.ts`, `src/lib/validation.ts`, `src/lib/currency.ts`, `src/lib/analytics.ts`, `src/lib/demoData.ts`, `src/lib/export.ts`
3. Security Blueprint & Rules: `firebase-blueprint.json`, `firestore.rules`, `docs/02-security-spec.md`; verify `npm run lint:rules`
4. Firebase & State Contexts: `src/lib/firebase.ts` (safe env/glob loading); `src/services/firestoreService.ts` (structured `handleFirestoreError` & chunked backup restore); `ThemeContext.tsx`, `AuthContext.tsx` (auth watchdog); `LedgerContext.tsx`
5. UI Components & Charts: `ErrorBoundary.tsx`, `BackdropAtmosphere.tsx`, `AuthScreen.tsx`, `SpendingTrendChart.tsx`, `DailySpendLineChart.tsx`, `CategoryDonutChart.tsx`, `ExpenseModal.tsx`, `SettingsModal.tsx`, `OverviewView.tsx`, `ReportsView.tsx`, `BudgetsView.tsx`, `RecurringView.tsx`, `App.tsx`
6. Tests & CI/CD: Add all Vitest/UI/pentest suites; create `.github/workflows/deploy.yml`; verify all checks

## Deployment Process

### GitHub Pages
1. Push to `main` → GitHub Actions runs → lint → test → build → deploy to `gh-pages`
2. Settings → Pages: source = `gh-pages` branch, `/ (root)`
3. Site live at `username.github.io/FinTracker`

### Firebase Functions (Telegram attempt — not shipped)
Cloud Run service needs `roles/run.invoker` granted **per service** before it can be reached; `allUsers` cannot be added at project IAM level for this resource type. Telegram is a push channel requiring a backend; status documented but not shipped.

### Rollback
- Option A: `git revert HEAD` + push (CI redeploys)
- Option B: `git reset --hard <commit>` + force push
- Option C: GitHub Actions rollback workflow → enter commit SHA/tag

## Security Invariants (Dirty Dozen)

1. Never commit `firebase-applet-config.json`
2. `.env*` gitignored; keys from visitor's browser only
3. `deploy.yml` fails build if `sk-or-v1-…` found in `dist/`
4. Firestore owner-scoped: `request.auth.uid == userId`
5. AI keys: BYOK; visitor-supplied; stored in `localStorage`
6. EmailJS keys: BYOK; visitor-supplied; stored in `localStorage`
7. Frankfurter API — no key needed; rate-limited free tier
8. No backend of our own — static bundle only
9. Vite inlines `VITE_*` into public bundle — never put secrets there
10. GitHub Secrets: 7 `VITE_FIREBASE_*` variables only (NOT `VITE_OPENROUTER_API_KEY`)
11. EmailJS 50KB cap — body budgeted at 40KB; truncation stated explicitly
11. `.env.example` kept as docs; never committed real keys

## Key Design Decisions

1. **Optimistic Updates** — UI updates immediately; rolls back if cloud write fails
2. **Offline-First** — Local cache ensures app works without internet
3. **Real-time Sync** — Firestore subscriptions keep all devices in sync
4. **BYOK Security** — Every key supplied by visitor, stored only in their browser — zero server-side secrets
5. **Free Tier Services** — Firebase Spark + Frankfurter FX are free; AI prefers free models, escalates to paid only when every free model is rate-limited
6. **Type Safety** — TypeScript throughout ensures data consistency and catches errors early
7. **Structured AI Responses** — Enforced bullet points/numbered lists for readability

## Troubleshooting

**Blank page after deployment?** → Check GitHub Pages settings (branch: `gh-pages`, folder: `/`)

**Currency conversion not working?** → Frankfurter API may be down; fallback rates used automatically

**AI assistant not responding?** → Check provider and key in Settings → AI Assistant; error names the provider

**Cloud sync not working?** → Check Firebase credentials; ensure account email is verified

**Email reports not sending?** → Check Settings → Email Reports holds all three EmailJS values; read toast for cause (412 = not connected, 422 = template not found, 429 = rate limit, 0 = network); To field must be `{{to_email}}`

**3D chart says "WebGL unavailable"?** → That is the 2D fallback working as intended

**Telegram bot not responding?** → Not shipped. Cloud Run needs `roles/run.invoker` granted per service

---

## Quick Reference Commands

```bash
npm run dev          # start dev server
npm test             # run all tests
npm run build        # build for production
npm run lint         # TypeScript type check
```

Repository: https://github.com/amitithub/FinTracker