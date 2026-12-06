# FinTrack Production Build Guide

Complete reference for building, deploying, and extending FinTrack from scratch using vibe coding methodology.

---

## Table of Contents

1. [Project Overview](#project-overview)
2. [Initial Setup (Vibe Coding)](#initial-setup-vibe-coding)
3. [Project Structure](#project-structure)
4. [Development Workflow](#development-workflow)
5. [CI/CD Pipeline Setup](#cicd-pipeline-setup)
6. [Git Commands & Automation](#git-commands--automation)
7. [Deployment Process](#deployment-process)
8. [Adding New Features](#adding-new-features)
9. [Best Practices](#best-practices)
10. [Troubleshooting](#troubleshooting)

---

## Project Overview

**FinTrack** is a zero-cost, open-source expense tracker built with modern web technologies.

### Tech Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| **Frontend** | React 19 + TypeScript | UI components & state management |
| **Styling** | Tailwind CSS v4 | Utility-first CSS framework |
| **Build Tool** | Vite | Fast development & optimized builds |
| **Backend** | Firebase (Spark Free Tier) | Auth, Firestore |
| **AI** | 7 providers, visitor's own key | Natural-language expense queries |
| **Email** | EmailJS (visitor's own key) | Expense report delivery |
| **3D chart** | three.js (CDN) | Optional 3D spending trend |
| **Currency** | Frankfurter API | Live FX conversion (no key needed) |
| **Testing** | Vitest + React Testing Library | Unit & integration tests |
| **CI/CD** | GitHub Actions | Automated testing & deployment |
| **Hosting** | GitHub Pages (or any static host) | Free static site hosting |

**There is no backend of our own.** Every credential — AI provider keys and the EmailJS
values — is supplied by the visitor and kept in their browser. That is what lets the whole app
deploy as a static bundle that contains no secret.

### Key Features

- ✅ Full CRUD for expenses, budgets, recurring bills
- ✅ Real-time cloud sync across devices
- ✅ AI-powered expense assistant (natural-language queries)
- ✅ Multi-currency support (9 currencies, default INR)
- ✅ Interactive charts & visualizations
- ✅ CSV/Excel import & JSON backup/restore
- ✅ Light/Dark mode with system preference
- ✅ Offline-first with local cache
- ✅ Email & Google authentication

---

## Initial Setup (Vibe Coding)

### Step 1: Create Project with Vite

```bash
# Create new Vite + React + TypeScript project
npm create vite@latest fintrack -- --template react-ts

# Navigate to project
cd fintrack

# Install dependencies
npm install
```

### Step 2: Install Core Dependencies

```bash
# UI & Styling
npm install tailwindcss @tailwindcss/vite
npm install lucide-react motion

# Firebase
npm install firebase

# Testing
npm install -D vitest @testing-library/react @testing-library/jest-dom jsdom

# Utilities
npm install dotenv
npm install -D @types/node
```

### Step 3: Configure Tailwind CSS

**vite.config.ts:**
```typescript
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: './', // For GitHub Pages
})
```

**src/index.css:**
```css
@import "tailwindcss";

@custom-variant dark (&:where(.dark, .dark *));

:root {
  font-family: system-ui, -apple-system, sans-serif;
}
```

### Step 4: Initialize Firebase

```bash
# Install Firebase CLI
npm install -g firebase-tools

# Login to Firebase
firebase login

# Initialize Firebase project
firebase init
```

**Firebase Setup Choices:**
- ✅ Firestore (database)
- ✅ Hosting (GitHub Pages alternative)
- Use existing project or create new
- Public directory: `dist`
- Single-page app: Yes
- GitHub Pages deploys: No (we use GitHub Actions)

### Step 5: Create Environment Files

**.env.example:**
```bash
# Firebase Configuration. These are public client identifiers — Firebase is
# designed for them to ship in the bundle.
VITE_FIREBASE_API_KEY=your_api_key
VITE_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your_project_id
VITE_FIREBASE_STORAGE_BUCKET=your_project.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
VITE_FIREBASE_APP_ID=your_app_id
VITE_FIREBASE_FIRESTORE_DATABASE_ID=(default)

# NOTE: there is deliberately no VITE_ for the AI provider key or EmailJS.
# Vite INLINES every VITE_* value into the published bundle as plain text, so a
# secret set this way is world-readable. That is not theoretical: it shipped a
# real OpenRouter key, GitHub secret scanning caught it, and OpenRouter revoked
# it. Visitors now supply their own keys in Settings, and they stay in the
# visitor's browser. See docs/05-ai-assistant.md.
```

**.gitignore:**
```
node_modules/
dist/
.env.local
.env.*.local
firebase-applet-config.json
```

### Step 6: Initialize Git Repository

```bash
git init
git add .
git commit -m "Initial commit: FinTrack expense tracker"
```

---

## Project Structure

```
FinTrack/
├── .github/
│   └── workflows/
│       ├── deploy.yml          # CI/CD: test, build, deploy
│       └── rollback.yml        # Manual rollback workflow
├── docs/
│   ├── README.md               # Documentation index
│   ├── ARCHITECTURE.md         # System architecture
│   └── Production_fintrack.md  # This file
├── src/
│   ├── __tests__/              # Test files
│   ├── components/
│   │   ├── ai/                 # AI Assistant
│   │   ├── charts/             # Visualization components
│   │   ├── modals/             # Modal dialogs
│   │   └── views/              # Main view pages
│   ├── contexts/               # React Context providers
│   ├── lib/                    # Utility functions
│   ├── services/               # API services
│   ├── types/                  # TypeScript types
│   ├── App.tsx                 # Main app component
│   ├── main.tsx                # Entry point
│   └── index.css               # Global styles
├── .env.example                # Environment template
├── firebase.json               # Firebase config
├── firestore.rules             # Security rules
├── package.json
├── tsconfig.json
├── vite.config.ts
└── vitest.config.ts
```

---

## Development Workflow

### Daily Development Commands

```bash
# Start development server
npm run dev                    # http://localhost:3000

# Run tests
npm test                       # Run all tests once
npm run test:watch             # Watch mode during development

# Type checking
npm run lint                   # TypeScript type check

# Build for production
npm run build                  # Output to ./dist

# Preview production build
npm run preview
```

### Feature Development Flow

```bash
# 1. Create feature branch
git checkout -b feature/new-feature

# 2. Make changes & test
npm run dev                    # Start dev server
npm test                       # Run tests

# 3. Commit changes
git add .
git commit -m "feat: add new feature"

# 4. Push to remote
git push origin feature/new-feature

# 5. Create Pull Request on GitHub
# 6. Merge to main after review
```

---

## CI/CD Pipeline Setup

### GitHub Actions Workflow

**.github/workflows/deploy.yml:**

```yaml
name: Deploy FinTrack to GitHub Pages

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

# Sets permissions for GitHub Pages
permissions:
  contents: read
  pages: write
  id-token: write

# Allow one concurrent deployment
concurrency:
  group: "pages"
  cancel-in-progress: true

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '22'
          cache: 'npm'
      
      - name: Install dependencies
        run: npm ci
      
      - name: Run tests
        run: npm test
      
      - name: Type check
        run: npm run lint

  build-and-deploy:
    needs: test
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    
    steps:
      - uses: actions/checkout@v4
      
      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '22'
          cache: 'npm'
      
      - name: Install dependencies
        run: npm ci
      
      - name: Build
        run: npm run build
        env:
          VITE_FIREBASE_API_KEY: ${{ secrets.VITE_FIREBASE_API_KEY }}
          VITE_FIREBASE_AUTH_DOMAIN: ${{ secrets.VITE_FIREBASE_AUTH_DOMAIN }}
          VITE_FIREBASE_PROJECT_ID: ${{ secrets.VITE_FIREBASE_PROJECT_ID }}
          VITE_FIREBASE_STORAGE_BUCKET: ${{ secrets.VITE_FIREBASE_STORAGE_BUCKET }}
          VITE_FIREBASE_MESSAGING_SENDER_ID: ${{ secrets.VITE_FIREBASE_MESSAGING_SENDER_ID }}
          VITE_FIREBASE_APP_ID: ${{ secrets.VITE_FIREBASE_APP_ID }}
          VITE_OPENROUTER_API_KEY: ${{ secrets.VITE_OPENROUTER_API_KEY }}
      
      - name: Setup Pages
        uses: actions/configure-pages@v4
      
      - name: Upload artifact
        uses: actions/upload-pages-artifact@v3
        with:
          path: './dist'
      
      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v4
```

### Rollback Workflow

**.github/workflows/rollback.yml:**

```yaml
name: Rollback FinTrack Deployment

on:
  workflow_dispatch:
    inputs:
      ref:
        description: 'Git ref to rollback to (branch, tag, or commit SHA)'
        required: true
        default: 'main'
        type: string

jobs:
  rollback:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          ref: ${{ github.event.inputs.ref }}
      
      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '22'
          cache: 'npm'
      
      - name: Install dependencies
        run: npm ci
      
      - name: Build
        run: npm run build
        env:
          VITE_FIREBASE_API_KEY: ${{ secrets.VITE_FIREBASE_API_KEY }}
          VITE_FIREBASE_AUTH_DOMAIN: ${{ secrets.VITE_FIREBASE_AUTH_DOMAIN }}
          VITE_FIREBASE_PROJECT_ID: ${{ secrets.VITE_FIREBASE_PROJECT_ID }}
          VITE_FIREBASE_STORAGE_BUCKET: ${{ secrets.VITE_FIREBASE_STORAGE_BUCKET }}
          VITE_FIREBASE_MESSAGING_SENDER_ID: ${{ secrets.VITE_FIREBASE_MESSAGING_SENDER_ID }}
          VITE_FIREBASE_APP_ID: ${{ secrets.VITE_FIREBASE_APP_ID }}
          VITE_OPENROUTER_API_KEY: ${{ secrets.VITE_OPENROUTER_API_KEY }}
      
      - name: Setup Pages
        uses: actions/configure-pages@v4
      
      - name: Upload artifact
        uses: actions/upload-pages-artifact@v3
        with:
          path: './dist'
      
      - name: Deploy to GitHub Pages
        uses: actions/deploy-pages@v4
```

---

## Git Commands & Automation

### Initial Repository Setup

```bash
# Initialize repository
git init
git add .
git commit -m "Initial commit"

# Create main branch
git branch -M main

# Add remote
git remote add origin https://github.com/yourusername/FinTracker.git
git push -u origin main
```

### Branch Management

```bash
# Create feature branch
git checkout -b feature/feature-name

# Switch branches
git checkout main
git checkout feature/feature-name

# Delete local branch
git branch -d feature/feature-name

# Delete remote branch
git push origin --delete feature/feature-name
```

### Commit Messages (Conventional Commits)

```bash
# Features
git commit -m "feat: add expense search functionality"
git commit -m "feat(auth): add Google OAuth login"

# Bug fixes
git commit -m "fix: resolve currency conversion rounding error"
git commit -m "fix(ui): correct dark mode contrast issues"

# Documentation
git commit -m "docs: update README with deployment instructions"

# Refactoring
git commit -m "refactor: extract chart components"

# Testing
git commit -m "test: add unit tests for analytics module"

# Performance
git commit -m "perf: optimize expense list rendering"
```

### Automated Deployment Commands

```bash
# Push to main (triggers automatic deployment)
git checkout main
git merge feature/feature-name
git push origin main

# Force push (use with caution)
git push --force origin main

# Rollback to previous version
git revert HEAD
git push origin main

# Rollback to specific commit
git revert <commit-hash>
git push origin main
```

### GitHub Secrets Setup

Add these in **GitHub → Settings → Secrets and variables → Actions** (Repository secrets, not
Environment secrets):

```
VITE_FIREBASE_API_KEY
VITE_FIREBASE_AUTH_DOMAIN
VITE_FIREBASE_PROJECT_ID
VITE_FIREBASE_STORAGE_BUCKET
VITE_FIREBASE_MESSAGING_SENDER_ID
VITE_FIREBASE_APP_ID
VITE_FIREBASE_FIRESTORE_DATABASE_ID
```

> **Do NOT add `VITE_OPENROUTER_API_KEY`** (or any AI/EmailJS secret) as a build secret. Vite inlines
> every `VITE_*` value into the published bundle as plain text, so adding it publishes the key. This
> happened for real: the key shipped in the bundle, GitHub secret scanning flagged it, and OpenRouter
> revoked it. `deploy.yml` now fails the build if that variable is present in the build environment —
> and again if a key is found in `dist/`. Visitors supply their own keys in Settings.

---

## Deployment Process

### First-Time Deployment

1. **Create GitHub Repository**
   ```bash
   git remote add origin https://github.com/yourusername/FinTracker.git
   git push -u origin main
   ```

2. **Configure GitHub Secrets**
   - Go to repository → Settings → Secrets and variables → Actions
   - Add all `VITE_*` environment variables

3. **Enable GitHub Pages**
   - Go to repository → Settings → Pages
   - Source: Deploy from a branch
   - Branch: `gh-pages` / `/ (root)`
   - Click Save

4. **Trigger First Deployment**
   ```bash
   git push origin main
   ```
   - GitHub Actions will automatically build and deploy
   - Site will be live at `https://yourusername.github.io/FinTracker/`

### Subsequent Deployments

```bash
# Make changes
git add .
git commit -m "feat: add new feature"
git push origin main

# GitHub Actions automatically:
# 1. Runs tests
# 2. Builds production bundle
# 3. Deploys to gh-pages branch
# 4. Updates live site
```

### Manual Rollback

```bash
# Option 1: Revert last commit
git revert HEAD
git push origin main

# Option 2: Use GitHub Actions workflow
# Go to Actions → Rollback FinTrack Deployment → Run workflow
# Enter commit SHA or tag to rollback to

# Option 3: Reset to specific commit
git reset --hard <commit-hash>
git push --force origin main
```

---

## Adding New Features

### Step-by-Step Feature Development Guide

#### 1. Plan the Feature

**Before coding, define:**
- What problem does this feature solve?
- What components need to be created/modified?
- What data structures are needed?
- What tests should be written?

**Example: Adding "Expense Search" Feature**

```markdown
## Feature: Expense Search

**Goal:** Allow users to search expenses by title, category, or notes

**Components:**
- Add search input to ReportsView
- Create search filter function in analytics.ts

**Data:**
- Use existing Expense type
- No new data structures needed

**Tests:**
- Test search filter function
- Test UI search input behavior
```

#### 2. Create Feature Branch

```bash
git checkout main
git pull origin main
git checkout -b feature/expense-search
```

#### 3. Write Tests First (TDD)

**src/__tests__/search.test.ts:**

```typescript
import { describe, it, expect } from 'vitest';
import { filterExpensesBySearch } from '../lib/analytics';
import { Expense } from '../types/expense';

describe('filterExpensesBySearch', () => {
  const expenses: Expense[] = [
    { id: '1', title: 'Grocery shopping', category: 'Food', notes: 'Weekly groceries', ... },
    { id: '2', title: 'Gas station', category: 'Transport', notes: '', ... },
    { id: '3', title: 'Restaurant dinner', category: 'Food', notes: 'Birthday celebration', ... },
  ];

  it('filters by title', () => {
    const result = filterExpensesBySearch(expenses, 'grocery');
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('1');
  });

  it('filters by category', () => {
    const result = filterExpensesBySearch(expenses, 'Food');
    expect(result).toHaveLength(2);
  });

  it('filters by notes', () => {
    const result = filterExpensesBySearch(expenses, 'birthday');
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('3');
  });

  it('returns all expenses for empty search', () => {
    const result = filterExpensesBySearch(expenses, '');
    expect(result).toHaveLength(3);
  });

  it('is case-insensitive', () => {
    const result = filterExpensesBySearch(expenses, 'GROCERY');
    expect(result).toHaveLength(1);
  });
});
```

#### 4. Run Test (Should Fail)

```bash
npm test -- search.test.ts
# Expected: FAIL - function doesn't exist yet
```

#### 5. Implement the Feature

**src/lib/analytics.ts:**

```typescript
export function filterExpensesBySearch(
  expenses: Expense[],
  searchQuery: string
): Expense[] {
  if (!searchQuery.trim()) {
    return expenses;
  }

  const query = searchQuery.toLowerCase();
  
  return expenses.filter(expense => 
    expense.title.toLowerCase().includes(query) ||
    expense.category.toLowerCase().includes(query) ||
    expense.notes.toLowerCase().includes(query)
  );
}
```

#### 6. Run Test (Should Pass)

```bash
npm test -- search.test.ts
# Expected: PASS
```

#### 7. Add UI Component

**src/components/views/ReportsView.tsx:**

```typescript
import { useState } from 'react';
import { filterExpensesBySearch } from '../../lib/analytics';

export function ReportsView() {
  const [searchQuery, setSearchQuery] = useState('');
  const { expenses } = useLedger();

  const filteredExpenses = filterExpensesBySearch(expenses, searchQuery);

  return (
    <div>
      <input
        type="text"
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        placeholder="Search expenses..."
        className="px-4 py-2 border rounded-lg"
      />
      
      {filteredExpenses.map(expense => (
        <ExpenseCard key={expense.id} expense={expense} />
      ))}
    </div>
  );
}
```

#### 8. Test Locally

```bash
npm run dev
# Open http://localhost:3000
# Test the search functionality manually
```

#### 9. Run All Tests

```bash
npm test
# Ensure no existing tests broke
```

#### 10. Commit Changes

```bash
git add .
git commit -m "feat: add expense search functionality

- Add search filter function in analytics.ts
- Add search input to ReportsView
- Filter by title, category, and notes
- Case-insensitive search
- Add comprehensive unit tests"
```

#### 11. Push & Create Pull Request

```bash
git push origin feature/expense-search
```

Then on GitHub:
1. Go to repository
2. Click "Compare & pull request"
3. Add description
4. Request review (if team project)
5. Merge after approval

#### 12. Deploy to Production

```bash
git checkout main
git pull origin main
# GitHub Actions automatically deploys
```

### Feature Development Checklist

- [ ] Feature branch created from main
- [ ] Tests written first (TDD)
- [ ] Implementation complete
- [ ] All tests passing
- [ ] Manual testing in browser
- [ ] Code follows project conventions
- [ ] Documentation updated (if needed)
- [ ] Committed with conventional commit message
- [ ] Pushed to remote
- [ ] Pull request created
- [ ] Merged to main
- [ ] Deployed successfully

---

## Best Practices

### Code Quality

1. **TypeScript Strict Mode**
   ```json
   // tsconfig.json
   {
     "compilerOptions": {
       "strict": true,
       "noImplicitAny": true,
       "strictNullChecks": true
     }
   }
   ```

2. **ESLint Configuration**
   ```bash
   npm install -D eslint @typescript-eslint/parser @typescript-eslint/eslint-plugin
   ```

3. **Prettier for Formatting**
   ```bash
   npm install -D prettier
   ```

### Testing

1. **Test Coverage Goal:** 80%+ for critical paths
2. **Test Types:**
   - Unit tests for pure functions
   - Integration tests for components
   - E2E tests for critical user flows

3. **Test Naming Convention:**
   ```typescript
   describe('functionName', () => {
     it('should do something when given input', () => {
       // test code
     });
   });
   ```

### Performance

1. **React Optimizations:**
   - Use `React.memo` for expensive components
   - Use `useMemo` for computed values
   - Use `useCallback` for stable function references

2. **Bundle Size:**
   ```bash
   npm run build
   # Check dist/ folder size
   # Use rollup-plugin-visualizer for analysis
   ```

3. **Lazy Loading:**
   ```typescript
   const HeavyComponent = lazy(() => import('./HeavyComponent'));
   ```

### Security

1. **Never commit secrets**
   - Use `.env.local` for local development
   - Use GitHub Secrets for CI/CD
   - Add `.env*` to `.gitignore`

2. **Firebase Security Rules**
   ```javascript
   // firestore.rules
   match /users/{userId}/{document=**} {
     allow read, write: if request.auth != null && request.auth.uid == userId;
   }
   ```

3. **Input Validation**
   - Validate all user inputs
   - Sanitize data before storing
   - Use TypeScript for type safety

### Documentation

1. **Code Comments:**
   ```typescript
   /**
    * Calculates monthly spending trend
    * @param expenses - Array of expense objects
    * @param months - Number of months to include
    * @returns Array of monthly totals
    */
   export function calculateMonthlyTrend(expenses: Expense[], months: number): number[] {
     // implementation
   }
   ```

2. **README Updates:**
   - Update when adding features
   - Include screenshots for UI changes
   - Document new environment variables

3. **API Documentation:**
   - Document all exported functions
   - Include usage examples
   - Note any side effects

---

## Troubleshooting

### Common Issues & Solutions

#### 1. Build Fails on GitHub Actions

**Problem:** Build works locally but fails in CI

**Solution:**
```bash
# Check if all dependencies are in package.json
npm ci  # Clean install (same as CI)

# Check for missing environment variables
# Add all VITE_* variables to GitHub Secrets
```

#### 2. Firebase Permission Denied

**Problem:** "Missing or insufficient permissions" error

**Solution:**
```javascript
// Check firestore.rules
// Ensure user is authenticated
// Verify user UID matches document owner

// Test rules locally
npm run test:rules
```

#### 3. GitHub Pages 404

**Problem:** Site shows 404 after deployment

**Solution:**
```bash
# Check GitHub Pages settings
# Ensure branch is gh-pages and folder is / (root)

# Check if jekyll-gh-pages.yml exists
# Delete it if present (conflicts with custom workflow)

# Verify base path in vite.config.ts
export default defineConfig({
  base: './',  // Must be './' for GitHub Pages
})
```

#### 4. Tests Failing After Merge

**Problem:** Tests pass on feature branch but fail after merge

**Solution:**
```bash
# Pull latest main
git checkout main
git pull origin main

# Run tests
npm test

# Fix conflicts or update tests
# Commit and push
```

#### 5. Environment Variables Not Loading

**Problem:** `import.meta.env.VITE_*` is undefined

**Solution:**
```bash
# Check .env.local exists
cat .env.local

# Restart dev server
npm run dev

# Verify variable names start with VITE_
# Only VITE_* variables are exposed to client
```

#### 6. Currency API Not Working

**Problem:** Currency conversion shows fallback rates

**Solution:**
```typescript
// Frankfurter API is free but rate-limited
// Check API status: https://www.frankfurter.app/

// Fallback rates are used automatically
// No action needed unless API is down for extended period
```

#### 7. AI Assistant Not Responding

**Problem:** OpenRouter API returns error

**Solution:**
```bash
# Check VITE_OPENROUTER_API_KEY in GitHub Secrets
# Verify API key is valid
# Check OpenRouter rate limits (free tier has limits)

# Test API key locally
curl https://openrouter.ai/api/v1/models \
  -H "Authorization: Bearer YOUR_KEY"
```

### Debugging Commands

```bash
# Check build output
npm run build
ls -la dist/

# Check test coverage
npm test -- --coverage

# Check bundle size
npm run build
du -sh dist/

# Check for TypeScript errors
npm run lint

# Check Firebase rules
npm run lint:rules

# View GitHub Actions logs
# Go to repository → Actions → Select workflow run
```

### Getting Help

1. **Check Documentation:**
   - README.md - Quick start
   - ARCHITECTURE.md - System design
   - This file - Production guide

2. **Check Logs:**
   - Browser console (F12)
   - GitHub Actions logs
   - Firebase console

3. **Community Resources:**
   - React docs: https://react.dev
   - Firebase docs: https://firebase.google.com/docs
   - GitHub Actions docs: https://docs.github.com/en/actions

---

## Quick Reference Commands

### Daily Development

```bash
npm run dev          # Start dev server
npm test             # Run tests
npm run build        # Build for production
```

### Git Workflow

```bash
git status                          # Check status
git checkout -b feature/name        # Create branch
git add .                           # Stage changes
git commit -m "feat: description"   # Commit
git push origin feature/name        # Push branch
git checkout main                   # Switch to main
git merge feature/name              # Merge feature
git push origin main                # Deploy
```

### Deployment

```bash
# Automatic (push to main)
git push origin main

# Manual rollback
git revert HEAD
git push origin main

# Force rollback
git reset --hard <commit>
git push --force origin main
```

### Troubleshooting

```bash
npm ci               # Clean install
npm run test         # Run tests
npm run lint         # Type check
npm run build        # Build check
```

---

## Conclusion

This guide provides a complete reference for building, deploying, and maintaining FinTrack. Follow the feature development workflow to add new functionality safely and efficiently.

**Key Takeaways:**
- ✅ Use TDD (Test-Driven Development) for all features
- ✅ Follow conventional commit messages
- ✅ Keep main branch always deployable
- ✅ Automate everything with GitHub Actions
- ✅ Document as you go

**Next Steps:**
1. Clone this repository
2. Follow the Initial Setup section
3. Start adding your own features!

---

**License:** MIT License  
**Repository:** https://github.com/amitithub/FinTracker  
**Live Demo:** https://amitithub.github.io/FinTracker/
