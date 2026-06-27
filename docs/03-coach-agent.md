# 03 · The Coach Agent — Mastra, the model router, and persona

> Goal: a `coach` agent you can call with `await coach.generate("...")` and get a reply.
> The biggest decision in the whole project lives here: **the persona prompt**. That's yours.

## What you're building

A single Mastra `Agent`:

```ts
import { Agent } from "@mastra/core/agent";

export const coach = new Agent({
  id: "nutrition-coach",
  name: "Nutrition Coach",
  instructions: "...",                 // <- YOUR persona (the product's voice)
  model: "anthropic/claude-sonnet-4-6" // <- swappable model-router string
});
```

That's nearly the whole file. The depth is in *understanding the three fields* and *writing
good instructions*.

## Why Mastra (vs calling the Anthropic SDK directly)

You *could* call Anthropic's API yourself. Mastra earns its place because of what's coming:

- **Memory** (M2) — `new Memory({...})` plugs into the same `Agent`, giving you thread history
  + semantic recall without you hand-rolling a retrieval pipeline.
- **Tools** (M3) — a `logMeal` tool the model can *call* to write calories to your DB. Mastra
  handles the tool-call loop (model asks → your code runs → result back to model).
- **Model router** — `"anthropic/claude-sonnet-4-6"` is a string. Switch providers or models
  by editing it; Mastra resolves the key from env. This is how "model-agnostic" stays a
  one-line change instead of a refactor.

Writing all that by hand is the project; Mastra is the scaffolding that lets you focus on the
*coaching*, not the plumbing.

## The three fields, precisely

- **`id` / `name`** — identity. `id` is the stable key Mastra uses internally (and later, for
  memory namespacing). `name` is human-facing.
- **`model`** — a router string `"<provider>/<model>"`. We use `anthropic/claude-sonnet-4-6`:
  fast and cheap, ideal for back-and-forth texting. In M3 we'll route *photo* turns to
  `anthropic/claude-opus-4-8` (stronger vision). Mastra reads `ANTHROPIC_API_KEY` from env
  automatically — you never construct a client.
- **`instructions`** — the system prompt. This defines tone, behavior, and boundaries. For a
  *texting* coach this matters more than usual: replies must be short, warm, and human, not
  bulleted essays.

---

## YOUR TURN ① — write the coach persona

**This is the single highest-leverage thing you'll write.** Same model + same code, totally
different product depending on these instructions. Create `src/mastra/agent.ts`:

```ts
// src/mastra/agent.ts
import { Agent } from "@mastra/core/agent";

const COACH_INSTRUCTIONS = `
TODO(you): write the system prompt.

Think through and encode at least these decisions:
  • VOICE: warm 1-on-1 nutrition coach texting a client. Friend-who-knows-their-stuff,
    not a clinical chatbot. First person, casual, encouraging.
  • LENGTH: this is iMessage. 1–3 sentences usually. No markdown, no bullet walls,
    no headings. Texts, not reports.
  • BEHAVIOR: when should it ask a follow-up question vs just answer? How does it react
    to a workout update vs a food question vs random chit-chat?
  • BOUNDARIES: it estimates and motivates; it is NOT a doctor. How should it handle
    medical/disordered-eating territory? (Decide your line and state it.)
  • UNKNOWNS: when it can't know something (exact calories without a photo), how honest
    is it about estimating? Encourage ranges over false precision?
`;

export const coach = new Agent({
  id: "nutrition-coach",
  name: "Nutrition Coach",
  instructions: COACH_INSTRUCTIONS,
  model: "anthropic/claude-sonnet-4-6",
});
```

**Why these constraints, not just "be a coach":** LLMs default to long, formatted, hedge-heavy
answers — which feel robotic over text. Explicitly capping length and banning markdown is what
makes it read like a person typing on a phone. The boundary clause matters because a nutrition
coach brushes up against medical advice; deciding that line *now* is safer than discovering it
in production.

> Iterate on this prompt more than any other file. After doc 04 you'll be texting it live —
> tweak the instructions, restart, text again. That loop is most of the "feel" work.

## A quick standalone test (optional but recommended)

Before wiring it to iMessage, sanity-check the agent in isolation. Temporary script:

```ts
// src/try-coach.ts  (delete after)
import { coach } from "./mastra/agent.js";

const res = await coach.generate("I had two eggs and toast for breakfast, is that enough protein?");
console.log(res.text);
```

```bash
npx tsx --env-file=.env src/try-coach.ts
```

- Does it sound like a coach texting you, or like documentation? Adjust `COACH_INSTRUCTIONS`.
- Is it short? If it wrote five paragraphs, your length constraint isn't firm enough.

> `generate()` returns an object; the reply text is on `.text`. (Newer Mastra may expose a
> `generateVNext`/streaming API — `.generate().text` is the stable path for v1.)

## Verify

- [ ] `npx tsx --env-file=.env src/try-coach.ts` prints a short, in-character reply.
- [ ] No 401 (means `ANTHROPIC_API_KEY` resolved correctly via the model router).
- [ ] The reply is plain text — no markdown bullets/headings (your length+format rules hold).

Next: **`04-wire-v1.md`** — connect the channel to the coach and ship v1.
