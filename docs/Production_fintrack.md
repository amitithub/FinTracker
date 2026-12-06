# FinTrack — Production Build Guide

FinTrack is a static expense tracker built with React 19 + Vite, styled with Tailwind CSS v4, and synced via Firebase. It deploys free to GitHub Pages.

**Zero backend secrets.** All API keys (AI providers, EmailJS) are supplied by the visitor in the app's Settings and stored only in browser `localStorage`. They are never in the build bundle.

---

## Tech Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| Frontend | React 19 + TypeScript | UI & state |
| Styling | Tailwind CSS v4 | UI framework |
| Build | Vite | Build tool (`base: './'`) |
| Backend | Firebase Spark (free) | Auth, Firestore |
| AI | OpenRouter + 6 more providers | Natural-language queries (visitor key) |
| Email | EmailJS | Report delivery (visitor key) |
| 3D chart | three.js CDN | Optional 3D spending trend |
| Currency | Frankfurter API | Live FX rates (no key) |
| Testing | Vitest + React Testing Library | Unit & UI tests |
| Hosting | GitHub Pages | Static site |

---

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Start dev server (http://localhost:3000)
npm run dev

# 3. Run tests
npm test

# 4. Build for production
npm run build   # output: ./dist

# 5. Preview build
npm run preview
```

---

## Environment

Create `.env.local` (gitignored — never commit secrets):

```
VITE_FIREBASE_API_KEY=your_key
VITE_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your_project_id
VITE_FIREBASE_STORAGE_BUCKET=your_project.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
VITE_FIREBASE_APP_ID=your_app_id
VITE_FIREBASE_FIRESTORE_DATABASE_ID=(default)
```

> **Never add `VITE_OPENROUTER_API_KEY` here.** Vite inlines `VITE_*` values into the public bundle. AI keys are entered by the visitor in Settings → AI Assistant and stay in the browser.

---

## Deploy to GitHub Pages

1. **Push repository** to GitHub.
2. **Add GitHub Secrets** under Settings → Secrets and variables → Actions:
   - `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`
   - `VITE_FIREBASE_FIRESTORE_DATABASE_ID`
   - Do **not** add `VITE_OPENROUTER_API_KEY`.
3. **Push to `main`** — CI/CD runs lint → tests → build → deploy to `gh-pages`.
4. **Configure Pages**: Settings → Pages → Source: `gh-pages` branch, `/ (root)` folder.
5. **Firebase Console**: enable Email/Password + Google; add `*.github.io` to Authorized domains.

Site live at `https://<username>.github.io/FinTracker/`.

---

## Rollback a Bad Deployment

```bash
# Option A: revert last commit
git revert HEAD
git push origin main   # CI redeploys

# Option B: reset to a known-good commit
git reset --hard <commit-hash>
git push --force origin main

# Option C: GitHub Actions rollback workflow
# Actions → Rollback FinTrack Deployment → enter commit SHA
```

---

## Security

- All keys (AI providers, EmailJS) stored in browser `localStorage` — never committed, never in build
- `.env*` gitignored; `.env.example` kept as documentation
- `deploy.yml` fails build if `sk-or-v1-…` (OpenRouter key) found in `dist/`
- Firestore rules enforce owner-scoped access (`users/{userId}/*`)

---

## Feature Development Workflow

```bash
git checkout -b feature/my-feature
# implement + tests
npm test
npm run lint
git add .
git commit -m "feat: my feature"
git push origin feature/my-feature
# Create Pull Request → merge to main → CI deploys
```

---

## License

MIT License — see `LICENSE`.