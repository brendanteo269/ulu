// Connects your Telegram bot to the Worker. Run it yourself after deploying: node tools/set-telegram.mjs
// The token goes straight to Cloudflare. Nothing is printed or saved.
import { randomBytes, randomInt } from "node:crypto";
import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline";

const SITE = "https://ulu.brainchilding.workers.dev";
const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
const token = (await new Promise((done) => {
  rl.question("Paste the bot token from @BotFather, then Enter (it stays hidden): ", done);
  rl._writeToOutput = () => {}; // do not echo what is pasted
})).trim();
rl.close();
console.log();

async function call(method, body = {}) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!data.ok) throw new Error(`Telegram ${method}: ${data.description}`);
  return data.result;
}

const bot = await call("getMe");
await call("deleteWebhook"); // getUpdates does not work while a webhook is set
const code = String(randomInt(100000, 1000000)); // proves the chat is yours, not a stranger's
console.log(`Open https://t.me/${bot.username}, press Start, and send it: ${code}`);
let chat, offset = 0;
for (const end = Date.now() + 5 * 60e3; !chat && Date.now() < end; )
  for (const { update_id, message } of await call("getUpdates", { offset, timeout: 20 })) {
    offset = update_id + 1;
    if (message?.text?.trim() === code && message.chat.type === "private") chat = message.chat.id;
  }
if (!chat) throw new Error("No code received in 5 minutes. Run this again.");
await call("getUpdates", { offset }); // mark the code as read, so it is not sent to the Worker

const secret = randomBytes(32).toString("hex");
for (const [name, value] of Object.entries({ TELEGRAM_TOKEN: token, TELEGRAM_CHAT: String(chat), TELEGRAM_SECRET: secret })) {
  const put = spawnSync("npx", ["wrangler", "secret", "put", name], { input: value, stdio: ["pipe", "inherit", "inherit"] });
  if (put.status) process.exit(put.status);
}
await call("setWebhook", { url: `${SITE}/api/telegram`, secret_token: secret, allowed_updates: ["message", "callback_query"], max_connections: 1 });
await call("sendMessage", { chat_id: chat, text: "Ulu is connected. Tomorrow's paper comes here at 8pm every day." });
console.log("Connected. Check Telegram for a message from your bot.");
