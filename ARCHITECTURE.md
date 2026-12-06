# FinTrack Architecture

## System Overview

FinTrack is an expense tracking application with offline-first capabilities, real-time cloud sync, AI-powered expense analysis, and client-side email reporting.

```
┌─────────────────────────────────────────────────────────────┐
│                         USER INTERFACE                       │
│              React + TypeScript + Tailwind CSS               │
│         Overview | Reports | Budgets | Recurring            │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                      STATE MANAGEMENT                        │
│              React Context (LedgerContext)                   │
│         Real-time sync | Optimistic updates | Rollback      │
└─────────────────────────────────────────────────────────────┘
                            │
              ┌─────────────┴─────────────┐
              │                           │
              ▼                           ▼
┌──────────────────────────┐   ┌──────────────────────────┐
│    LOCAL STORAGE         │   │    CLOUD STORAGE         │
│  - Demo mode data        │   │  - Firebase Firestore    │
│  - Offline cache         │   │  - Real-time sync        │
│  - User preferences      │   │  - Authentication        │
│  - BYOK API keys         │   │                          │
└──────────────────────────┘   └──────────────────────────┘
              │                           │
              └─────────────┬─────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                 BROWSER-DIRECT SERVICES                      │
│  - Multi-provider AI (OpenRouter, Anthropic, Google,        │
│    OpenAI, Mistral, NVIDIA, Cohere) — visitor's own key     │
│  - EmailJS (expense report delivery) — visitor's own key    │
│  - Frankfurter API (currency conversion — no key)           │
│  - three.js from CDN (3D chart; optional)                   │
└─────────────────────────────────────────────────────────────┘
```

There is **no backend of our own**. Every service above is called directly from the
browser with a credential the visitor supplies and keeps in their own `localStorage`.
That is what lets the whole app deploy as a static bundle with no secret in it — see
[`docs/05-ai-assistant.md`](docs/05-ai-assistant.md) for why that constraint exists.

---

## Core Components

### 1. User Interface Layer

**Views:**
- **Overview** - Dashboard with KPIs, charts, and recent activity
- **Reports** - Detailed expense analysis with filtering and export
- **Budgets** - Budget management with alerts and progress tracking
- **Recurring** - Recurring bill scheduling and payment tracking

**Key Components:**
- Charts (SpendingTrend, DailySpend, CategoryDonut, ThreeChart 3D)
- Modals (Expense, Import, Settings, AI Assistant)
- Navigation (Desktop sidebar, Mobile bottom bar)

### 2. State Management Layer

**React Context Providers:**

**AuthProvider** - Handles authentication
- Firebase Auth (Email/Password + Google)
- Demo mode toggle
- User session management

**LedgerProvider** - Core expense data
- CRUD operations (Create, Read, Update, Delete)
- Real-time Firestore subscriptions
- Optimistic updates with rollback on error
- Currency conversion and FX rates
- Import/export functionality

**ThemeProvider** - Theme state
- Light/Dark/System mode
- Persistence to localStorage

### 3. Data Storage Layer

**Local Storage:**
- Demo mode data (works without Firebase)
- Cloud data cache (offline resilience)
- User preferences
- AI provider keys (BYOK - stored in browser only)

**Cloud Storage (Firebase):**
- Real-time synchronization across devices
- Owner-scoped data (users can only access their own data)
- Automatic conflict resolution

### 4. AI Service Layer

**Multi-Provider AI (BYOK):**
- Supported providers: OpenRouter, Anthropic, Google AI, OpenAI, Mistral, Nvidia, Cohere
- User supplies own API key (BYOK) stored in browser localStorage
- Free-tier models tried first; escalates to cheapest paid model only when every free model is unavailable
- Natural-language expense queries with context-aware responses
- `404`/`429`/`5xx` advance to next model; `401`/`403`/`402` stop immediately

**Structured Response Formatting:**
- System prompt instructs models to respond with bullet points or numbered lists
- Post-processing validation ensures response format compliance
- Fallback message for non-compliant responses

See [`docs/05-ai-assistant.md`](docs/05-ai-assistant.md) for model tiers and cost behaviour.

**How it works:**
1. User asks a question (e.g., "What are my top spending categories?")
2. System builds context from user's expense data
3. Context + question sent to AI model
4. AI response displayed in chat interface

---

### 5. Communication Services

**Email reports — EmailJS (implemented):**
- Sent from the browser; no backend and no server-side secret
- Service ID, Template ID and Public Key supplied by the visitor, kept in `localStorage`
- The itemised table travels in the message body, bounded to respect EmailJS's 50KB cap
- Two-step flow: compose and review, then send
- Full detail: [`docs/08-email-and-notifications.md`](docs/08-email-and-notifications.md)

**Telegram bot — not shipped:**
- `src/lib/telegramBot.ts` (formatting, command parsing, chat-ID validation) is written and tested
- `functions/` holds a Firebase Functions project that was deployed but could not be reached:
  Cloud Functions 2nd Gen runs on Cloud Run, which refuses unauthenticated requests unless
  `roles/run.invoker` is granted **per service**
- Telegram is a push channel, so it needs a backend regardless; it is documented rather than claimed
- Status and the work required: [`docs/08-email-and-notifications.md`](docs/08-email-and-notifications.md)

---

### 6. Visualization Layer

**SVG charts (primary):**
- `SpendingTrendChart` — 6-month line/area, bar mode, budget-cap reference line
- `DailySpendLineChart` — cumulative vs daily burn
- `CategoryDonutChart` — part-to-whole, **clickable to filter Reports**

**Three.js 3D chart (optional):**
- `ThreeChart` renders the 3D spending trend, loaded from a CDN
- The `<canvas>` is always mounted; status is an overlay, so a WebGL-less browser still gets a
  canvas-2D chart rather than a dead placeholder
- Rotates slowly, pauses on hover, and honours `prefers-reduced-motion`
- **Only the spending trend is 3D.** A 3D category donut was removed because the SVG donut is
  strictly better at that job — it is clickable, uses the app's category colours, and needs no WebGL

**Colour:**
- Assignment is by the colour's job: an **ordinal ramp** (one hue, light → dark) for ordered time,
  the **categorical** category palette for identity
- Dark mode derives its own steps rather than inverting the light values
- Full rules and the validator command: [`docs/07-visualizations.md`](docs/07-visualizations.md)
- Applied across all chart types

---

## Data Flow

### Adding an Expense

```
User clicks "Add Expense"
         │
         ▼
ExpenseModal opens → User fills form → Submits
         │
         ▼
LedgerContext.addExpense()
         │
         ├─► UI updates immediately (optimistic)
         │
         └─► Firestore write attempt
                  │
                  ├─► Success → Keep update
                  │
                  └─► Failure → Rollback UI, show error
```

### Real-time Sync

```
Component mounts
         │
         ▼
Subscribe to Firestore (onSnapshot)
         │
         ▼
Any change in Firestore → Automatic UI update
         │
         ▼
Update local cache (debounced)
```

### AI Query Flow

```
User types question in AI chat
         │
         ▼
Build context from expenses
         │
         ▼
Send to selected AI provider API
         │
         ▼
Receive AI response
         │
         ▼
Validate formatting (bullets/numbers)
         │
         ▼
Display in chat interface
```

### Email Report Flow

```
User clicks "Email Report" in Reports view
         │
         ▼
Compose: totals, category summary, itemised table
         │
         ▼
Preview dialog — recipient, subject, body all editable
         │
         ▼
User confirms "Send email"
         │
         ▼
EmailJS API from the browser (visitor's own public key)
         │
         ▼
Email delivered to the signed-in address
```

The body is capped at a 40KB budget so the whole payload stays under EmailJS's
50KB ceiling; if the table had to be truncated, the email says so. See
[`docs/08-email-and-notifications.md`](docs/08-email-and-notifications.md).

### Telegram Bot Flow (not shipped)

Documented for reference only. Telegram needs a backend — the Cloud Run service
must have `roles/run.invoker` granted per service before it can be reached.

```
User sends command to Telegram bot
         │
         ▼
Telegram webhook → Firebase Function (telegramWebhook)
         │
         ▼
Parse command (/summary, /budget, /alerts, /help)
         │
         ▼
Query Firestore for user data
         │
         ▼
Format response (Markdown)
         │
         ▼
Send response via Telegram Bot API
```

---

## Security

### Authentication
- Email/Password with verification
- Google OAuth
- Session persistence

### Data Protection
- Firestore security rules enforce owner-only access
- Users can only read/write their own data
- API keys stored in browser localStorage (never committed to repo or build)

### API Keys (BYOK - Bring Your Own Key)
```bash
# .env.local (gitignored) - for local development only
VITE_FIREBASE_API_KEY=your_key
VITE_FIREBASE_PROJECT_ID=your_project
VITE_OPENROUTER_API_KEY=your_key
```

**Production:** Keys supplied by visitor, stored in browser localStorage only. Never in build bundle.

### Build Guard
- `deploy.yml` fails build if `sk-or-v1-…` (OpenRouter key) found in `dist/`
- No Release or archive published with built bundle
- Checkpoint script creates git backup only (no artifacts)

---

## Technology Stack

**Frontend:**
- React 19 + TypeScript
- Tailwind CSS v4
- Motion (animations)
- Lucide React (icons)
- three.js r128 (CDN, loaded only for the 3D chart)

**Backend (Firebase, Spark free tier):**
- Firebase Authentication
- Cloud Firestore
- No other backend: the app is a static bundle

**Browser-direct services (each with the visitor's own key):**
- AI: OpenRouter, Anthropic, Google AI, OpenAI, Mistral, NVIDIA NIM, Cohere
- Email: EmailJS

**Diagnostic only:**
- `functions/` (Firebase Functions, Node 22, 2nd Gen) — the Telegram attempt; see
  [`docs/08-email-and-notifications.md`](docs/08-email-and-notifications.md)
- Frankfurter API (currency - no key needed)

**Build & Deploy:**
- Vite (build tool, `base: './'`)
- GitHub Pages (hosting)
- GitHub Actions (CI/CD)

**Testing:**
- Vitest (unit tests)
- React Testing Library (component tests)
- @firebase/rules-unit-testing (rules tests)

---

## Deployment

### GitHub Pages Workflow

```
Push to main branch
         │
         ▼
GitHub Actions triggers
         │
         ▼
Install dependencies (npm ci)
         │
         ▼
Run tests (npm test)
         │
         ▼
Build production bundle (npm run build)
         │
         ▼
Deploy to gh-pages branch
         │
         ▼
Site live at username.github.io/FinTracker
```

### CI/CD Pipeline (`.github/workflows/deploy.yml`)
- Lint: `npm run lint` + `npm run lint:rules`
- Test: `npm test` (147 tests passing)
- Build: `npm run build` (Vite, `base: './'`)
- Guard: Fail if `sk-or-v1-…` found in `dist/`
- Artifact: Upload `dist/` for debugging (30-day retention)
- Deploy: Push to `gh-pages` branch

### Rollback
- `rollback.yml` restores `gh-pages-backup` or checks out checkpoint tag
- Manual trigger via GitHub Actions UI

---

## Key Design Decisions

### 1. Optimistic Updates
UI updates immediately for better UX, rolls back if cloud write fails.

### 2. Offline-First
Local cache ensures app works even without internet connection.

### 3. Real-time Sync
Firestore subscriptions keep all devices in sync automatically.

### 4. BYOK (Bring Your Own Key) Security
Every AI provider key and the EmailJS credentials are supplied by the visitor and stored only in
their browser. There are **zero server-side secrets**, which is what allows the app to be a static
bundle that cannot leak a key.

### 5. Free Tier Services
Firebase Spark and the Frankfurter FX API are free with no caveats. AI is free-first — it prefers free
models and escalates to a paid one only when every free model is rate limited, so it is *mostly* free
rather than unconditionally free. Email uses EmailJS's free tier.

### 6. Type Safety
TypeScript throughout ensures data consistency and catches errors early.

### 7. Structured AI Responses
Enforced bullet points/numbered lists for readability.

---

## Performance Optimizations

- **React.memo** - Prevent unnecessary re-renders
- **useMemo** - Cache expensive calculations
- **useCallback** - Stable function references
- **Debounced saves** - Prevent excessive Firestore writes
- **Tree shaking** - Remove unused code in production build
- **Three.js CDN** - Load only when visualization used

---

## Testing Strategy

**Unit Tests** - Pure functions (analytics, currency, validation, colorPalette, threeChart, telegramBot, emailNotifier)
**Integration Tests** - Context providers, services, AI assistant
**UI Tests** - Component rendering, user interactions, mobile layout
**Security Tests** - Firestore rules, input sanitization, key leakage

```bash
npm test              # Run all tests (187 passing)
npm run test:watch    # Watch mode during development
npm run test:rules    # Firestore rules tests (requires emulator)
npm run lint          # TypeScript type check
```

---

## Troubleshooting

**Blank page after deployment?**
→ Check GitHub Pages settings (branch: `gh-pages`, folder: `/`)

**Currency conversion not working?**
→ Frankfurter API may be down; fallback rates are used automatically

**AI assistant not responding?**
→ Check the provider and key in Settings → AI Assistant. The error names the provider; a rejected key
says so. Gemini, Anthropic and Cohere each have their own wire format — see
[`docs/05-ai-assistant.md`](docs/05-ai-assistant.md).

**Cloud sync not working?**
→ Check Firebase credentials and ensure the account's email is verified.

**Email reports not sending?**
→ Check Settings → Email Reports holds all three EmailJS values, then read the toast: it names the
cause (a not-connected service is `412`, a missing template is `422`, rate limiting is `429`, and the
Template's To field must be `{{to_email}}`). See
[`docs/08-email-and-notifications.md`](docs/08-email-and-notifications.md).

**3D chart says "WebGL unavailable"?**
→ That is the 2D fallback working as intended, not a fault. WebGL may be disabled by the browser,
blocked by the driver, or unavailable in the current context; the chart still draws.

**Telegram bot not responding?**
→ Not shipped. The Cloud Run service needs `roles/run.invoker` granted **per service** before anything
can reach it. See [`docs/08-email-and-notifications.md`](docs/08-email-and-notifications.md).

---

## License

MIT License - see [LICENSE](LICENSE) file for details.