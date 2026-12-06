# FinTrack — AI Expense Assistant

Natural-language questions about your ledger ("How much did I spend this month?") answered by a
provider of your choosing. Implemented in `src/components/ai/AIExpenseAssistant.tsx` (UI),
`src/lib/aiContextBuilder.ts` (ledger → prompt context), `src/lib/apiKey.ts` (provider registry and
per-visitor key storage) and `src/lib/openrouter.ts` (provider calls).

## Where it lives

The assistant is opened from a **floating action button, bottom-right** of the app shell
(`src/App.tsx`), sitting above the mobile bottom nav. It is deliberately not in the header: it is a
global, always-available tool rather than a per-view utility, and the header row is already tight on
mobile.

The panel is anchored to the bottom edge on phones and centred on desktop. On mobile it occupies
`92dvh` so the composer is always reachable; the transcript — not the composer — is what scrolls
when the conversation grows.

## Configuration — bring your own key (BYOK)

**The key is supplied by the visitor and kept in their browser**, via the assistant's setup screen or
Settings → AI Assistant. It is stored under `fintrack-ai-key` as `{ providerId, key }`. It is never
part of the build, so it can never be published.

The assistant will not accept a question until a key is saved. The setup screen and Settings both
offer the same seven providers:

| Provider | Wire format | Key shape | Keys from |
|---|---|---|---|
| **OpenRouter** (default) | OpenAI | `sk-or-…` | <https://openrouter.ai/keys> |
| OpenAI | OpenAI | `sk-…` | <https://platform.openai.com/api-keys> |
| Anthropic | Anthropic | `sk-ant-…` | <https://console.anthropic.com/settings/keys> |
| Google AI (Gemini) | Gemini | `AIza…` | <https://aistudio.google.com/app/apikey> |
| Mistral AI | OpenAI | alphanumeric | <https://console.mistral.ai/api-keys> |
| NVIDIA NIM | OpenAI | `nvapi-…` | <https://build.nvidia.com/> |
| Cohere | Cohere | alphanumeric | <https://dashboard.cohere.com/api-keys> |

`VITE_OPENROUTER_API_KEY` still works as a **fallback for local development only** — put it in `.env`
and the setup screen is skipped. It is read through `src/lib/apiKey.ts`, never straight from
`import.meta.env` at the call site.

> **Never set `VITE_OPENROUTER_API_KEY` for a deployed build.** Vite inlines `VITE_*` values into the
> bundle, so the key becomes publicly readable. `deploy.yml` fails the build if the variable is
> present in the build environment, and again if a key is found in `dist/`.

## Provider configuration is keyed on the wire format, not the provider id

Each provider declares a `family` — `openai`, `anthropic`, `google` or `cohere` — and
`buildRequestBody`, `providerHeaders` and `extractResponseText` all switch on that. Switching on the
provider *id* is what allowed several of these to ship broken: a new OpenAI-compatible provider fell
through to a default that happened to be right, while Cohere was wrongly assumed compatible.

The four formats genuinely differ:

- **OpenAI family** (OpenRouter, OpenAI, Mistral, NVIDIA) — `{ model, messages }`, reply at
  `choices[0].message.content`. NVIDIA's host is `integrate.api.nvidia.com`.
- **Anthropic** — `system` is a top-level field, not a message; reply in the `content` array. Requests
  from a page also require the `anthropic-dangerous-direct-browser-access: true` header, without which
  the API rejects the browser origin regardless of key.
- **Gemini** — the model is a **path** segment:
  `…/v1beta/models/{model}:generateContent`. The endpoint previously carried no model at all, so every
  request 404'd. Replies are at `candidates[0].content.parts[0].text`.
- **Cohere** — `/v1/chat`, a singular `message` field, the system prompt in `preamble`, and the reply at
  a top-level `text`. It is not OpenAI-shaped, and `/chat/completions` does not exist on Cohere.

`resolveEndpoint(provider, model)` performs the path substitution and URL-encodes the model, so a tuned
id containing a slash cannot break the URL.

Key patterns are deliberately permissive: a regex that rejects a *valid* key is worse than no validation,
because it blocks a working provider with no way forward. They catch an email address or a URL, not a real
key shape.

## Model selection

**OpenRouter** uses two tiers, tried in order. Tier 1 is free; Tier 2 is only reached when **every**
Tier 1 model is unavailable.

**Tier 1 — free models**, ordered by capability (all verified live against the OpenRouter models endpoint):

| Model | Notes |
|---|---|
| `google/gemma-4-31b-it:free` | 31B, strongest general free option |
| `nvidia/nemotron-3-ultra-550b-a55b:free` | 550B MoE, 1M context |
| `nvidia/nemotron-3.5-super-vl:free` | 1M context |
| `google/gemma-4-26b-a4b-it:free` | 26B MoE |
| `nvidia/nemotron-3.5-lightning:free` | 1M context, low latency |
| `baidu/ernie-5.5-flash-preview:free` | a different upstream, so it often has quota when the rest do not |

**Tier 2 — paid fallbacks**, ascending price: `mistralai/mistral-nemo`,
`meta-llama/llama-3.1-8b-instruct`, `mistralai/mistral-small-3.2-24b-instruct`.

Prices are deliberately not recorded in the source: they change without notice, and a stale figure in a
comment reads as a fact. Check <https://openrouter.ai/models>, and note that reaching Tier 2 means the
request **is billed**.

> **Maintenance.** OpenRouter retires model ids without notice, and a dead Tier 1 list is not a loud
> failure: every request quietly falls through to the paid tier and starts billing. Re-verify ids against
> `https://openrouter.ai/api/v1/models` when touching these lists. Verify with
> `curl -s https://openrouter.ai/api/v1/models | tr ',' '\n' | grep -o '"id":"[^"]*"' | sort -u`.

Other providers list their own model ids in `AI_PROVIDERS`. Those change too — Mistral, for instance,
serves `mistral-small-latest` / `mistral-medium-latest` / `mistral-large-latest` rather than dated ids.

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
fix; that is mapped to an actionable message naming Settings.

A reply that parses to no text raises a named error (`"<Provider> returned no text for this request…"`)
rather than falling through to `undefined` — a silent `undefined` reached the user as a blank bubble.

## Structured answer formatting

The system prompt instructs the model to answer with bullet points or a numbered list, and the assistant
renders responses as plain text in a scrollable transcript.

## Cost behaviour

OpenRouter's free tier is rate limited hard, and limits are **shared across `:free` models** from the
same upstream. In measured use every Google and NVIDIA free model returned `429` and the request
escalated to a paid model:

```
modelsTried:   gemma-4-31b → nemotron-ultra-550b → nemotron-super-vl
               → gemma-4-26b-a4b → nemotron-lightning → mistral-nemo
httpStatuses:  [429, 429, 429, 429, 429, 200]
```

So the paid fallback is **expected behaviour on a meaningful share of questions**, not a rare edge case.
The `baidu/ernie-5.5-flash-preview:free` entry was added specifically for this: it is a different upstream,
so it can have quota while the others are exhausted, and it keeps the request free.

If paid fallback is unwanted, drop `fallbackModels` and surface the rate-limit message instead.

## Security: the key is public if it is in the build

**Vite inlines every `VITE_*` value into the built bundle at build time.** There is no runtime
environment on GitHub Pages, so `VITE_OPENROUTER_API_KEY` ends up as plain text inside
`dist/assets/*.js`, which is served publicly. Treat any key used this way as **compromised the moment
it is deployed**.

This was hit in practice on 2026-11-30: the key shipped in the bundle, and because `deploy.yml` also
attached a `fintrack-dist-*.tar.gz` archive of `dist/` to every public GitHub Release, it was
downloadable in bulk. GitHub secret scanning detected it and OpenRouter automatically revoked the key.

Two changes followed:

- The production bundle is **no longer archived or attached to Releases** — in fact the workflow
  publishes no Release or archive at all. The bundle is reproducible from source and is served from
  `gh-pages` anyway.
- A build step **fails the workflow** if `sk-or-v1-…` appears anywhere in `dist/`, so a key can never
  be published silently again.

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

## Verifying it works

The assistant depends on a live external service, so a green test run does not prove it works.
`src/__tests__/openrouter.test.ts` mocks `fetch` and can only assert request shape.
`src/__tests__/providerConfig.test.ts` pins the URL shape, key prefix and wire family for every provider —
which is where the real defects were — but it cannot know which models a provider currently serves.

Check it against the running app: start `npm run dev`, open the assistant, ask a question, and watch
**DevTools → Network** filtered to the provider host. You should see the free models attempted in order,
and a paid model only after they are exhausted.
