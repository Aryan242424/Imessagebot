export interface InboundMessage {
    messageId: string;
    from: string;
    text: string;
    attachments: { url: string; mimeType: string }[];
    isGroup: boolean;
}

export type MessageHandler = (msg: InboundMessage) => void | Promise<void>

export interface Channel {
    connect(): Promise<void>,
    onMessage(handler: MessageHandler): void, // func of func - callback?
    send(to: string, text: string): void,
    close(): void // close web socket
}