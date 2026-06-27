# 02 · The Claw Channel — WebSocket adapter & connection lifecycle

> This is the densest doc and the heart of the transport. By the end you can text your agent
> number and watch the raw message print in your terminal — and have it echo a reply back.
> The agent brain comes in docs 03–04; here we just move bytes reliably.

## What you're building

A `Channel` — a small object that hides *all* the WebSocket details behind four methods:

```
connect()              open the socket, keep it alive, auto-reconnect
onMessage(handler)     register a callback fired for each inbound text
send(to, text)         send an outbound message
close()                shut down cleanly
```

Everything above the channel (the agent) deals in `(from, text) → reply`. It never sees
`ws.send`, ping/pong, or reconnect logic. **That boundary is the whole point** — swap Claw for
SendBlue later and only `claw.ts` changes.

## Why an adapter, and why these four methods

- The agent shouldn't know its messages travel over a WebSocket vs a webhook. Coupling it to
  Claw's wire format would force a rewrite to ever change providers.
- Four methods is the minimum surface for v1. We'll *extend* the interface (not rewrite it)
  with `react()` and `typing()` in M4 — the agent code written against `onMessage`/`send`
  keeps working untouched.

---

## The Claw wire protocol (what actually crosses the socket)

From the API docs — the messages you care about for v1:

**Outbound (you → Claw):**
```jsonc
{ "type": "send", "id": "msg-1", "to": "+1...", "parts": [{ "type": "text", "value": "hi" }], "service": "iMessage" }
{ "type": "ping" }                              // keepalive
{ "type": "sync", "since": "2026-06-25T14:30:00Z" } // replay missed msgs after reconnect
```

**Inbound (Claw → you):**
```jsonc
{ "type": "message", "messageId": "abc", "from": "+1...", "text": "hey", "attachments": [], "isGroup": false }
{ "type": "send.result", "id": "msg-1", "ok": true, "messageId": "..." } // ack for your send
{ "type": "pong" }                              // reply to your ping
{ "type": "sync.done", "count": 5 }             // end of replay
{ "type": "error", "code": "...", "message": "..." }
```

Three lifecycle rules from the docs, and **why each exists**:

| Rule | Why |
|---|---|
| Ping/pong every ~30s; connections idle 90s are closed | The relay drops silent sockets to reclaim resources. Your ping is a heartbeat saying "still here." |
| On disconnect, reconnect with exponential backoff (cap 30s) | Hammering reconnects after an outage makes things worse. Backoff is polite and self-healing. |
| After reconnect, `sync since:<last-seen>` to replay | While disconnected, texts still arrived at the relay. Sync is how you catch up — at-least-once delivery. |

---

## Step 1 — the interface (`src/channel/types.ts`)

```ts
// src/channel/types.ts
export interface InboundMessage {
  messageId: string;
  from: string;            // E.164, e.g. "+1415..."
  text: string;
  attachments: { url: string; mimeType: string }[]; // empty in v1; photos in M3
  isGroup: boolean;
}

export type MessageHandler = (msg: InboundMessage) => void | Promise<void>;

export interface Channel {
  connect(): Promise<void>;
  onMessage(handler: MessageHandler): void;
  send(to: string, text: string): Promise<void>;
  close(): void;
}
```

> **Why normalize into `InboundMessage`:** the agent consumes *your* shape, not Claw's raw
> JSON. When you add a second provider, you map *its* payload into this same shape and nothing
> downstream changes.

---

## Step 2 — the Claw adapter skeleton (`src/channel/claw.ts`)

I'm giving you the structure and the parts that are pure boilerplate. **Two decisions are
yours** (marked `YOUR TURN`): the reconnect/backoff policy and the dedup guard.

```ts
// src/channel/claw.ts
import type { Channel, MessageHandler, InboundMessage } from "./types.js";

export class ClawChannel implements Channel {
  private ws?: WebSocket;            // Node 22+ global; no `ws` package needed
  private handler?: MessageHandler;
  private pingTimer?: NodeJS.Timeout;
  private lastSeenAt?: string;       // ISO timestamp of last inbound, for sync-on-reconnect
  private closedByUs = false;
  private seen = new Set<string>();  // messageIds already processed (dedup)

  constructor(private url: string, private apiKey: string) {}

  onMessage(handler: MessageHandler) {
    this.handler = handler;
  }

  async connect(): Promise<void> {
    const ws = new WebSocket(`${this.url}?key=${this.apiKey}`);
    this.ws = ws;

    ws.addEventListener("open", () => {
      console.log("[claw] connected");
      this.startHeartbeat();
      // After a reconnect, replay anything we missed.
      if (this.lastSeenAt) {
        this.raw({ type: "sync", since: this.lastSeenAt });
      }
    });

    ws.addEventListener("message", (ev) => this.handleRaw(ev.data as string));

    ws.addEventListener("close", () => {
      console.log("[claw] socket closed");
      this.stopHeartbeat();
      if (!this.closedByUs) this.scheduleReconnect(); // <-- YOUR TURN ②
    });

    ws.addEventListener("error", (e) => console.error("[claw] error", e));
  }

  send(to: string, text: string): Promise<void> {
    this.raw({
      type: "send",
      id: crypto.randomUUID(),
      to,
      parts: [{ type: "text", value: text }],
      service: "iMessage",
    });
    return Promise.resolve();
  }

  close() {
    this.closedByUs = true;
    this.stopHeartbeat();
    this.ws?.close();
  }

  // ---- internals ----

  private raw(obj: unknown) {
    this.ws?.send(JSON.stringify(obj));
  }

  private startHeartbeat() {
    this.stopHeartbeat();
    this.pingTimer = setInterval(() => this.raw({ type: "ping" }), 30_000);
  }

  private stopHeartbeat() {
    if (this.pingTimer) clearInterval(this.pingTimer);
  }

  private async handleRaw(data: string) {
    const evt = JSON.parse(data);

    switch (evt.type) {
      case "pong":
        return; // heartbeat ack, nothing to do
      case "send.result":
        if (!evt.ok) console.error("[claw] send failed:", evt.error);
        return;
      case "sync.done":
        console.log(`[claw] sync replayed ${evt.count} messages`);
        return;
      case "error":
        console.error("[claw] server error:", evt.code, evt.message);
        return;
      case "message":
        return this.handleInbound(evt);
      default:
        return; // typing/status/reaction — ignored until later milestones
    }
  }

  private async handleInbound(evt: any) {
    // ---- YOUR TURN ③: dedup + last-seen tracking (see below) ----
    const msg: InboundMessage = {
      messageId: evt.messageId,
      from: evt.from,
      text: evt.text ?? "",
      attachments: evt.attachments ?? [],
      isGroup: evt.isGroup ?? false,
    };
    await this.handler?.(msg);
  }

  // YOUR TURN ②: implement reconnect with exponential backoff (cap 30s)
  private scheduleReconnect() {
    throw new Error("TODO: implement exponential backoff reconnect");
  }
}
```

---

## YOUR TURN ② — reconnect with exponential backoff

**Why this is yours:** resilience policy is a real engineering choice. Reconnect too
aggressively and you spam the relay (and may get rate-limited); too slowly and your coach goes
deaf for minutes after a blip. Implement `scheduleReconnect()`:

- Start small (e.g. 1s), **double each failed attempt**, **cap at 30s** (the docs' max).
- On a *successful* `open`, **reset** the delay back to the start.
- Call `this.connect()` again after the delay.

```ts
private reconnectDelay = 1_000;

private scheduleReconnect() {
  // TODO(you):
  //  - wait this.reconnectDelay ms, then call this.connect()
  //  - double this.reconnectDelay, capped at 30_000
  //  - remember to reset this.reconnectDelay back to 1_000 inside the "open" handler
}
```

*Consider:* should you give up after N attempts and alert yourself, or retry forever? For a
personal bot, "retry forever, log loudly" is reasonable — but it's your call.

## YOUR TURN ③ — dedup + last-seen tracking

**Why this is yours:** `sync`-on-reconnect means the *same* message can arrive twice (once
live, once replayed). Without a guard, your coach double-replies. Also, `sync` needs to know
*from when* to replay. Fill in the top of `handleInbound`:

```ts
private async handleInbound(evt: any) {
  // TODO(you):
  //  1. If this.seen has evt.messageId -> return early (duplicate, skip).
  //  2. Add evt.messageId to this.seen.
  //  3. Update this.lastSeenAt = evt.date ?? new Date().toISOString()
  //     (so a future reconnect's `sync since:` starts from here).
  //  ... then build InboundMessage and call the handler (code below).
}
```

*Consider:* an unbounded `Set<string>` grows forever. For v1 it's fine; jot a note to bound it
(e.g. keep the last N ids, or move dedup into the DB once M2 adds one).

---

## Step 3 — prove it end-to-end with a temporary echo

Before the agent exists, wire a dumb echo in `src/index.ts` so you can *see* the loop work:

```ts
// src/index.ts (temporary — replaced by the agent in doc 04)
import { ClawChannel } from "./channel/claw.js";

const channel = new ClawChannel(process.env.CLAW_WS_URL!, process.env.CLAW_API_KEY!);

channel.onMessage(async (msg) => {
  console.log(`[in] ${msg.from}: ${msg.text}`);
  await channel.send(msg.from, `echo: ${msg.text}`); // proves send works
});

await channel.connect();
console.log("listening…");
```

## Verify

```bash
npm run dev
```

- [ ] Terminal prints `[claw] connected` then `listening…`.
- [ ] Text your **agent number** from your registered phone. Terminal logs `[in] +1…: <your text>`.
- [ ] You receive `echo: <your text>` back as an iMessage. **The full loop works.**
- [ ] Kill your wifi for ~20s and restore it: you see the socket close, backoff reconnect, and
      `[claw] connected` again (proves YOUR TURN ②).
- [ ] Texting the same word twice does not produce duplicate processing in your logs after a
      forced reconnect (proves YOUR TURN ③).

> If texts never arrive: re-check that **your phone number is registered** in the Claw
> dashboard (doc 01, step 3). Unregistered numbers are silently dropped.

Next: **`03-coach-agent.md`** — replace `echo:` with an actual coach.
