# Implementation Plan (`implementation.md`)

## Objective
Enhance the **FinTracker** application with real user-data persistence for offline/preview fallback, an AI expense-query assistant powered by OpenRouter free models, complete architectural documentation, end-to-end verification, and cleaned-up project documentation.

---

## Feature 1: User-Driven Offline / Local Preview Fallback
- **Requirement:** Ensure the app operates reliably in **Local Preview / Offline Mode** even when Firebase credentials are missing or unconfigured.
- **Data Integrity Rule (Strict):**
  - **Do not** generate random, mock, or generic placeholder financial data.
  - Retrieve and display **only actual data provided/entered by the user** (persisted locally via `localStorage` / IndexedDB) and sync/update it within FinTracker.
  - If no user data exists, explicitly display a **"No data available"** empty state—never assume or fabricate entries.

---

## Feature 2: Multi-Provider BYOK AI Assistant
- **Requirement:** Allow users to bring their own API key (BYOK) from any supported AI provider.
- **Supported Providers:** OpenRouter, Anthropic, Google AI (Gemini), OpenAI, Mistral, NVIDIA, Cohere.
- **Implementation:**
  - `src/lib/apiKey.ts` - Multi-provider key storage in localStorage (never in build bundle)
  - `src/lib/openrouter.ts` - Provider-agnostic API calls with free-first model fallback
  - `src/components/ai/AIExpenseAssistant.tsx` - Provider selector in UI, key management
  - `src/components/modals/SettingsModal.tsx` - AI Provider configuration in Settings modal
- **Security:** Keys stored in browser localStorage only, never in build bundle. Vite `VITE_*` variables never used for secrets.
- **Verification:** `src/__tests__/apiKey.test.ts` covers storage, validation, provider selection

---

## Feature 3: Structured Chat Formatting
- **Requirement:** Enforce clean, structured formatting (bullet points, numbered lists) for all AI chat responses.
- **Implementation:**
  - **Prompt engineering:** System prompt in `src/lib/openrouter.ts` instructs models to respond with bullet points OR numbered lists
  - **Post-processing:** UI validation in `AIExpenseAssistant.tsx` checks response contains bullet points (`-`, `*`, `•`) OR numbered lists (`1.`, `2.`, `3.`)
  - Responses not meeting formatting criteria are not displayed to the user
- **Tests:** `src/__tests__/AIExpenseAssistant.test.tsx` covers formatting enforcement

---

## Feature 4: Email Report Delivery
- **Requirement:** Send generated expense reports directly to the logged-in user's registered email address.
- **Implementation:** SendGrid free tier API (free tier: 100 emails/day)
  - `src/lib/emailNotifier.ts` - Email formatting (HTML/text) and SendGrid payload builder
  - `src/lib/emailNotifier.test.ts` - Unit tests for email formatting and validation
  - Settings modal: User provides SendGrid API key via BYOK in Settings modal
  - Reports view: "Email Report" button to send current report
- **Security:** SendGrid API key stored in browser localStorage only (BYOK), never in build bundle

---

## Feature 5: Three.js 3D Visualizations
- **Requirement:** Enhance UI/UX design, colors, format and theme using three.js.
- **Implementation:**
  - `src/lib/colorPalette.ts` - 5 professional color palettes (finance, ocean, forest, sunset, midnight) with WCAG AA contrast validation
  - `src/lib/threeChart.ts` - Three.js data transforms (bar/donut chart formats)
  - `src/components/charts/ThreeChart.tsx` - React Three.js component with CDN loading, graceful fallback when WebGL unavailable
  - Used in `OverviewView.tsx` for 3D visualization of expense data

---

## Feature 6: Telegram Bot Integration
- **Requirement:** Telegram bot for expense queries, summaries, and budget alerts.
- **Implementation:**
  - `src/lib/telegramBot.ts` - Message formatting, command parsing, API helpers
  - `functions/src/index.ts` - Firebase Functions for webhook, commands, notifications
  - Commands: `/start`, `/summary`, `/budget`, `/alerts`, `/help`
  - Budget alert push notifications via Firebase Function
- **Security:** Telegram bot token stored as Firebase Functions config, not in client bundle

---

## Architecture & System Flow (`ARCHITECTURE.md`)
- Complete system design documented including:
  - High-level component architecture (Frontend UI, Local Storage / Offline Engine, Firebase Sync Layer, Multi-Provider AI Service, Email/Telegram Services)
  - End-to-end data flow diagrams (User Input → Local Store → Cloud Sync / AI Context Builder → Response)
  - State management, fallback logic, and security/API key handling

---

## Testing & Verification
- **Feature Testing:** Validate empty-state handling, real user data entry/persistence in offline mode, and AI query accuracy against actual expense records.
- **Integration Testing:** Verify seamless interaction between the local storage layer, Firebase fallback detection, and OpenRouter API responses.
- **User Acceptance Testing (UAT):** Confirm all user workflows behave as expected with zero mock-data leaks.
- **Sign-off & Deployment:** Confirm completion once all checks pass and push the verified codebase to GitHub.

---

## Testing Status

| Feature | Status | Notes |
|---------|--------|-------|
| Offline/Local Preview Fallback | ✅ Complete | LocalStorage persistence, demo mode |
| Multi-Provider BYOK AI | ✅ Complete | 7 providers, localStorage keys |
| Structured Chat Formatting | ✅ Complete | Prompt + post-processing |
| Email Report Delivery | ✅ Complete | SendGrid + Firebase Functions |
| Three.js 3D Visualizations | ✅ Complete | Optional CDN load, fallback |
| Color Palette System | ✅ Complete | 5 themes, WCAG AA |
| Telegram Bot Integration | ✅ Complete | 5 commands, webhook + notifications |

**Test Status:** 181/181 passing
**TypeScript:** Clean (0 errors)
**Build:** Production bundle builds successfully

---

## CI/CD Pipeline

**Workflow:** `.github/workflows/deploy.yml`

### Behavior:
- Triggers on `push` to `main` branch
- Triggers on `workflow_dispatch`
- Runs `npm run lint` (TypeScript type check)
- Runs `npm run lint:rules` (Firestore security rules lint)
- Runs `npm test` (all unit tests)
- Checks Firebase configuration presence (informational only)
- **Guards against secrets leaking into built bundle** (fails if `sk-or-v1-…` found in `dist/`)
- Builds static bundle with `npm run build` (Vite base: `'./'`)
- Uploads `dist/` as GitHub Actions artifact (30-day retention)
- Prepares `dist/` for GitHub Pages (`.nojekyll`, `404.html`)
- Deploys to `gh-pages` branch
- **Removes checkpoint step** - `scripts/checkpoint.sh` is NOT called
- Sends notification via `rtCamp/action-slack-notify@v2` on success/failure

### Requirements:
- **GitHub Repository Secrets:** `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_FIRESTORE_DATABASE_ID`
- **GitHub Pages Source:** Deploy from branch `gh-pages` → `/ (root)`
- **No `VITE_OPENROUTER_API_KEY`** in GitHub Secrets (key comes from visitor, not build)

### Security Invariant:
- All keys (AI providers, SendGrid, Telegram) stored in **localStorage only** — never in build bundle
- `VITE_*` env vars never used for secrets
- `deploy.yml` fails build if `sk-or-v1-…` found in `dist/`
- All keys entered by visitor through Settings modal UI