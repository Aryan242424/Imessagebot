# 01 · Setup — accounts, keys, and project skeleton

> Goal: by the end, `npm run dev` starts a process that prints "connected" and stays alive.
> No agent yet — just a clean, typed project and verified credentials.

## What you'll set up

1. Claw Messenger account + number + API key
2. Anthropic API key
3. TypeScript project skeleton (tsconfig, env loading, folder structure, scripts)

There is **no tunnel/ngrok step** — Claw is a WebSocket relay you dial *out* to.

---

## 1. Claw Messenger

1. Sign up at clawmessenger.com and start the **7-day free trial**.
2. During onboarding, **register a phone number** — this becomes your agent's number (the one
  you'll text). Note it down.
3. **Register your own phone number** as an allowed contact (dashboard, or later via
  `POST /api/routes`). *Unregistered numbers are ignored by the relay* — if you skip this,
   your texts silently never arrive. This is the #1 "why isn't it working" gotcha.
4. Copy your **API key** (`cm_live_…`) from the dashboard.

**Why register contacts:** Claw routes only known numbers to your socket. It's an allowlist,
not a bug. Up to 20 numbers per account.

## 2. Anthropic

1. Create a key at console.anthropic.com → `sk-ant-…`.
2. Mastra's model router reads `ANTHROPIC_API_KEY` from the environment automatically when you
  pass a model string like `anthropic/claude-sonnet-4-6`. You don't instantiate an SDK client.

---

## 3. Project skeleton

You already have `package.json` (with `mastra` + `typescript`) and `node_modules`. Add the
core agent package and a couple of dev helpers.

### Install

```bash
npm install @mastra/core
npm install -D tsx @types/node
```

- `@mastra/core` — the `Agent` class and runtime.
- `tsx` — runs TypeScript directly (no build step) for fast dev.
- `@types/node` — Node typings.
- You do **not** need a WebSocket library — Node 22+ exposes a global `WebSocket` client, and
you're on v25.

> **Why `tsx` over `ts-node`:** it's faster, ESM-native, and your `package.json` already has
> `"type": "module"`, so everything stays ESM with no extra config.

### `tsconfig.json` (create at project root)

```jsonc
{
  "compilerOptions": {
    "target": "ES2023",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "types": ["node"],
    "outDir": "dist"
  },
  "include": ["src"]
}
```

### `.env` (create at project root) — and add it to `.gitignore`

```bash
ANTHROPIC_API_KEY=sk-ant-...
CLAW_API_KEY=cm_live_...
CLAW_WS_URL=wss://claw-messenger.onrender.com/ws
CLAW_AGENT_NUMBER=+1...      # your agent's number (from onboarding)
MY_NUMBER=+1...              # your personal number, for quick test sends
```

> **Why a `.env` + `.gitignore`:** secrets never touch git. Node 20.6+ can load it natively
> with `node --env-file=.env`, and `tsx` honors the same flag — so no `dotenv` dependency.

Create `.gitignore` if you don't have one:

```
node_modules
dist
.env
```

### Folder structure (create empty dirs/files as you go in later docs)

```
src/
  index.ts                 # entrypoint: starts the channel (doc 04 wires the agent in)
  channel/
    types.ts               # the Channel interface (doc 02)
    claw.ts                # Claw WebSocket adapter (doc 02)
  mastra/
    agent.ts               # the coach agent (doc 03)
```

### `package.json` scripts

Add a `dev` script:

```jsonc
"scripts": {
  "dev": "tsx --env-file=.env --watch src/index.ts"
}
```

> `--watch` restarts on file save. `--env-file=.env` loads your secrets. Both are built into
> the Node/tsx toolchain — no extra packages.

---

## YOUR TURN ① — a one-line smoke test

Create `src/index.ts` with just enough to prove env + runtime work before any networking:

```ts
f
```

**Why this matters:** "are my secrets actually loaded?" is the most common silent failure. Validating env at startup — and *failing loudly* if something's missing — saves you from debugging a mysterious 401 ten steps later. How strict you are (warn vs throw) is your call.

## Verify

```bash
npm run dev
```

- [ ] It prints your startup log (e.g. `boot ok · claw key: true · anthropic key: true`).
- [ ] If you temporarily blank a key in `.env`, it throws a clear error and exits.
- [ ] No secret values are printed.

Next: `**02-claw-channel.md**` — the WebSocket adapter and connection lifecycle.