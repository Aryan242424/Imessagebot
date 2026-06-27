# ROADMAP — milestones after v1

> Pull these **one at a time**. Each is written as "What / Why / Key decisions" — enough to
> orient you. When you start one, ask and I'll expand it into full `What → Why → How →
> Your Turn → Verify` docs like 01–04.
>
> The order is deliberate: **memory before photos before polish before hosting.** Each builds
> on the seam the last one left.

---

## M2 · Conversational memory + semantic recall

**What:** the coach remembers your past messages and important facts about you (goals,
allergies, training schedule), and can semantically recall relevant history ("last week you
said dairy bloats you").

**Why now:** it's the feature you called "pretty important," and it changes the *handler seam*
(doc 04) minimally — you start passing a thread id. Doing it before photos means photo logs
land in a memory-aware agent from day one.

**How (shape):**
- Add `@mastra/memory` + a SQLite store for dev. Mastra's `Memory` attaches to the `Agent`.
- **Thread per contact:** key the thread on `msg.from` (the phone number) so each person has
  continuous history. Pass it in the handler: `coach.generate(text, { memory: { thread, resource } })`.
- **Two layers:** (1) recent message history (cheap, automatic), (2) semantic recall — embed
  messages into a vector store, retrieve the most relevant past snippets per turn.
- DB: SQLite (`@mastra/libsql` or similar) locally; the *same* Memory config points at Postgres
  for M5.

**Key decisions (yours):**
- What counts as a "fact worth remembering" vs ephemeral chatter? (working memory / summaries)
- How much history to inject per turn (token cost vs context richness).
- Thread identity if you ever message from multiple numbers.

---

## M3 · Photo → vision → calorie estimate → logged

**What:** you text a food photo; the agent analyzes it, estimates calories/macros, **writes a
row to a `meals` table**, and replies "logged ✅ ~620 kcal, ~40g protein — nice." You can then
say "actually that was a large portion" and it updates the row.

**Why now:** this is the headline feature, and it needs the memory seam (M2) so "update that
last meal" has context.

**How (shape):**
- Inbound `msg.attachments` already carries `{ url, mimeType }` (doc 02). Branch in the handler
  when attachments exist.
- **Route this turn to a vision model:** `anthropic/claude-opus-4-8` for the photo analysis
  (stronger vision), while keeping Sonnet for plain chat. This is the per-feature model routing
  we planned — a second `Agent`, or a model override per call.
- Give the agent a **`logMeal` tool** (Mastra tool): the model calls it with
  `{ description, kcal, protein, carbs, fat, confidence }`; your tool code writes to the DB and
  returns the saved row id. Add an `updateMeal` tool for corrections.
- Schema (Drizzle or similar): `meals(id, user, description, kcal, macros…, photo_url, logged_at)`.

**Key decisions (yours):**
- **Estimate honesty:** store a confidence/range, not false precision. How does the coach
  phrase uncertainty?
- **Confirm before logging, or log-then-allow-edit?** (UX + how often the model is wrong.)
- What macros/fields you actually care about tracking.

---

## M4 · Human touches — typing & reactions

**What:** the coach shows a **typing indicator** while it thinks, and **tapback-reacts**
(👍 ❤️ etc.) to your messages where natural ("just crushed my workout" → 👍).

**Why now:** pure polish — only worth it once the substance (chat, memory, logging) works. It
also retroactively fixes the v1 latency gap (doc 04's UX decision).

**How (shape):**
- **Extend the `Channel` interface** (don't rewrite it): add `typing(to, on)` and
  `react(messageId, type)`. Implement in `claw.ts` using `typing.start`/`typing.stop` and the
  `reaction` message types (`love/like/dislike/laugh/emphasize/question`).
- Send `typing.start` right when a message arrives, `typing.stop` when you send the reply.
- Let the agent *choose* reactions — e.g. a small `react` tool, or a rule in the handler.

**Key decisions (yours):**
- When is a reaction warm vs annoying? (Don't react to everything.)
- Typing on every turn, or only when generation is slow?

---

## M5 · Hosting — SQLite → Postgres, stay-connected deploy

**What:** run the coach 24/7 off your laptop, on a persistent Postgres DB.

**Why last:** only host something that already works locally. Hosting is a deployment concern,
not a feature.

**How (shape):**
- **DB swap:** point Mastra's Memory + your Drizzle config at Postgres instead of SQLite. With
  the abstraction from M2, this is a connection-string change, not a rewrite.
- **The process must stay connected:** unlike a webhook app, your WebSocket client must run
  continuously. Host on something that keeps a long-lived process alive (a small always-on VM /
  Render worker / Fly machine) — *not* a serverless function (which sleeps and would drop the
  socket).
- The `sync`-on-reconnect logic you built in doc 02 is what makes restarts/redeploys safe.
- **Billing reality:** Claw's message cap (250/mo on Base) — watch `GET /api/billing/usage`;
  upgrade tier if your daily usage outgrows it.

**Key decisions (yours):**
- Managed Postgres provider (Neon/Supabase/Railway…) and whether to use Mastra's migrations.
- Secrets management in prod (no `.env` in the image).
- How you monitor "is my coach actually connected right now?" (the `/healthz` connection count).

---

## Guiding principles for every milestone

1. **One working thing at a time.** End each milestone able to text the bot and see the new
   behavior live.
2. **Extend interfaces, don't rewrite them.** `Channel` and the handler seam were designed to
   absorb M2–M5 with minimal edits. If a milestone wants a rewrite, reconsider the approach.
3. **The model is a string; the transport is an adapter.** Keep those two swappable and you
   stay un-stuck on vendors and pricing.
