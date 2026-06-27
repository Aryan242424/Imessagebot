# 05 · M2 · Conversational memory + semantic recall

> Goal: the coach remembers your conversation across messages, then can *semantically recall*
> relevant older history ("last week you said dairy bloats you"). Build it in **two steps** —
> basic thread memory first (works immediately, no embeddings), then semantic recall.

## The two layers (and why they're separate)

| Layer | What it does | Needs |
|---|---|---|
| **1. Thread history** | Remembers the recent back-and-forth in *this* conversation | Just a storage DB (Mastra defaults to a local file) |
| **2. Semantic recall** | Pulls *relevant* old messages by meaning, even from far back | A **vector store** + an **embedder** |

**Why separate:** thread history is cheap and automatic — it just replays the last N messages
into context. Semantic recall is heavier: every message gets turned into an embedding (a
numeric vector), stored, and searched by similarity. Get layer 1 working and texting before you
add layer 2. One working thing at a time.

---

## Two identity concepts you must understand first

Mastra memory is keyed by **two ids you pass at call time**:

- **`resource`** — *who* the memory belongs to. For us: the user. Use their **phone number**
  (`msg.from`). All of one person's history lives under their resource.
- **`thread`** — *which conversation*. A resource can have many threads (e.g. "today's chat",
  "meal log"). For v1 personal use, **one thread per person is fine** — you can reuse the phone
  number as the thread id too, or a fixed `"main"`.

```
resource: "+14155551234"  (the user)
   └─ thread: "+14155551234"  (their ongoing conversation)
        ├─ msg: "had eggs for breakfast"
        ├─ msg: "is that enough protein?"
        └─ ...
```

**Why this matters:** without a stable `resource`/`thread`, every message is a stranger — the
coach can't connect "this protein question" to "the eggs you mentioned." The phone number is a
perfect natural key: stable, unique per person, already in `msg.from`.

---

## Step 1 — basic thread memory

### Attach `Memory` to the agent (`src/mastra/agent.ts`)

```ts
import { Agent } from "@mastra/core/agent";
import { Memory } from "@mastra/memory";

export const nutritionCoach = new Agent({
  id: "nutrition-coach",
  name: "Nutrition Coach",
  model: "anthropic/claude-sonnet-4-6",
  instructions: coachSystemPrompt,
  memory: new Memory({
    options: {
      lastMessages: 20,        // replay last 20 msgs of the thread into context
      semanticRecall: false,   // layer 2 — off for now
    },
  }),
});
```

> **Why `new Memory()` with no `storage` works:** Mastra defaults storage to a local file
> (`file:memory.db`) in your project root. Good enough for dev. In M5 you'll point this at
> Postgres — same `Memory`, different storage. (`memory.db` will appear on disk; add it to
> `.gitignore`.)

### YOUR TURN ① — pass identity at call time (`src/index.ts`)

Memory only kicks in when you tell `generate()` *who* and *which thread*. Right now your call is
`nutritionCoach.generate(msg.text)` — anonymous, no memory. Add the `memory` option:

```ts
channel.onMessage(async (msg) => {
  const sender = msg.from;
  channel.markRead(sender);
  channel.startTyping(sender);

  let reply;
  try {
    const response = await nutritionCoach.generate(msg.text, {
      // TODO(you): pass memory identity so the coach remembers this person.
      //   memory: { resource: <who?>, thread: <which conversation?> }
      // Decide: reuse msg.from for both? a fixed thread like "main"? Your call —
      // see "identity concepts" above for the trade-off.
    });
    reply = response.text;
  } catch (e) {
    console.error(e);
    reply = "Sorry something went wrong";
  }

  channel.stopTyping(sender);
  channel.send(sender, reply);
});
```

**Why this is yours:** the resource/thread mapping *is* the memory model. One thread per person
= simple continuous history. Multiple threads (chat vs meal-log) = cleaner separation but more
bookkeeping. For a personal coach, one-thread-per-person is the right call — but decide
deliberately, because changing it later splits/merges history.

### Verify Step 1

1. Run, text the coach: **"my name is Aryan and I'm cutting, target 2000 kcal."**
2. Then a *separate* message: **"what's my calorie target again?"**
3. It should answer **2000** — pulled from thread history, not re-asked. That's memory working.
4. Restart the process, ask again — still remembered (it's persisted to `memory.db`, not RAM).

If it forgets across messages: you didn't pass `memory: { resource, thread }`, or the ids aren't
stable between calls.

---

## Step 2 — semantic recall (recall by meaning)

Thread history only replays the *last N* messages. Semantic recall finds the *most relevant*
past messages no matter how old — by comparing meaning, not keywords.

### What you need

- **A vector store** — holds message embeddings and does similarity search.
- **An embedder** — turns text into vectors. **Anthropic doesn't make embedding models**, so
  this uses a different provider. Two options:
  - **FastEmbed** (`@mastra/fastembed`) — runs **locally, free, no API key**. Best for this
    project. Downloads a small model on first run.
  - **OpenAI** (`openai/text-embedding-3-small`) — needs an OpenAI key. Skip unless you have one.

### Install

```bash
npm install @mastra/libsql @mastra/fastembed
```

- `@mastra/libsql` — `LibSQLStore` (history) + `LibSQLVector` (embeddings) in one local SQLite file.
- `@mastra/fastembed` — the local embedder.

### Wire it (`src/mastra/agent.ts`)

```ts
import { Memory } from "@mastra/memory";
import { LibSQLStore, LibSQLVector } from "@mastra/libsql";
import { fastembed } from "@mastra/fastembed";

const memory = new Memory({
  storage: new LibSQLStore({ url: "file:memory.db" }),
  vector: new LibSQLVector({ connectionUrl: "file:memory.db" }),
  embedder: fastembed,
  options: {
    lastMessages: 20,
    semanticRecall: {
      topK: 3,                          // pull 3 most-relevant old messages
      messageRange: { before: 1, after: 1 }, // + 1 msg of context around each
      scope: "resource",               // search ALL this user's threads, not just current
    },
  },
});
```

> **Why `scope: "resource"`:** it searches across *everything* this person ever said, not just
> the current thread. That's what lets "last week you mentioned dairy" surface in today's chat.
> `topK: 3` keeps it cheap — only the 3 best matches get injected, so you don't bloat context.

### YOUR TURN ② — tune recall

Three knobs, real trade-offs — set them yourself:
- **`topK`** — more matches = richer recall but more tokens/cost + risk of irrelevant noise.
- **`messageRange`** — how much surrounding context per match (a lone matched line can be
  confusing without its neighbors).
- **`scope`** — `"resource"` (all the user's history) vs `"thread"` (just this conversation).
  For a coach that should remember you holistically, `"resource"`. Decide and note why.

### Verify Step 2

1. Early in a chat: **"heads up, dairy makes me bloated."**
2. Many messages later (push it past `lastMessages: 20` so it's *not* in recent history):
   **"can you suggest a high-protein snack?"**
3. It should avoid/flag dairy — proof it *recalled* the old fact by meaning, not because it was
   in the recent window. That's semantic recall earning its keep.

---

## What you built & the seam for M3

- Per-user persistent memory keyed by phone number (`resource`).
- Semantic recall across all of a user's history.
- **The seam for photos (M3):** when the coach logs a meal, that exchange lands in memory too —
  so "update that last meal" and "how many calories today?" will have context to work with.

> **Note on versions:** Mastra's memory API moves fast. If an import or option name errors,
> check the installed version's reference (`node_modules/@mastra/memory`) or
> mastra.ai/reference/memory — the *concepts* (storage + vector + embedder + resource/thread)
> are stable even if a field name shifts.

Next: **M3 — photo → vision → calorie logging** (expand from `ROADMAP.md` when ready).
