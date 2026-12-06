# FinTrack Architecture

## System Overview
FinTrack is an expense tracking app with offline-first capabilities, real-time cloud sync, AI-powered analysis, and client-side email reporting. **No backend secrets** — every AI and email key is supplied by the visitor and stored only in their browser, which lets the whole app deploy as a static bundle with zero leaked secrets.

```
┌─────────────────────────────────────────────────────────────┐
│                         USER INTERFACE                       │
│         React 19 + Tailwind CSS v4 │ Overview | Reports │    │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                STATE MANAGEMENT                              │
│     LedgerContext (firestore sync|optimistic updates)       │
└─────────────────────────────────────────────────────────────┘
              │                   │
              ▼                   ▼
┌─────────────────┐   ┌─────────────────┐
│   LOCAL STORAGE │   │   CLOUD STORAGE   │
│ - Demo data     │   │ - Firestore       │
│ - User prefs    │   │ - Real-time sync  │
│ - AI keys (BYOK)│   │ - Auth            │
└─────────────────┘   └─────────────────┘
              │                   │
              └───────────────►─┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│             BROWSER-DIRECT SERVICES                         │
│ - Multi-provider AI (BYOK): OpenRouter, Anthropic, Google,   │
│   OpenAI, Mistral, NVIDIA, Cohere — key in localStorage    │
│ - EmailJS — key in localStorage                             │
│ - three.js CDN (3D chart, optional, always-mounted canvas) │
│ - Frankfurter API (currency, no key)                        │
└─────────────────────────────────────────────────────────────┘
```

**No backend of our own.** All services above are called directly from the browser with a credential the visitor supplies and keeps in their own `localStorage`. This is what lets the app deploy as a static bundle with no secret in it.

## Core Components
- **UI**: Overview, Reports, Budgets, Recurring views
- **Charts**: SVG (primary: SpendingTrend, DailySpend, CategoryDonut) + Three.js 3D (optional)
- **Modals**: Expense, Import, Settings, AI Assistant
- **Contexts**: Ledger, Auth, Theme

## Data Flow
- **Adding an expense**: UI form → optimistic LedgerContext update → Firestore write → rollback on failure
- **Real-time sync**: Firestore onSnapshot → automatic UI update → local cache (debounced)
- **AI query**: User question → build context from expenses → send to selected AI provider → validate formatting (bullets/numbers) → display
- **Email report**: User clicks "Email Report" → compose totals/summary/itemised table → preview dialog → confirm send → EmailJS from browser → delivered to signed-in address

## API Keys (BYOK — Bring Your Own Key)
- **All keys stored in browser localStorage only — never in build bundle, never committed to repo**
- AI providers: OpenRouter, Anthropic, Google AI, OpenAI, Mistral, NVIDIA, Cohere
- Email: EmailJS (Service ID, Template ID, Public Key)
- Keys entered via Settings modal → saved to localStorage → used at runtime only

## Security Invariants
- **Never commit API keys** — `.env*` files are gitignored; keys come from visitor's browser
- **Firestore owner-scoped**: `users/{userId}/expenses`, `budgets`, `recurring` — users can only access their own data
- **Deploy guard**: `deploy.yml` fails build if `sk-or-v1-…` (OpenRouter key) found in `dist/`
- **No backend** — the app is a static bundle deployable to GitHub Pages or any static host

## Technology Stack
- **Frontend**: React 19 + TypeScript, Tailwind CSS v4, Motion, Lucide React
- **Browser-direct services**: AI (7 providers via OpenRouter), EmailJS (visitor key), three.js CDN (3D), Frankfurter API (currency, no key)
- **Backend**: Firebase Spark (Auth + Firestore) — sync only, no server-side code
- **Build & Deploy**: Vite (`base: './'`), GitHub Actions CI/CD, GitHub Pages hosting

## Deployment
- **GitHub Pages**: `npm run build` → GitHub Actions → `gh-pages` branch → `username.github.io/FinTracker`
- **CI/CD**: `deploy.yml` triggers on `push` to `main`; runs lint, tests, build; guards against secrets in `dist/`; deploys artifacts; Slack notifications
- **Rollback**: `rollback.yml` restores `gh-pages-backup` or checks out checkpoint tag

## Key Design Decisions
1. **Optimistic Updates**: UI updates immediately; rolls back if cloud write fails
2. **Offline-First**: Local cache ensures app works without internet
3. **Real-time Sync**: Firestore subscriptions keep all devices in sync
4. **BYOK Security**: Every key supplied by visitor, stored only in their browser — zero server-side secrets
5. **Free Tier Services**: Firebase Spark + Frankfurter FX API are free; AI prefers free models, escalates to paid only when every free model is rate-limited
6. **Type Safety**: TypeScript throughout ensures data consistency and catches errors early
7. **Structured AI Responses**: Enforced bullet points/numbered lists for readability

## Testing Strategy
- **Unit Tests**: Pure functions (analytics, currency, validation, colorPalette, threeChart, emailNotifier)
- **Integration Tests**: Context providers, services, AI assistant
- **UI Tests**: Component rendering, user interactions, mobile layout
- **Security Tests**: Firestore rules, input sanitization, key leakage

```
bash
npm test              # Run all tests
npm run test:rules    # Firestore rules tests (requires emulator)
npm run lint          # TypeScript type check
```