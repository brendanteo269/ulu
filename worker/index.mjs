import { neon } from "@neondatabase/serverless";
import { handle } from "./api.mjs";

// kept while this Worker instance lives, so Neon can sleep. A changed answer list shows after the next deploy or restart.
const cache = new Map(); // day -> puzzle
const lists = new Map(); // question id -> answers

function neonDb(sql) {
  return {
    async puzzle(day) {
      if (cache.has(day)) return cache.get(day);
      const rows = await sql`
        select to_char(p.day, 'YYYY-MM-DD') as day, q.id, q.text from puzzles p join questions q on q.id = p.question_id
        where p.day = (select max(day) from puzzles where day <= ${day}) order by p.position`;
      if (!rows.length) return null;
      const puzzle = { day: rows[0].day, questions: rows.map(({ id, text }) => ({ id, text })) };
      cache.set(day, puzzle);
      return puzzle;
    },
    async answers(questionId) {
      if (!lists.has(questionId)) {
        const rows = await sql`select key, name, points from answers where question_id = ${questionId}`;
        lists.set(questionId, new Map(rows.map(({ key, name, points }) => [key, { name, points }])));
      }
      return lists.get(questionId);
    },
    record: ({ day, questionId, key, points }) =>
      sql`insert into results (day, question_id, key, points) values (${day}, ${questionId}, ${key}, ${points})`
        .catch((err) => console.error("result not saved", err.message)),
  };
}

export default {
  async fetch(request, env, ctx) {
    if (env.LIMIT) {
      const { success } = await env.LIMIT.limit({ key: request.headers.get("CF-Connecting-IP") ?? "unknown" });
      if (!success) return new Response("Too many requests", { status: 429 });
    }
    try {
      return await handle(request, neonDb(neon(env.DATABASE_URL)), (p) => ctx.waitUntil(p));
    } catch (err) {
      console.error(err.message);
      return Response.json({ error: "server error" }, { status: 500 });
    }
  },
};
