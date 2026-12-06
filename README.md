# FinTrack — Open-Source Cross-Device Expense Tracker

FinTrack is a free, MIT-licensed expense tracker for personal and household use. Log your spending,
set budgets, watch your trends, and ask questions about your money in plain English. It syncs across
devices through Firebase and runs in any mobile or desktop browser.

Built with React 19, TypeScript, Vite, Tailwind CSS v4 and the Firebase free tier. Deploys free to
GitHub Pages — or any static host.

> **Try it without an account.** *Sample Preview Mode* loads a 6-month sample ledger in your browser —
> no Firebase setup needed — so you can explore the charts, budgets, and reports straight away.

## Architecture

```mermaid
flowchart TD
    subgraph Browser ["Client Browser"]
        UI["React 19 UI\n(Tailwind CSS v4)"]
        localStorage["localStorage\n(keys: AI keys, EmailJS config)"]
        ThreeChart["Three.js 3D Charts"]
        SVGChart["SVG Charts"]
    end

    subgraph Firebase ["Firebase Cloud"]
        Auth["Firebase Auth"]
        Firestore["Cloud Firestore\nusers/{uid}/{collection}"]
        Functions["Cloud Functions\n(Node 22, 2nd Gen)"]
    end

    subgraph GitHub ["GitHub Actions"]
        CI["CI/CD Pipeline\nlint → test → build → deploy"]
        Pages["GitHub Pages\n(gh-pages branch)"]
    end

    UI -->|user input| localStorage
    UI -->|AI queries| Functions
    UI -->|Telegram webhook| Functions
    UI -->|EmailJS send| Browser
    localStorage -->|sync| Firestore
    Functions -->|AI responses| UI
    Functions -->|Telegram notifications| UI
    Functions -->|Email reports| UI
    CI -->|deploy| Pages
```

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
- **Reports** — spending trends, category breakdowns, spend pace, filtered by month, 3M, 6M, YTD, or all
  history, with CSV / PDF export
- **3D spending trend** — an optional three.js view of the last six months, with a 2D fallback where
  WebGL is unavailable
- **Email reports** — send the itemised report to your own address via EmailJS
- **Import & export** — CSV, TSV, and Excel import; CSV export, print-ready PDFs, and JSON backup/restore
- **AI assistant** — natural-language questions about your spending, on a provider of your choosing
- **Light & dark mode**, plus a 6-month sample ledger for offline exploration

---

## Quick Start

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # unit & UI tests
npm run build    # production bundle into ./dist
```

### Optional integrations

Both are opt-in and configured in the app; neither is needed to use FinTrack.

| Feature | Where to configure | Get credentials |
|---|---|---|
| **AI assistant** | Settings → AI Assistant | Pick any of seven providers — see [docs/05-ai-assistant.md](docs/05-ai-assistant.md) |
| **Email reports** | Settings → Email Reports | [emailjs.com](https://www.emailjs.com/) — see [docs/08-email-and-notifications.md](docs/08-email-and-notifications.md) |

---

## AI Assistant

The assistant runs on **your own API key**, entered in the app and stored only in your browser — the
deployed site ships no key. Seven providers are supported: OpenRouter (default), OpenAI, Anthropic,
Google AI (Gemini), Mistral, NVIDIA NIM and Cohere.

On OpenRouter it runs on free models, and falls back to the cheapest paid model only when the free tier
is rate limited, so a share of questions cost a fraction of a cent. See
[docs/05-ai-assistant.md](docs/05-ai-assistant.md).

> ⚠️ **Never put this key in a deployed build.** Vite bakes `VITE_*` values into the public bundle, so
> a key set in `.env` or as a GitHub secret becomes publicly readable. The deploy fails if a key is
> found in the bundle.

---

## Email Reports

Reports are sent from the browser with EmailJS, so the site stays static and no server is needed. Add
your Service ID, Template ID and Public Key in **Settings → Email Reports**, then use **Email Report**
in Reports — you review the recipient, subject and body before anything is sent.

**There is no attachment:** EmailJS caps the combined message size at 50KB, so the itemised table
travels in the body and states plainly if it was truncated. See
[docs/08-email-and-notifications.md](docs/08-email-and-notifications.md).

---

## Deploy

The app is a static bundle, so any static host works (Netlify, Vercel, Cloudflare Pages, S3). The
repository ships a GitHub Pages workflow.

1. Push this repository to GitHub.
2. Add your `VITE_FIREBASE_*` values under **Settings → Secrets and variables → Actions**.
   Do **not** add `VITE_OPENROUTER_API_KEY`.
3. Run the **Deploy FinTrack to GitHub Pages** workflow — it runs lint and tests, builds, and publishes
   to the `gh-pages` branch.
4. Under **Settings → Pages**, set the source to the `gh-pages` branch, `/ (root)` folder.

Then, in the [Firebase Console](https://console.firebase.google.com/), enable **Email/Password**
sign-in and add `<your-username>.github.io` to **Authorized domains**.

Full guide: [docs/Production_fintrack.md](docs/Production_fintrack.md).

---

## Documentation

- [docs/README.md](docs/README.md) — documentation index
- [ARCHITECTURE.md](ARCHITECTURE.md) — architecture and data flow
- [docs/05-ai-assistant.md](docs/05-ai-assistant.md) — AI providers, models, key handling
- [docs/07-visualizations.md](docs/07-visualizations.md) — chart and colour rules
- [docs/08-email-and-notifications.md](docs/08-email-and-notifications.md) — email reports, Telegram status
- [docs/Production_fintrack.md](docs/Production_fintrack.md) — full production build guide

---

## License

Released under the [MIT License](LICENSE).
