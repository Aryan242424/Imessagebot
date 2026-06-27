
import { ClawChannel } from "./channel/claw.js";
import { InboundMessage } from "./channel/types.js";
import { nutritionCoach } from "./mastra/agent.js";
import { requestContext } from "./mastra/agent.js";
import type { ReactionType } from "./mastra/agent.js";

const channel = new ClawChannel(process.env.CLAW_WS_URL!, process.env.CLAW_API_KEY!)

channel.onMessage(async (msg: InboundMessage) => {
    const sender = msg.from;
    channel.markRead(sender)
    channel.startTyping(sender)

    requestContext.set("reactTool", (reactionType: ReactionType) => channel.react(reactionType, msg.messageId))
    requestContext.set("userId", sender)

    console.log(msg)
    let reply
    try {
        const attachments = msg.attachments.map(a => ({type: 'image' as const, mimeType: a.mimeType, image: a.url}))
        const content = [...attachments, {type: 'text' as const, text: msg.text}]
    
        const response  = await nutritionCoach.generate([
         {role: "user", content}   
        ], {
            memory: {resource: sender, thread: sender}, requestContext, maxSteps: 5
        });
        reply = response.text
        console.log(reply)
    }
    catch(e) {
        console.error(e)
        reply = 'Sorry something went wrong'
    }
    

    channel.stopTyping(sender)

    console.log(`[in] ${msg.from}: ${msg.text}`);
    channel.send(sender, reply); // proves send works
  });
  
  await channel.connect();
  console.log("listening…");