# 04 · Wire v1 — channel → coach → reply

> Goal: replace the `echo:` stub with the real coach. Text your number, get coached. This is
> v1 **done**. Everything after is ROADMAP.

## What you're building

The glue in `src/index.ts`: for each inbound message, run the agent and send its reply back
through the channel. ~15 lines — but *how* you sequence it is a real decision (YOUR TURN).

```
channel.onMessage  →  coach.generate(text)  →  channel.send(from, reply)
```

## Why the glue is its own (small) thing

The channel knows nothing about coaching; the agent knows nothing about WebSockets. This file
is the **only** place the two meet. Keeping it tiny and explicit means: when you add memory
(M2) you change *only this handler* to pass a thread id; when you add photos (M3) you branch
*here* on `msg.attachments`. A clean seam now pays off every milestone after.

---

## YOUR TURN ① — the message handler

Write the handler in `src/index.ts`. The interesting decisions are about **ordering and
failure**, not the happy path:

```ts
// src/index.ts  (replaces the echo stub from doc 02)
import { ClawChannel } from "./channel/claw.js";
import { coach } from "./mastra/agent.js";

const channel = new ClawChannel(process.env.CLAW_WS_URL!, process.env.CLAW_API_KEY!);

channel.onMessage(async (msg) => {
  // TODO(you): implement the coach turn. Decide:
  //
  //  1. GENERATE-THEN-SEND vs ECHO-FAST:
  //     - Simplest: await coach.generate(msg.text), then channel.send(msg.from, res.text).
  //     - generate() takes a few seconds. Over iMessage that silence feels dead.
  //       (In M4 you'll fix this properly with a typing indicator. For v1, is plain
  //        await acceptable, or do you want a quick "got it 👀" first? Your call.)
  //
  //  2. ERROR HANDLING: if generate() throws (API down, rate limit), what does the
  //     USER experience? Silence is the worst outcome. Send a friendly fallback like
  //     "ugh, my brain glitched — try me again in a sec"? Log the real error for you?
  //
  //  3. EMPTY/NON-TEXT: msg.text could be "" (e.g. a photo-only message in M3, or a
  //     tapback). For v1, skip empties gracefully rather than sending blank replies.

  throw new Error("TODO: implement the coach turn (see comments above)");
});

await channel.connect();
console.log("coach online — text your agent number");
```

**Why these three, specifically:**

- **Latency/UX:** `await generate()` can be 2–5s. On iMessage, dead air reads as "broken." You
  don't have to solve it now (M4 adds typing), but *decide consciously* whether v1 ships with
  raw await or a fast acknowledgement.
- **Error handling:** the most common production failure is the model call throwing. A coach
  that goes silent on errors feels broken; one that says "try again in a sec" feels alive.
  This is a UX decision disguised as a try/catch.
- **Empty/non-text guard:** even in v1, iMessage can deliver events with no text. Replying to
  them with a blank or confused message is jarring. Decide the skip rule.

> Dedup already happened in the channel (doc 02, YOUR TURN ③), so the handler can trust it's
> seeing each message once. That separation — transport guarantees vs business logic — is why
> we put dedup in the channel, not here.

---

## Run it

```bash
npm run dev
```

You should see `coach online — text your agent number`, and the socket connect.

## Verify — v1 acceptance

- [ ] Text your agent number a normal question ("what's a good post-workout snack?"). Within a
      few seconds you get a **short, in-character coach reply** in iMessage.
- [ ] Have a small back-and-forth. (It won't *remember* across messages yet — that's M2 — but
      each reply should be coherent and on-tone.)
- [ ] Force an error (temporarily break `ANTHROPIC_API_KEY`): you get your friendly fallback
      text, not silence, and the real error is in your terminal.
- [ ] Send an empty/odd message: the bot doesn't reply with garbage.
- [ ] Reconnect test still passes (kill wifi, restore) — messages sent while down get replayed
      via `sync` and answered once.

**If all boxes check: v1 is shipped.** You have a real iMessage AI coach you can text.

---

## What you just built (and the seams you left for later)

- A **transport-agnostic channel** (swap providers without touching the agent).
- A **Mastra agent** with a model-router string (swap models in one line).
- A **clean handler seam** where memory (M2), photos (M3), and reactions (M4) will slot in.

Next: **`ROADMAP.md`** — pick the next milestone when you're ready.
