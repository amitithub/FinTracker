# FinTrack — Open-Source Cross-Device Expense Tracker

FinTrack is an MIT-licensed, zero-cost personal and household expense tracker built with React, TypeScript, Vite, Tailwind CSS v4, Motion, and the Firebase Spark Free Tier. Host it for free on **GitHub Pages** and access all your expense history, interactive spending reports, category budgets, multi-currency conversions (default **INR ₹**), and recurring bills seamlessly from any mobile or desktop browser.

> **Sample Preview Mode** works out of the box — no Firebase credentials required. A 6-month sample ledger loads locally so you can explore the charts, budgets, filters, and backup/restore flows immediately.

---

## Screenshots

**Figure 1.** App home screen — Main dashboard with expense overview, quick actions, and recent transactions.

![App Home](docs/screenshots/app-home.png)

**Figure 2.** AI Expense Assistant — natural-language queries about your spending, opened from the floating button in the bottom-right. Runs on OpenRouter free models, escalating to the cheapest reliable paid model when the free tier is rate limited.

![AI Assistant](docs/screenshots/ai-assistant.png)

**Figure 3.** The same assistant on a phone (left) and desktop (right) — the composer stays visible above the mobile nav bar.

| Mobile | Desktop |
|---|---|
| ![AI Assistant on mobile](docs/screenshots/ai-assistant-mobile.jpg) | ![AI Assistant on desktop](docs/screenshots/ai-assistant-desktop.png) |

---

## Architecture

```mermaid
graph TB
    subgraph "User Interface"
        A[🎨 React Components]
    end
    
    subgraph "State Management"
        B[⚡ React Context]
    end
    
    subgraph "Data Layer"
        C[💾 Local Storage]
        D[☁️ Firebase Firestore]
    end
    
    subgraph "External Services"
        E[🤖 OpenRouter AI]
        F[💱 Currency API]
    end
    
    A --> B
    B --> C
    B --> D
    B --> E
    B --> F
```

**How it works:** The user interface (React) manages state through Context providers, which coordinate between local storage for offline support, Firebase for cloud sync, OpenRouter for AI-powered expense queries, and the Frankfurter API for live currency conversion.

---

## Free & Open-Source Stack

- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS v4 + Lucide Icons + Motion
- **Cloud Sync & Auth**: Firebase Authentication (Email/Password + Google Sign-In) & Cloud Firestore (**Spark Free Tier**, zero paid plans)
- **AI Assistant**: OpenRouter models — free tier first, escalating to the cheapest reliable paid model when the free tier is rate limited (`VITE_OPENROUTER_API_KEY`)
- **Live Currency Conversion**: Open-source, keyless [Frankfurter ECB API](https://www.frankfurter.app/) with built-in offline fallback rates (9 currencies, default `INR`)
- **Hosting & CI/CD**: Free GitHub Pages static deployment to the `gh-pages` branch via `.github/workflows/deploy.yml`
- **Testing & Security Auditing**: Vitest + React Testing Library + ESLint (`@firebase/eslint-plugin-security-rules`)

---

## Architecture

```mermaid
flowchart TD
    %% User & Auth
    U[User]
    A[Firebase Auth]
    L[LedgerContext]

    %% Firestore owner-scoped paths
    F[(Cloud Firestore)]
    E[Expense CRUD]
    B[Budget CRUD]
    R[Recurring Bills]
    P[Preferences]

    %% Context -> UI
    O[Views]
    D[Demo Preview Mode]

    %% Charts & Modals
    C1[SpendingTrendChart]
    C2[DailySpendLineChart]
    C3[CategoryDonutChart]
    M1[ExpenseModal]
    M2[SettingsModal]

    U --> A
    A -.-> F
    L --> O
    L --> D
    F --> E
    F --> B
    F --> R
    F --> P
    O --> C1
    O --> C2
    O --> C3
    O --> M1
    O --> M2
    M2 --> F

    style A fill:#ffb703,color:#fff
    style F fill:#2ec4b6,color:#fff
    style L fill:#03045e,color:#fff
    style O fill:#48cae4,color:#fff
```

**Data flow:** A user authenticates via Firebase Auth, which resolves their `uid`. `LedgerContext` subscribes to owner-scoped Firestore paths (`users/{uid}/expenses`, `budgets`, `recurring`, `preferences`) and exposes them to the UI views. Charts consume the filtered ledger and render SVG line/bar/donut visualizations. `ExpenseModal` handles create/edit/delete with optimistic updates and rollback. `SettingsModal` owns JSON backup/restore and CSV/Excel import, written to Firestore in batches.

---

## Key Features

- **Full CRUD Across All Entries**:
  - **Expenses**: Create, search/filter, edit (title, amount, currency/FX rate, category, date, notes), and delete with two-step confirmation
  - **Budgets**: Set or clear an overall monthly spending cap, create/upsert category limits, edit limits and alert percentages inline
  - **Recurring Bills**: Schedule weekly/monthly/yearly bills, log one-tap payments (`Pay & Log`), edit bill details, and delete schedules
- **AI Expense Assistant**: Natural-language queries about your spending, opened from a floating button in the bottom-right corner. Runs on OpenRouter free models and escalates to the cheapest reliable paid model only when every free model is rate limited — so it keeps answering, though a share of questions do incur a small charge. See [`docs/05-ai-assistant.md`](docs/05-ai-assistant.md)
- **Cross-Device Persistence & Historical Reports**: Real-time Firestore synchronization so mobile entries appear instantly on desktop; inspect any prior month, 3M, 6M, YTD, or All History
- **Interactive Visualizations**: 6-month Spending Trend Line/Bar switcher, Monthly Spend Pace cumulative/daily line chart, live-filtered Reports line chart, and interactive category breakdown donut ring
- **CSV & Excel Expense Import**: Upload `.csv`, `.tsv`, or Excel `.xlsx` files with automatic header detection, interactive column remapping, currency normalization, duplicate detection, and atomic batch saving
- **Advanced Filtering, Backups & Exports**: Filter reports by category, date/period, description search, currency, amount bounds. Export RFC-4180 CSVs, print-ready PDFs, or take and restore full JSON ledger backups
- **Light & Dark Modes**: Accessible high-contrast fintech design with frosted-glass surfaces, translucent architectural backdrop, and synchronized light/dark/system persistence
- **Email & Google Authentication + Sample Preview**: Sign up/sign in with verified Email & Password or Google Sign-In, or explore offline via the 6-month Sample Ledger

---

## Quick Start

```bash
npm install          # Install dependencies
npm run dev          # Start development server on http://localhost:3000
npm test             # Run all Vitest unit & UI integration tests
npm run build        # Build production static bundle into ./dist
```

For detailed architecture, data flow, and deployment instructions, see [ARCHITECTURE.md](ARCHITECTURE.md).

---

## Documentation

| Doc | Covers |
|---|---|
| [docs/README.md](docs/README.md) | Documentation index — start here |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Architecture and data flow |
| [docs/05-ai-assistant.md](docs/05-ai-assistant.md) | AI assistant — models, cost, and key handling |
| [docs/Production_fintrack.md](docs/Production_fintrack.md) | End-to-end production build guide |
| [docs/06-fix-log-2026-12-01.md](docs/06-fix-log-2026-12-01.md) | Latest fix log |

Screenshots live in [`docs/screenshots/`](docs/screenshots/).

---

## AI Assistant Setup

The AI Expense Assistant uses **your own OpenRouter key, supplied in the app** — the deployed site
ships no key. Open the assistant and paste a key from <https://openrouter.ai/keys> (it starts with
`sk-or-`) into the setup screen. It is stored only in your browser and is never sent anywhere except
OpenRouter.

For local development you can skip that screen by putting a key in `.env`:

```
VITE_OPENROUTER_API_KEY="sk-or-v1-..."
```

then restart `npm run dev` — Vite reads `.env` only at startup.

**Cost note.** The assistant tries free models first and escalates to the cheapest reliable paid model
only when every free model is rate limited. OpenRouter's free tier is limited to roughly 20
requests/minute, so in practice the paid fallback is reached on a meaningful share of questions.
Individual queries cost a fraction of a cent. See [`docs/05-ai-assistant.md`](docs/05-ai-assistant.md).

> ⚠️ **Do not set `VITE_OPENROUTER_API_KEY` as a build secret for a public deployment.** Vite inlines
> `VITE_*` values into the bundle at build time, so the key becomes publicly readable in
> `dist/assets/*.js`. The deploy workflow fails the build if a key is found in `dist/`. For a public
> site, either let each visitor supply their own key (BYOK) or proxy requests through a backend. See
> [`docs/05-ai-assistant.md`](docs/05-ai-assistant.md#security-the-key-is-public-on-a-static-deployment).

---

## Firebase Console Setup (Free Spark Plan)

Before using cloud sync on your live GitHub Pages URL, complete these two free steps in the [Firebase Console](https://console.firebase.google.com/):

1. **Enable Email/Password Sign-In** (Google Sign-In is enabled by default):
   - Open **Authentication → Sign-in method → Add new provider → Email/Password** and toggle **Enable**.
2. **Allowlist Your GitHub Pages Domain**:
   - Open **Authentication → Settings → Authorized domains → Add domain** and add `<your-github-username>.github.io` (or your custom domain).

---

## Publish & Host on GitHub Pages (Free)

### Using AI Studio's GitHub Integration
1. Use the **Save to GitHub** / GitHub sync control in your AI Studio toolbar to push this project to your `FinTracker` repository.
2. Add your seven `VITE_FIREBASE_*` values under **Settings → Secrets and variables → Actions → Repository secrets** so Cloud Sync works on GitHub Pages without committing API keys. **Do not add `VITE_OPENROUTER_API_KEY`** — Vite inlines it into the public bundle, and the deploy fails if it is present. The AI Assistant takes the visitor's own key instead.
3. Trigger or wait for the **Deploy FinTrack to GitHub Pages** workflow (`.github/workflows/deploy.yml`) to finish and create the `gh-pages` branch.
4. Open **Settings → Pages → Build and deployment → Source**, choose **Deploy from a branch**, select **`gh-pages`** and folder **`/ (root)`**, then click **Save**; your site will go live at `https://<your-github-username>.github.io/FinTracker/`.

---

## License

Released under the [MIT License](LICENSE).
