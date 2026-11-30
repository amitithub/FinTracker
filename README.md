# FinTrack — Open-Source Cross-Device Expense Tracker

FinTrack is a free, MIT-licensed expense tracker for personal and household use. Log your spending,
set budgets, watch your trends, and ask questions about your money in plain English. It syncs across
devices through Firebase and runs in any mobile or desktop browser.

Built with React, TypeScript, Vite, Tailwind CSS, and the Firebase free tier. Deploys free to GitHub
Pages.

> **Try it without an account.** *Sample Preview Mode* loads a 6-month sample ledger in your browser —
> no Firebase setup needed — so you can explore the charts, budgets, and reports straight away.

---

## Screenshots

**Home** — dashboard with your overview, quick actions, and recent transactions.

![App Home](docs/screenshots/app-home.png)

**AI Assistant** — ask about your spending in plain English.

![AI Assistant](docs/screenshots/ai-assistant.png)

---

## Features

- **Expenses** — add, edit, search, and delete, with multi-currency entry and automatic conversion
- **Budgets** — an overall monthly cap plus per-category limits with alert thresholds
- **Recurring bills** — schedule weekly, monthly, or yearly bills and log payments in one tap
- **Reports** — spending trends, category breakdowns, spend pace, filtered by month, 3M, 6M, YTD, or all history
- **Import & export** — CSV, TSV, and Excel import; CSV export, print-ready PDFs, and JSON backup/restore
- **AI assistant** — natural-language questions about your spending
- **Light & dark mode**, plus a 6-month sample ledger for offline exploration

---

## Quick Start

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # unit & UI tests
npm run build    # production bundle into ./dist
```

---

## AI Assistant

The assistant uses **your own OpenRouter key**, entered in the app and stored only in your browser —
the deployed site ships no key. Get one free at [openrouter.ai/keys](https://openrouter.ai/keys).

It runs on free models and falls back to the cheapest paid model only when the free tier is rate
limited, so a share of questions cost a fraction of a cent. See
[docs/05-ai-assistant.md](docs/05-ai-assistant.md).

> ⚠️ **Never put this key in a deployed build.** Vite bakes `VITE_*` values into the public bundle, so
> a key set in `.env` or as a GitHub secret becomes publicly readable. The deploy fails if a key is
> found in the bundle.

---

## Deploy to GitHub Pages

1. Push this repository to GitHub.
2. Add your `VITE_FIREBASE_*` values under **Settings → Secrets and variables → Actions**.
   Do **not** add `VITE_OPENROUTER_API_KEY`.
3. Run the **Deploy FinTrack to GitHub Pages** workflow — it publishes to the `gh-pages` branch.
4. Under **Settings → Pages**, set the source to the `gh-pages` branch, `/ (root)` folder.

Then, in the [Firebase Console](https://console.firebase.google.com/), enable **Email/Password**
sign-in and add `<your-username>.github.io` to **Authorized domains**.

---

## Documentation

- [docs/README.md](docs/README.md) — documentation index
- [ARCHITECTURE.md](ARCHITECTURE.md) — architecture and data flow
- [docs/Production_fintrack.md](docs/Production_fintrack.md) — full production build guide

---

## License

Released under the [MIT License](LICENSE).
