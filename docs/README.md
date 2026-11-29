# FinTrack — Documentation Index

Numbered in reading order: what the app is → how to rebuild it → its security
contract → its current state.

| # | Document | Read it when you want to… |
|---|---|---|
| — | [`../README.md`](../README.md) | Set the app up, deploy it, or find a quick feature overview. **Start here.** |
| 01 | [architecture-blueprint.md](01-architecture-blueprint.md) | Rebuild FinTrack from an empty repo, or understand the intended architecture. Copy-ready spec written for an AI coding agent. |
| 02 | [security-spec.md](02-security-spec.md) | Review the security invariants and the red-team audit cases the rules must satisfy. |
| 03 | [implementation-plan.md](03-implementation-plan.md) | See the original phased implementation plan and its objectives. |
| 04 | [fix-log-2026-11-30.md](04-fix-log-2026-11-30.md) | Understand a specific bug's root cause, or check what is verified vs. still open. Most recent work. |

## Where things live in the code

| Path | Role |
|---|---|
| `src/lib/categories.ts` | **Single source of truth** for the category list — built-ins (renamed in place) plus user-defined ones. Every dropdown reads from here. |
| `src/lib/localStorageData.ts` | Demo-mode persistence **and** the owner-scoped cloud cache. |
| `src/lib/validation.ts` | Payload validation. Category checks take an optional allow-list, since categories are user-extensible. |
| `src/services/firestoreService.ts` | All Firestore reads/writes, plus error classification. |
| `src/contexts/LedgerContext.tsx` | Ledger state, optimistic updates, sync subscriptions, category mutations. |
| `firestore.rules` | Zero-trust owner-scoped rules. Category validation is shape-based, not a fixed list. |

## Running the checks

```bash
npm run dev          # dev server on :3000
npm run lint         # tsc --noEmit
npm test             # unit + component tests
npm run lint:rules   # lint firestore.rules
```

Security-rules tests need the emulator (a Java process), so they are **not** part
of `npm test`:

```bash
npm run emulators    # terminal 1 → 127.0.0.1:8080  (locates a JDK itself)
npm run test:rules   # terminal 2
```

Deploying the rules (required for cloud storage of custom categories):

```bash
npm run deploy:rules
```

## Notes for contributors

- **`.env` must never be committed.** It is covered by `.gitignore` (`.env*`),
  with `!.env.example` re-including the placeholder file.
- `npm run lint` piped to `head` masks its exit code — use `${PIPESTATUS[0]}`.
- A unit test whose mock resolves instantly cannot catch a hang. When testing
  timeouts, make the mock never settle.
- When a client write is queued while offline, Firestore neither resolves nor
  rejects it — any `await` on such a write needs a bound.
