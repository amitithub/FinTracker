# FinTrack — AI Expense Assistant

Natural-language questions about your ledger ("How much did I spend this month?") answered by
OpenRouter models. Implemented in `src/components/ai/AIExpenseAssistant.tsx` (UI),
`src/lib/aiContextBuilder.ts` (ledger → prompt context), and `src/lib/openrouter.ts` (provider calls).

## Where it lives

The assistant is opened from a **floating action button, bottom-right** of the app shell
(`src/App.tsx`), sitting above the mobile bottom nav. It is deliberately not in the header: it is a
global, always-available tool rather than a per-view utility, and the header row is already tight on
mobile.

The panel is anchored to the bottom edge on phones and centred on desktop. On mobile it occupies
`92dvh` so the composer is always reachable; the transcript — not the composer — is what scrolls
when the conversation grows.

## Configuration

**The key is supplied by the visitor and kept in their browser** (`localStorage`, key
`fintrack-openrouter-key`), via the assistant's setup screen. It is never part of the build, so it can
never be published. The assistant will not accept a question until a key is saved.

Get a key at <https://openrouter.ai/keys> — it starts with `sk-or-`. A value that does not match that
shape is rejected at the point of entry rather than producing a confusing 401 later.

`VITE_OPENROUTER_API_KEY` still works as a **fallback for local development only** — put it in `.env`
and the setup screen is skipped. It is read through `src/lib/apiKey.ts`, never straight from
`import.meta.env` at the call site.

> **Never set `VITE_OPENROUTER_API_KEY` for a deployed build.** Vite inlines `VITE_*` values into the
> bundle, so the key becomes publicly readable. `deploy.yml` fails the build if the variable is
> present in the build environment, and again if a key is found in `dist/`.

## Model selection

Two tiers, tried in order. Tier 1 is free; Tier 2 is only reached when **every** Tier 1 model is
unavailable.

**Tier 1 — best available free models** (`FREE_MODELS`), ordered by capability:

| Model | Notes |
|---|---|
| `google/gemma-4-31b-it:free` | 31B, strongest general free option |
| `nvidia/nemotron-3-ultra-550b-a55b:free` | 550B MoE, 1M context |
| `nvidia/nemotron-3.5-super-vl:free` | 1M context |
| `google/gemma-4-26b-a4b-it:free` | 26B MoE |
| `nvidia/nemotron-3.5-lightning:free` | 1M context, low latency |

**Tier 2 — cheapest reliable paid models** (`LOW_COST_MODELS`), ascending price. USD per 1M tokens:

| Model | In | Out | Context |
|---|---|---|---|
| `mistralai/mistral-nemo` | $0.029 | $0.030 | 131k |
| `meta-llama/llama-3.1-8b-instruct` | $0.050 | $0.080 | 131k |
| `mistralai/mistral-small-3.2-24b-instruct` | $0.075 | $0.200 | 256k |

The paid tier exists so a rate-limited request still gets answered. **This means normal use can incur
charges** — see "Cost behaviour" below.

> **Maintenance.** OpenRouter retires model ids without notice. A dead Tier 1 list is not a loud
> failure: every request quietly falls through to the paid tier and starts billing. Re-verify ids
> against `https://openrouter.ai/api/v1/models` when touching these lists.

## Failure handling

Each response status maps to one of three actions:

| Status | Meaning | Action |
|---|---|---|
| `404` | Model retired or unavailable | Try the next model |
| `429` | Rate limited (limits are **per model**) | Try the next model |
| `5xx` | Provider fault | Try the next model |
| `401` / `403` | Key rejected | **Stop** — fails identically for every model |
| `402` | Out of credit | **Stop** — fails identically for every model |
| other | Unexpected | **Stop** |

Two rules follow from this and both are covered by tests in `src/__tests__/openrouter.test.ts`:

- A paid model is only reached after every free model has been tried.
- A per-model `429` must not push the request onto a paid model while free ones remain.

Raw provider error bodies are never shown to the user. OpenRouter answers a bad key with a terse
`{"error":{"message":"Missing Authentication header"}}`, which tells a user nothing about what to
fix; that is mapped to an actionable message naming the variable to set.

## Cost behaviour

OpenRouter's free tier is rate limited hard — roughly **20 requests/minute shared across all `:free`
models**. In measured use all five free models returned `429` and the request escalated to a paid
model:

```
modelsTried:   gemma-4-31b → nemotron-ultra-550b → nemotron-super-vl
               → gemma-4-26b-a4b → nemotron-lightning → mistral-nemo
httpStatuses:  [429, 429, 429, 429, 429, 200]
```

So the paid fallback is **expected behaviour on a meaningful share of questions**, not a rare edge
case. Individual queries cost a fraction of a cent at `mistral-nemo` rates, but it is not free. If
that is unwanted, add credit to the account or drop `LOW_COST_MODELS` and surface the rate-limit
message instead.

## Security: the key is public on a static deployment

**Vite inlines every `VITE_*` value into the built bundle at build time.** There is no runtime
environment on GitHub Pages, so `VITE_OPENROUTER_API_KEY` ends up as plain text inside
`dist/assets/*.js`, which is served publicly. Treat any key used this way as **compromised the moment
it is deployed**.

This was hit in practice on 2026-11-30: the key shipped in the bundle, and because `deploy.yml` also
attached a `fintrack-dist-*.tar.gz` archive of `dist/` to every public GitHub Release, it was
downloadable in bulk. GitHub secret scanning detected it and OpenRouter automatically revoked the
key.

Two changes followed:

- The production bundle is **no longer archived or attached to Releases** — in fact the workflow
  publishes no Release or archive at all. The bundle is reproducible from source and is served from
  `gh-pages` anyway.
- A build step **fails the workflow** if `sk-or-v1-…` appears anywhere in `dist/`, so a key can never
  be published silently again.

That guard means a deploy cannot succeed while the key is in the build environment. That is
deliberate: it enforces "no key in the bundle". To have a working assistant on a public site, the key
must not be baked in — see the options below.

### How this is handled

**Bring your own key (BYOK)** is implemented. The deployed site ships no key; each visitor supplies
their own, stored only in their browser. This works on GitHub Pages with no backend and no exposure.

Alternatives, if BYOK is not wanted:

| Option | Key exposure | Notes |
|---|---|---|
| **Backend proxy** | None in the bundle — key held server-side | Correct for multi-user, but needs a host (Cloudflare Worker, Firebase Function) and is no longer a pure static site. |
| **Local development only** | None — `.env` is gitignored | The assistant works on `localhost`; the deployed site has no AI. |

**Do not** commit a key, or set `VITE_OPENROUTER_API_KEY` as a build secret for a public static
deployment, and expect it to stay private.

### If a key does leak

1. Revoke it at <https://openrouter.ai/keys> (OpenRouter may do this automatically).
2. Delete any Release or artifact containing the built bundle:

   ```bash
   gh release delete <TAG> --yes        # deletes the release and its assets
   gh api -X DELETE repos/<owner>/<repo>/actions/artifacts/<ARTIFACT_ID>
   ```

   Keep the git **tag** — it points at source, which never held the key.
3. Remove the value from the build environment so the next deploy ships clean.
4. Note that rewriting git history does **not** un-leak it — assume the key is compromised and rotate.

The deploy workflow **publishes no Release or archive at all** — `scripts/checkpoint.sh` only creates
the `gh-pages-backup` branch and a checkpoint tag, both of which hold source, never a built bundle. So
there is no published artifact that could contain a key. `deploy.yml` additionally fails the build if
a key is found in `dist/`.

## Verifying it works

The assistant is the only feature that depends on an external paid-ish service, so a green test run
does not prove it works. `src/__tests__/openrouter.test.ts` mocks `fetch` and can only assert request
shape — it cannot know which models OpenRouter currently serves.

Check it against the running app: start `npm run dev`, open the assistant, ask a question, and watch
**DevTools → Network** filtered to `openrouter`. You should see the free models attempted in order,
and a paid model only after they are exhausted.
