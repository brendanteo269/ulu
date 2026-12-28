// The API, with the database passed in so it runs the same on Cloudflare, in dev and in tests.
import { norm, closest } from "./match.mjs";

export { norm };
export const today = (now = Date.now()) => new Date(now + 8 * 3600e3).toISOString().slice(0, 10); // Singapore date

const json = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

export async function handle(request, db, defer = (p) => p) {
  const url = new URL(request.url);

  if (url.pathname === "/api/puzzle" && request.method === "GET") {
    const puzzle = await db.puzzle(today());
    if (!puzzle) return json({ error: "no puzzle" }, 404);
    return json({ day: puzzle.day, questions: puzzle.questions.map((q) => q.text) });
  }

  if (url.pathname === "/api/answer" && request.method === "POST") {
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin) return json({ error: "forbidden" }, 403);
    if (!request.headers.get("Content-Type")?.startsWith("application/json")) return json({ error: "bad request" }, 400);
    const text = await request.text();
    let body;
    try { body = text.length <= 500 && JSON.parse(text); } catch { body = null; }
    const { day, n, answer } = body || {};
    // only today or earlier: nobody may probe a future puzzle
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today() || !Number.isInteger(n) || typeof answer !== "string" || answer.length > 60)
      return json({ error: "bad request" }, 400);
    const puzzle = await db.puzzle(day);
    const question = puzzle?.day === day ? puzzle.questions[n] : undefined;
    if (!question) return json({ error: "bad request" }, 400);
    const key = norm(answer);
    if (!key) return json({ status: "unknown" });
    const answers = await db.answers(question.id);
    const hit = answers.get(key);
    // misses are saved too (0 points): they show which answers the lists are missing
    await defer(db.record({ day, questionId: question.id, key, points: hit?.points ?? 0 }));
    if (hit) return json({ status: "scored", name: hit.name, points: hit.points });
    const name = closest(key, answers);
    return json(name ? { status: "suggest", name } : { status: "unknown" });
  }

  return json({ error: "not found" }, 404);
}
