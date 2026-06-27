# 00 · Overview — iMessage Nutrition Coach (Mastra + Claw Messenger)

> Read this once, top to bottom. The other docs assume the mental models below.

## What you're building

A personal **iMessage nutrition coach**. You text a number, an AI agent replies like a
1-on-1 coach. Over time it will: remember you (conversational + semantic memory), analyze
food photos and log calorie estimates to a database, and use iMessage touches (reactions,
typing) to feel human.

**This doc set builds it in milestones.** v1 is deliberately tiny so the whole loop works
before we add anything.

| Milestone | Goal | Docs |
|---|---|---|
| **v1 (now)** | Text in → agent replies → text out. No DB, no photos. | 01–04 |
| M2 | Conversational memory (SQLite) + semantic recall | ROADMAP |
| M3 | Food photo → vision → calorie estimate → logged in DB | ROADMAP |
| M4 | Human touches: typing indicator, tapback reactions | ROADMAP |
| M5 | Host it: SQLite → Postgres, stay-connected deploy | ROADMAP |

**Why milestones:** every step ends with something you can *text and see working*. You never
debug five new things at once. This is the single most important habit for shipping.

## The stack & the decisions we locked in

- **Mastra** (TypeScript) — the agent framework. New to you; the docs go deep here.
- **Claw Messenger** — the iMessage transport. **WebSocket relay**: your app dials out to
  them and holds the connection open. Chosen because it's the cheapest persistent option with
  native support for inbound photo attachments + reactions (~$5/mo after a 7-day trial).
- **Model: Claude, but swappable.** One config string (`anthropic/claude-sonnet-4-6`) for
  chat now; we'll route photo/vision to `anthropic/claude-opus-4-8` in M3. Mastra's model
  router makes the provider a one-line change.
- **DB:** none in v1. SQLite for dev (M2+), Postgres for hosting (M5).

## The architecture (the whole loop)

```
   Your iPhone                Claw relay (cloud)              Your app (Mastra)
       │                            │                               │
       │  iMessage ───────────────► │                               │
       │                            │  WS event {type:"message"} ─► │
       │                            │                               │ agent.generate(text)
       │                            │ ◄─ WS {type:"send", ...} ─────│
       │  ◄─────────── iMessage ────│                               │
```

**Key point — this is WebSocket, not webhook.** *You connect out to Claw* and keep one socket
open. Two consequences that shape the code:

1. **No public tunnel / ngrok needed.** You're the client dialing out; nothing needs to reach
   *your* laptop from the internet. (A webhook provider would need ngrok — Claw doesn't.)
2. **You own the connection lifecycle.** Ping/pong every 30s, reconnect with backoff if it
   drops, and `sync` to replay messages you missed while disconnected. Doc 02 covers this.

## Mental models to carry through

- **Channel adapter.** We wrap Claw behind a small `Channel` interface
  (`onMessage`, `send`, later `react`, `typing`). The Mastra "brain" (agent, memory, calorie
  DB) never imports Claw directly. Swapping to SendBlue/Linq/BlueBubbles later = write one new
  adapter, change zero agent code.
- **Client-pull vs server-push.** Webhooks = server pushes to you (needs you reachable).
  WebSocket = you pull/stay-connected to them (works behind any router). Claw is the latter.
- **At-least-once delivery.** Networks drop. On reconnect you ask Claw to `sync` everything
  since your last-seen timestamp — so persist that timestamp. Plan for duplicates → dedup on
  `messageId`.

## Where YOU write the meaningful code

The docs do the boilerplate and explain the *why*; you make the decisions that shape behavior:

1. **`Channel` reconnect/backoff + dedup strategy** (doc 02) — how resilient is the socket?
2. **The coach persona / system prompt** (doc 03) — this *is* the product's voice.
3. **The message-handling glue** (doc 04) — what to do per inbound message, in what order.

## Prerequisites checklist

- [ ] Node 22+ (you have v25 — gives you a built-in global `WebSocket`, no `ws` package needed)
- [ ] A Claw Messenger account + provisioned number + API key (`cm_live_…`)
- [ ] An Anthropic API key (`sk-ant-…`)
- [ ] Your own phone number registered as an allowed contact in the Claw dashboard

Next: **`01-setup.md`**.
