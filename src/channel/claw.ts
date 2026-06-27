
import { Channel, MessageHandler, InboundMessage } from "./types.js";

export class ClawChannel implements Channel {
    private ws?: WebSocket
    private handler?: MessageHandler
    private pingTimer?: NodeJS.Timeout
    private lastSeenAt?: string
    private reconnectDelay = 1_000

    private closedByUs = false
    private seen = new Set<string>()

    constructor(private url: string, private apiKey: string) {
    }

    private raw(obj: unknown) {
        this.ws?.send(JSON.stringify(obj))
    }

    private stopHeartbeat() {
        if (this.pingTimer) clearInterval(this.pingTimer) // stop timer
    }

    private startHeartbeat() {
        // runs a ping every 30 seconds
        this.stopHeartbeat() // stop n set a new one
        this.pingTimer = setInterval(() => this.raw({type: 'ping'}), 30_000)
    }

    private async handleRaw(data: string) {
        const event = JSON.parse(data)

        switch(event.type) {
            case "pong": return // ws replies connection fine

            case "ping": return this.raw({type: 'pong'})

            case "send.result": 
                if (!event.ok) {
                    console.log("[claw] message send failure")
                }
                return
            
            case "sync.done": 
            console.log(`[claw] sync replayed ${event.count} messages`);
            return;

            case "message": {
                const msg: InboundMessage = {
                    messageId: event.messageId,
                    from: event.from,
                    attachments: event.attachments ?? [],
                    text: event.text ?? "",
                    isGroup: event.isGroup ?? false
                }
                return await this.handleInbound(msg)


            }


            default: return
        }

    }

    onMessage(handler: MessageHandler): void {
        this.handler = handler
    }

    async connect(): Promise<void> {
        // new websocket w url
        const ws = new WebSocket(`${this.url}?key=${this.apiKey}`) 
        this.ws = ws 

        ws.addEventListener("open", () => {
            this.reconnectDelay = 1_000
            console.log("[claw] websocket connected")
            this.startHeartbeat()

            if (this.lastSeenAt) {
                this.raw({type: 'sync', since: this.lastSeenAt})
            }
        })

        ws.addEventListener("message", (ev) => {
            this.handleRaw(ev.data as string)
        })

        ws.addEventListener("close", () => {
            console.log("[claw] socket closed")
            this.stopHeartbeat()

            if (!this.closedByUs) this.scheduleReconnect()
        })

        ws.addEventListener("error", (event) => {
            console.error('[claw] error', event)

        })
    
    }

    async send(to: string, text: string) {
        const msg = {
            type: 'send', to,
            id: crypto.randomUUID(),
                parts: [{ type: "text", value: text }],
    service: "iMessage"
        }

        return this.raw(msg)

    }

    startTyping(to: string) {
        const evt = { type : "typing.start", to }
        return this.raw(evt)

    }

    stopTyping(to: string) {
        const evt = { type : "typing.stop", to }
        return this.raw(evt)

    }

    markRead(to: string) {
        const evt = { type : "read", to }
        return this.raw(evt)

    }

    react(
        reactionType: "love" | "like" | "dislike" | "laugh" | "emphasize" | "question",
        messageId: string
    ) {
        const evt = { type : "reaction", messageId, reactionType, remove: false }
        return this.raw(evt)
    }
 

    close() {
        this.closedByUs = true
        this.stopHeartbeat()
        this.ws?.close()
    }

    private async scheduleReconnect() {
        await new Promise((resolve) => setTimeout(resolve, this.reconnectDelay))
        this.reconnectDelay = Math.min(this.reconnectDelay * 2, 30_000)

        this.connect()
    }

    private async handleInbound(evt: InboundMessage) {
        if (this.seen.has(evt.messageId)) return // duplicate on sync

        this.seen.add(evt.messageId)

        this.lastSeenAt = new Date().toISOString()

        await this.handler?.(evt)



    }
    





}