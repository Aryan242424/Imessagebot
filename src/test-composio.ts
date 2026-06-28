import { Composio } from "composio-core";

const client = new Composio({ apiKey: process.env.COMPOSIO_API_KEY });

// Replace with your entity ID from Composio dashboard
const ENTITY_ID = "default";

async function testWhatsApp() {
  const entity = await client.getEntity(ENTITY_ID);

  // Check connected accounts
  const connections = await entity.getConnections();
  console.log("Connected accounts:", JSON.stringify(connections, null, 2));

  // Send a test message
  const result = await entity.execute("WHATSAPP_SEND_MESSAGE", {
    to: "+1XXXXXXXXXX", // your own number to test
    message: "Hello from Composio test! 🚀",
  });

  console.log("Send result:", JSON.stringify(result, null, 2));
}

testWhatsApp().catch(console.error);
