# Calorie Tracker — iMessage AI Nutrition Coach

An iMessage bot that acts like a personal nutrition coach. Text it normally, send it photos
of your food, and it estimates the calories, logs them to a database, and chats back with
coaching energy — all over iMessage.

## What it does

- **Chat coaching** — talk to it like a 1-on-1 nutrition coach (Gen-Z energy, short texts).
- **Conversational memory** — remembers your past messages and facts about you across sessions.
- **Photo → calories** — send a food photo; it analyzes it, estimates calories/macros, and logs
  the meal to a database. Ask "how many calories today?" and it reads back real totals.
- **iMessage touches** — sends tapback reactions and typing indicators to feel human.
- **Web search** — can look up nutrition facts for branded/restaurant items.

## Stack

- **[Mastra](https://mastra.ai)** — TypeScript AI agent framework (agent, tools, memory).
- **[Claw Messenger](https://clawmessenger.com)** — iMessage send/receive over a WebSocket relay.
- **Claude** (via Mastra's model router) — the coaching + vision model.
- **Prisma + SQLite** — meal logging. (SQLite for dev; swappable to Postgres for hosting.)
- **TypeScript / Node** — run with `tsx`.

## How it works

The app opens a WebSocket connection out to Claw Messenger and listens for incoming iMessages.
Each message is handed to a Mastra agent, which can call tools (log a meal, react, search the
web) and reply. Messages and meals persist to a local SQLite database (`memory.db`).

```
iPhone ⇄ Claw relay ⇄ (WebSocket) ⇄ this app ⇄ Mastra agent ⇄ tools / SQLite
```

## Running locally

```bash
npm install
npx prisma generate
# create a .env with CLAW_API_KEY, ANTHROPIC_API_KEY, DATABASE_URL, TAVILY_API_KEY
npm run dev
```

Then text your Claw agent number from a phone registered in the Claw dashboard.

> See [`docs/`](./docs) for the full build walkthrough, milestone by milestone.
