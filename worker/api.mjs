// The API, with the database passed in so it runs the same on Cloudflare, in dev and in tests.
import { norm, match } from "./match.mjs";

export { norm };
export const today = (now = Date.now()) => new Date(now + 8 * 3600e3).toISOString().slice(0, 10); // Singapore date

export const json = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

const FIRST = "2026-12-28"; // the first paper
// A real calendar date from the first paper up to today. Anything else must not reach the database.
export const playable = (day) => typeof day === "string" && /^\d{4}-\d\d-\d\d$/.test(day) && day >= FIRST && day <= today()
  && !Number.isNaN(Date.parse(day)) && new Date(day).toISOString().startsWith(day);

// The request's JSON, or null if it is malformed or over `max` bytes. Stops reading there, whatever length was declared.
export async function readJson(request, max) {
  const chunks = [];
  let size = 0;
  try {
    for await (const chunk of request.body ?? []) {
      if ((size += chunk.length) > max) return null;
      chunks.push(chunk);
    }
    return JSON.parse(await new Blob(chunks).text());
  } catch { return null; }
}

// Compares secrets by hash, so the time taken says nothing about how much of a guess was right.
export async function same(given, secret) {
  if (!given || !secret) return false;
  const [a, b] = await Promise.all([given, secret].map(async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))));
  return a.reduce((diff, byte, i) => diff | (byte ^ b[i]), 0) === 0;
}

// Rate limit per visitor. One IPv6 connection owns a whole /64, so count that as one visitor.
export const visitor = (ip) => {
  if (!ip?.includes(":")) return ip ?? "unknown";
  const [head, tail = ""] = ip.split("::"), left = head.split(":"), right = tail.split(":");
  const zeros = ip.includes("::") ? Array(Math.max(0, 8 - left.length - right.length)).fill("0") : [];
  return [...left, ...zeros, ...right].slice(0, 4).map((part) => parseInt(part || "0", 16).toString(16)).join(":");
};

// How likely a typical player is to score each number of points: [[points, chance], ...].
// Points measure how little known an answer is, so an answer's chance is taken as 1/points, shared over the whole list.
// ponytail: MISS and 1/points are guesses, not measured. Fit them to the results table once enough people have played.
const MISS = 0.2;
export function odds(answers) {
  const names = new Map([...answers.values()].map(({ name, points }) => [name, points])); // one per answer, not per spelling
  const weight = new Map();
  let sum = 0;
  for (const points of names.values()) {
    weight.set(points, (weight.get(points) ?? 0) + 1 / points);
    sum += 1 / points;
  }
  return [[0, MISS], ...[...weight].sort(([a], [b]) => a - b).map(([points, w]) => [points, +(((1 - MISS) * w) / sum).toFixed(4)])];
}

export async function handle(request, db, defer = (p) => p) {
  const url = new URL(request.url);

  if (url.pathname === "/api/puzzle" && request.method === "GET") {
    const puzzle = await db.puzzle(today());
    if (!puzzle) return json({ error: "no puzzle" }, 404);
    return json({ day: puzzle.day, questions: puzzle.questions.map((q) => q.text),
      odds: puzzle.questions.map((q) => odds(q.answers)) });
  }

  // Every accepted answer by points, highest first: [[points, [name, ...]], ...] per question.
  // ponytail: the page asks only after its paper is finished, but anyone can call this. Really hiding it needs accounts.
  if (url.pathname === "/api/sheet" && request.method === "GET") {
    const day = url.searchParams.get("day");
    if (!playable(day)) return json({ error: "bad request" }, 400);
    const puzzle = await db.puzzle(day);
    if (puzzle?.day !== day) return json({ error: "bad request" }, 400);
    return json(puzzle.questions.map((q) => {
      const bands = new Map();
      for (const { name, points } of q.answers.values()) bands.set(points, (bands.get(points) ?? new Set()).add(name));
      return [...bands].sort(([a], [b]) => b - a).map(([points, names]) => [points, [...names].sort()]);
    }));
  }

  // Every finished total for a paper, the player's own included: [[total, players], ...]. A POST adds theirs first.
  // ponytail: the total is taken on trust, so someone could send made-up ones. Checking it needs a record of each player.
  if (url.pathname === "/api/class" && (request.method === "GET" || request.method === "POST")) {
    const adding = request.method === "POST";
    if (adding && (!request.headers.get("Content-Type")?.startsWith("application/json") || (request.headers.get("Origin") ?? url.origin) !== url.origin))
      return json({ error: "bad request" }, 400);
    const { day, total } = (adding ? await readJson(request, 1000) : { day: url.searchParams.get("day") }) ?? {};
    if (!playable(day)) return json({ error: "bad request" }, 400);
    if (adding) {
      const puzzle = await db.puzzle(day);
      if (puzzle?.day !== day || !Number.isInteger(total) || total < 0 || total > puzzle.questions.length * 100) return json({ error: "bad request" }, 400);
      await db.addTotal(day, total);
    }
    return json(await db.totals(day));
  }

  // A guess, a player's claim after the paper that a rejected guess should have counted, or a daily tally for the owner.
  const claim = url.pathname === "/api/dispute", tally = url.pathname === "/api/count";
  if ((claim || tally || url.pathname === "/api/answer") && request.method === "POST") {
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin) return json({ error: "forbidden" }, 403);
    if (!request.headers.get("Content-Type")?.startsWith("application/json")) return json({ error: "bad request" }, 400);
    const { day, n, answer, event, seconds } = (await readJson(request, 1000)) ?? {};
    // ponytail: each phone says so once a day, but anyone can call this and inflate it. A true count needs accounts.
    if (tally) {
      if (!["visit", "start", "finish"].includes(event)) return json({ error: "bad request" }, 400);
      await defer(db.count(today(), event));
      // over half an hour means the phone was put down, not a slow play
      if (event === "finish" && Number.isInteger(seconds) && seconds > 0 && seconds <= 1800)
        await defer(db.time(today(), Math.max(5, Math.round(seconds / 5) * 5)));
      return json({ ok: true });
    }
    // only today or earlier: nobody may probe a future puzzle
    if (!playable(day) || !Number.isInteger(n) || typeof answer !== "string" || answer.length > 60)
      return json({ error: "bad request" }, 400);
    const puzzle = await db.puzzle(day);
    const question = puzzle?.day === day ? puzzle.questions[n] : undefined;
    if (!question) return json({ error: "bad request" }, 400);
    const key = norm(answer);
    const result = match(answer, question.text, question.answers);
    if (claim) {
      // waits for the database, so the page never says "sent" when it was not
      if (key && result.status !== "scored") await db.dispute({ questionId: question.id, key, said: answer.replace(/\s+/g, " ").trim() });
      return json({ ok: true });
    }
    if (!key) return json(result);
    // misses are saved too (0 points): they show which answers the lists are missing
    await defer(db.record({ day, questionId: question.id, key, points: result.points ?? 0 }));
    return json(result);
  }

  return json({ error: "not found" }, 404);
}
