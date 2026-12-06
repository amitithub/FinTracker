# FinTrack — Expense Tracker

A static, offline-first expense tracker that syncs via Firebase. Deploys free to GitHub Pages.

## Quick Start

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # unit & UI tests
npm run build    # production bundle into ./dist
```

## Architecture

```mermaid
flowchart TD
  subgraph Browser ["Client"]
    UI["React + Tailwind"]
    LS["localStorage\n(AI keys, EmailJS)"]
    Chart["Three.js 3D (optional)"]
  end

  subgraph Firebase ["Firebase Cloud"]
    Auth["Auth"]
    FS["Firestore\nusers/{uid}/*"]
    CF["Cloud Functions\n(Node 22)"]
  end

  subgraph GitHub ["GitHub Actions"]
    CI["lint → test → build → deploy"]
    Pages["GitHub Pages\n(gh-pages)"]
  end

  UI -->|input| LS
  UI -->|AI queries| CF
  UI -->|Telegram| CF
  UI -->|EmailJS| Browser
  LS -->|sync| FS
  CF -->|AI responses| UI
  CF -->|Telegram notif| UI
  CF -->|Email reports| UI
  CI -->|deploy| Pages
```

## Features

- **Expenses** — add, edit, search, delete with multi-currency conversion
- **Budgets** — monthly cap + per-category limits with alerts
- **Recurring bills** — weekly/monthly/yearly, one-tap pay-and-log
- **Reports** — trends, category breakdown, spend pace; CSV/PDF/JSON export
- **3D spending trend** — optional Three.js; WebGL fallback draws 2D chart
- **Email reports** — EmailJS from browser (visitor's own key); 50KB cap; no attachment
- **AI assistant** — natural-language expense queries; 7 providers; bullet/number formatting enforced
- **Light & dark mode** — system preference persistence
- **Offline-first** — 6-month sample ledger works without Firebase

## Optional Integrations

| Feature | Configure in | Get credentials |
|---------|-------------|-----------------|
| AI assistant | Settings → AI Assistant | 7 providers; key stays in browser |
| Email reports | Settings → Email Reports | emailjs.com; key stays in browser |

> **Never commit API keys.** Vite inlines `VITE_*` into the public bundle. All keys (AI, EmailJS) are supplied by the visitor and stored only in browser `localStorage`. The deploy fails if a key is found in `dist/`.

## Documentation

- [`ARCHITECTURE.md`](../ARCHITECTURE.md) — system design, data flow, security
- [`docs/03-implementation-plan.md`](docs/03-implementation-plan.md) — phased plan and delivery status
- [`docs/05-ai-assistant.md`](docs/05-ai-assistant.md) — 7 providers, model tiers, key handling
- [`docs/07-visualizations.md`](docs/07-visualizations.md) — chart rules, colour palettes, 3D
- [`docs/08-email-and-notifications.md`](docs/08-email-and-notifications.md) — EmailJS setup, Telegram status
- [`docs/Production_fintrack.md`](docs/Production_fintrack.md) — full production build guide

## Quick Reference

```bash
npm run dev          # start dev server
npm test             # run all tests (187+ passing)
npm run build        # production build
npm run lint         # TypeScript type check
```

Source: https://github.com/amitithub/FinTracker