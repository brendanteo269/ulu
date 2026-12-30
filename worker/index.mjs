import { neon } from "@neondatabase/serverless";
import { handle, today, visitor } from "./api.mjs";
import { makeDb } from "./db.mjs";
import { prepare, onTelegram } from "./daily.mjs";
import { onCheck } from "./check.mjs";
import { onStats } from "./stats.mjs";

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// Tries 3 times when Telegram is busy, down or silent. Any other refusal would only be refused again.
const telegram = (env) => async (method, body) => {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/${method}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT, ...body }),
      signal: AbortSignal.timeout(10e3),
    }).catch((err) => ({ status: 503, text: () => err.name })); // the name only: the address holds the token
    if (res.ok) return;
    const why = await res.text();
    if (attempt === 3 || (res.status !== 429 && res.status < 500)) throw new Error(`Telegram ${method}: ${res.status} ${why}`);
    await wait(attempt * 2000);
  }
};

// Gives up on a silent database, so a player is not left hanging
const database = (env, seconds) => makeDb(neon(env.DATABASE_URL, { fetchOptions: { signal: AbortSignal.timeout(seconds * 1000) } }), env.PAPER);

export default {
  async fetch(request, env, ctx) {
    try {
      // a fault in the limiter itself must not take the game down
      const { success } = (await env.LIMIT?.limit({ key: visitor(request.headers.get("CF-Connecting-IP")) }).catch(() => null)) ?? { success: true };
      if (!success) return new Response("Too many requests", { status: 429 });
      const { pathname } = new URL(request.url);
      const db = database(env, pathname === "/api/check" || pathname === "/api/telegram" ? 25 : 6);
      if (pathname === "/api/check") return await onCheck(request, { db, call: telegram(env), secret: env.CHECK_SECRET });
      if (pathname === "/api/stats") return await onStats(request, { db, token: env.TELEGRAM_TOKEN, chat: env.TELEGRAM_CHAT });
      if (pathname === "/api/telegram")
        return await onTelegram(request, { db, call: telegram(env), secret: env.TELEGRAM_SECRET, chat: env.TELEGRAM_CHAT });
      return await handle(request, db, (p) => ctx.waitUntil(p));
    } catch (err) {
      console.error(err.message);
      return Response.json({ error: "server error" }, { status: 500 });
    }
  },

  // 8pm and 11pm Singapore time (wrangler.jsonc): tomorrow's paper. The 11pm run only speaks up if it is still not approved.
  async scheduled(event, env) {
    // Cloudflare does not repeat a failed run, and the next one is hours away
    for (let attempt = 1; ; attempt++) {
      try {
        return await prepare({ db: database(env, 60), call: telegram(env) }, today(event.scheduledTime + 864e5));
      } catch (err) {
        console.error(`brief, attempt ${attempt}:`, err.message);
        if (attempt === 3) throw err;
        await wait(30e3);
      }
    }
  },
};
