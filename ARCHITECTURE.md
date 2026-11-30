# FinTrack Architecture

## System Overview

FinTrack is a full-stack expense tracking application with offline-first capabilities, real-time cloud sync, and AI-powered expense analysis.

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
└──────────────────────────┘   └──────────────────────────┘
              │                           │
              └─────────────┬─────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                     EXTERNAL SERVICES                        │
│  - OpenRouter AI (Free models first, paid fallback)         │
│  - Frankfurter API (Currency conversion - no key needed)    │
└─────────────────────────────────────────────────────────────┘
```

---

## Core Components

### 1. User Interface Layer

**Views:**
- **Overview** - Dashboard with KPIs, charts, and recent activity
- **Reports** - Detailed expense analysis with filtering and export
- **Budgets** - Budget management with alerts and progress tracking
- **Recurring** - Recurring bill scheduling and payment tracking

**Key Components:**
- Charts (SpendingTrend, DailySpend, CategoryDonut)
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

**Cloud Storage (Firebase):**
- Real-time synchronization across devices
- Owner-scoped data (users can only access their own data)
- Automatic conflict resolution

### 4. AI Service Layer

**OpenRouter Integration:**
- Free-tier models tried first; escalates to the cheapest reliable paid model only when every free model is unavailable (retired or rate limited)
- Natural-language expense queries
- Context-aware responses based on user's actual data
- `404`/`429`/`5xx` advance to the next model; `401`/`403`/`402` stop immediately since they fail identically for every model

See [`docs/05-ai-assistant.md`](docs/05-ai-assistant.md) for the model tiers and cost behaviour.

**How it works:**
1. User asks a question (e.g., "What are my top spending categories?")
2. System builds context from user's expense data
3. Context + question sent to AI model
4. AI response displayed in chat interface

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
Send to OpenRouter API
         │
         ▼
Receive AI response
         │
         ▼
Display in chat interface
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
- API keys stored as environment variables (never committed)

### API Keys
```bash
# .env.local (gitignored)
VITE_FIREBASE_API_KEY=your_key
VITE_FIREBASE_PROJECT_ID=your_project
VITE_OPENROUTER_API_KEY=your_key
```

All sensitive keys are stored in environment variables and GitHub Actions secrets.

---

## Technology Stack

**Frontend:**
- React 19 + TypeScript
- Tailwind CSS v4
- Motion (animations)
- Lucide React (icons)

**Backend:**
- Firebase Authentication
- Cloud Firestore (Spark Free Tier)

**Build & Deploy:**
- Vite (build tool)
- GitHub Pages (hosting)
- GitHub Actions (CI/CD)

**Testing:**
- Vitest (unit tests)
- React Testing Library (component tests)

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

### Local Development

```bash
npm install          # Install dependencies
npm run dev          # Start dev server (http://localhost:3000)
npm test             # Run tests
npm run build        # Build for production
```

---

## Key Design Decisions

### 1. Optimistic Updates
UI updates immediately for better UX, rolls back if cloud write fails.

### 2. Offline-First
Local cache ensures app works even without internet connection.

### 3. Real-time Sync
Firestore subscriptions keep all devices in sync automatically.

### 4. Free Tier Services
Firebase Spark and the Frankfurter API are free with no caveats. OpenRouter is free-first: the AI
assistant prefers free models and only escalates to a paid one when every free model is rate limited,
so it is *mostly* free rather than unconditionally free.

### 5. Type Safety
TypeScript throughout ensures data consistency and catches errors early.

---

## Performance Optimizations

- **React.memo** - Prevent unnecessary re-renders
- **useMemo** - Cache expensive calculations
- **useCallback** - Stable function references
- **Debounced saves** - Prevent excessive Firestore writes
- **Tree shaking** - Remove unused code in production build

---

## Testing Strategy

**Unit Tests** - Pure functions (analytics, currency, validation)
**Integration Tests** - Context providers, services
**UI Tests** - Component rendering, user interactions
**Security Tests** - Firestore rules, input sanitization

```bash
npm test              # Run all tests
npm run test:watch    # Watch mode during development
```

---

## Troubleshooting

**Blank page after deployment?**
→ Check GitHub Pages settings (branch: `gh-pages`, folder: `/`)

**Currency conversion not working?**
→ Frankfurter API may be down; fallback rates are used automatically

**AI assistant not responding?**
→ Verify `VITE_OPENROUTER_API_KEY` is set in environment

**Cloud sync not working?**
→ Check Firebase credentials and ensure email is verified

---

## License

MIT License - see [LICENSE](LICENSE) file for details.
