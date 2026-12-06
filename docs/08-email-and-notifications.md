# FinTrack — Email Reports & Notifications

Two notification channels exist. **Email is implemented and working.** Telegram is **not shipped** —
what remains is documented at the end so the state is not ambiguous.

---

## Email reports (implemented)

Sending an expense report to the signed-in address. Implemented in `src/lib/emailNotifier.ts` (send +
failure mapping), `src/components/views/ReportsView.tsx` (compose/present), and
`src/components/modals/SettingsModal.tsx` (credentials).

### Why EmailJS

The app is a static site on GitHub Pages. There is no server to hold a provider secret and no runtime
environment to inject one, so the options were: a backend, a key in the bundle (which leaks — see
`05-ai-assistant.md`), or a client-side email service. **EmailJS** sends from the browser on a free
tier, which keeps the deployment purely static.

### Setup

1. Create a free account at <https://www.emailjs.com/>.
2. Add an **Email Service** (Gmail, Outlook, …) and connect the account.
3. Create an **Email Template** whose To / Subject / Body use these variables:

   | Variable | Contents |
   |---|---|
   | `{{to_email}}` | recipient address |
   | `{{subject}}` | subject line |
   | `{{message}}` | the report body (plain text) |

4. Copy the **Service ID**, **Template ID** and **Public Key** into **Settings → Email Reports** and
   press **Save Keys**.
5. Press **Send test** and confirm the email that arrives contains the sentence from the test body.

The credentials are stored in `localStorage` under `fintrack-emailjs-service-id`,
`fintrack-emailjs-template-id`, `fintrack-emailjs-public-key` and `fintrack-emailjs-body-variable`.
They are never in the build.

> The template's To field must be `{{to_email}}`. If the template has a literal address in it, the
> message goes there instead and the visitor never receives it.

### The email arrives with no report content — the template variable name

**This is the most common failure, and it does not look like a failure: the send reports success and an
email arrives, but it contains the template's own sample text instead of the report.**

EmailJS substitutes only the variable names a template actually *declares*. A template created from
EmailJS's gallery ships its own placeholder copy and its own variable names, so a report sent under a
name the template never mentions is substituted nowhere — the gallery's sample text is what renders.

Two changes address it:

- The body is sent under **every common name** — `message`, `content`, `report`, `body` — plus the
  configured one, so whichever the template declares is populated.
- The body variable name is **configurable** in Settings → Email Reports (**Body variable**,
  defaulting to `message`). Set it to whatever your template uses.

The Settings field shows the exact tag your template must contain, e.g. `{{message}}`, derived from
what you typed. **Send test** then confirms it in one click rather than a round of guessing.

If the test email arrives showing text you did not write, the template is not declaring the variable —
open the template in EmailJS and add it to the Body.

### The two-step flow: review, then send

"Email Report" opens a **preview dialog** with To, Subject and Message all populated and editable.
Nothing is sent until **Send email** is pressed, so what the visitor approves is exactly what goes out.

The recipient is the address the visitor signed in with and is read-only — reports go to the account
that owns the data, not to an arbitrary address typed into a form.

### The 50KB limit, and how the body respects it

**EmailJS caps the combined size of all template variables at 50KB.** Exceeding it fails the whole send:

```
413: Variables size limit. The maximum allowed variables size is 50Kb.
```

An earlier revision inlined one line per expense with no bound, so a ledger of a few thousand rows blew
the cap and the email simply failed.

The body now includes the **full expense table**, but stops at a **40KB budget** (leaving headroom for
the recipient, subject and aliases that share the same 50KB) and states the truncation in the email
itself:

```
Table truncated after 273 of 600 entries to stay within the email size limit.
Use "Download PDF" in FinTrack for the complete itemised report.
```

Truncation is **never silent**, and the preview dialog shows an amber notice before sending. The
complete report is always available via **Download PDF**.

There is **no attachment**. EmailJS's `send()` JSON-serialises its parameters and cannot carry a file at
all; only `sendForm()` can, from a real `<form>` with an `<input type="file">`. Given the table travels
in the body, an attachment would be redundant.

### Failure reporting

The SDK rejects with three different shapes, and only one is an `Error`. Mapping only
`error.message` produced `undefined` and surfaced a generic "Failed to send email", hiding the cause.
Each shape is now mapped to a message naming the actual problem:

| Condition | Message |
|---|---|
| Not configured | names Settings → Email Reports |
| Invalid recipient | `"…" is not a valid email address.` |
| `412` | Gmail/service not connected — reconnect in the EmailJS dashboard |
| `422` | template not found — check the Template ID |
| `403` | a blocked value was present in the message |
| `429` | rate limit — free tier allows a limited number of sends per minute |
| `451` | blocked as an automated browser |
| `0` | could not reach EmailJS (network/ad-blocker) |
| raw `string` | SDK validation failure, e.g. an invalid public key |

The notifier never rejects with an empty or `undefined` message.

### Verifying it works

A green test run does not prove delivery. `src/__tests__/emailNotifier.test.ts` mocks the SDK and pins
each failure mapping; `src/__tests__/reportsEmailPayload.test.tsx` renders the view over 600 expenses and
asserts the body stays under the cap and that the truncation notice appears.

To verify end to end: configure EmailJS, open Reports, click **Email Report**, read the preview, press
**Send email**, and confirm the message arrives. If it fails, the toast now names the cause — check
DevTools → Console for the SDK's own `status`/`text` pair.

---

## Telegram (not shipped)

The Telegram bot was implemented against Firebase Functions, deployed, and **did not work**. The state
is recorded here so it is not mistaken for a working feature.

### What exists

- `src/lib/telegramBot.ts` — message formatting, command parsing, chat-ID validation. **This module is
  written and unit-tested** (`src/__tests__/telegramBot.test.ts`) and is the piece worth keeping.
- `functions/` — a Firebase Functions project (Node 22, 2nd Gen) with `telegramWebhook`,
  `sendTelegramNotification`, `sendEmailReport` and `setupTelegramWebhook`.

### Why it does not work

1. **Cloud Functions 2nd Gen runs on Cloud Run**, which refuses unauthenticated requests by default.
   `allUsers` cannot be added at the project IAM level for this resource; it must be granted per
   service. Until that is done every request returns `403`/`503`.
2. **`firebase deploy --allow-unauthenticated` does not exist**, and `gcloud` was not available in the
   environment this was attempted from, so the IAM binding could not be applied.
3. The containers also failed their startup health check on the first attempts, which was addressed by
   removing module-level side effects, but the IAM problem was never cleared.

### What shipping it would take

Telegram is a **push** channel: a bot cannot receive a message unless something is listening, so a
static site cannot do it alone. A backend is required — a Firebase Function, a Cloudflare Worker, or any
small host — and:

1. Create the bot with [@BotFather](https://t.me/BotFather) and keep the token server-side.
2. Store the token as a Functions param/secret, never in the client.
3. Set the webhook to the deployed endpoint.
4. Grant `roles/run.invoker` to `allUsers` **on each Cloud Run service** (`gcloud run services
   add-iam-policy-binding … --member=allUsers --role=roles/run.invoker`), or the Telegram servers cannot
   reach it.
5. Map a Telegram chat ID to a FinTrack user to read the right ledger.

**Recommendation:** if a backend is added for Telegram, it should also front email — that removes the
visitor-supplied EmailJS credentials from the picture and keeps every secret server-side. Until then,
email via EmailJS is the working notification path.

### Local emulator

```bash
cd functions
npm install
npm run build
firebase emulators:start --only functions
```
