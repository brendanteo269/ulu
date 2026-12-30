// The owner's stats page (public/stats.html), opened from a button in the Telegram bot.
import { json, playable, today } from "./api.mjs";

const HOURS = 24;
const hmac = async (key, text) => {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(text)));
};

// Telegram signs who opened the page with the bot's token, so no password is needed.
// https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
export async function isOwner(signed, token, chat, now = Date.now()) {
  if (!signed || !token || !chat) return false;
  try {
    const fields = new URLSearchParams(signed), hash = fields.get("hash") ?? "";
    fields.delete("hash");
    const text = [...fields].map(([k, v]) => `${k}=${v}`).sort().join("\n");
    const key = await crypto.subtle.importKey("raw", await hmac(new TextEncoder().encode("WebAppData"), token), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const given = Uint8Array.from(hash.match(/^[0-9a-f]{64}$/)?.[0].match(/../g) ?? [], (b) => parseInt(b, 16));
    if (!(await crypto.subtle.verify("HMAC", key, given, new TextEncoder().encode(text)))) return false;
    const age = now / 1000 - Number(fields.get("auth_date"));
    return age > -60 && age < HOURS * 3600 && String(JSON.parse(fields.get("user")).id) === String(chat);
  } catch { return false; }
}

export async function onStats(request, { db, token, chat }) {
  if (request.method !== "GET" || !(await isOwner(request.headers.get("X-Telegram-Init-Data"), token, chat))) return json({ error: "not found" }, 404);
  const day = new URL(request.url).searchParams.get("day") ?? today();
  if (!playable(day)) return json({ error: "bad request" }, 400);
  return json({ day, today: today(), ...(await db.stats(day, today())) });
}
