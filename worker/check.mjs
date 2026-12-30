// The private link for the nightly Claude check. It can read the unapproved paper, add answers to it and flag doubts.
// It cannot remove or rescore anything, touch a paper that is approved, or approve one.
import { norm } from "./match.mjs";
import { today, readJson, same } from "./api.mjs";
import { draft, prepare } from "./daily.mjs";

const POINTS = [10, 30, 60, 85]; // 15 and 100 are the owner's picks
const FRESH_DAYS = 180; // a question is checked again after this long
const json = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const words = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const link = (v) => (typeof v === "string" && /^https:\/\/[^\s]{4,300}$/.test(v) ? v : "");

// Turns suggestions into rows to save and a note for the brief. Anything malformed is skipped and counted.
export function review(answers, { add, doubt }) {
  const rows = [], added = [], doubts = [], taken = new Map(answers);
  let skipped = 0;
  for (const a of Array.isArray(add) ? add.slice(0, 150) : []) {
    const name = words(a?.name, 61), source = link(a?.source), hit = taken.get(norm(name));
    // another way to type an answer already listed needs no source; a new answer does
    if (!norm(name) || name.length > 60 || (!hit && (!source || !POINTS.includes(a.points)))) { skipped++; continue; }
    const entry = hit ?? { name, points: a.points };
    const spellings = [name, ...(Array.isArray(a.spellings) ? a.spellings.slice(0, 60) : [])].map((s) => words(s, 61)).filter((s) => {
      const key = norm(s);
      if (!key || key.length > 60 || s.length > 60 || taken.has(key)) return false;
      taken.set(key, entry);
      rows.push({ key, name: entry.name, points: entry.points });
      return true;
    });
    const more = spellings.length > 5 ? ` and ${spellings.length - 5} more` : ""; // the brief has to stay readable
    if (spellings.length) added.push(hit ? `${hit.name}: also accepts ${spellings.slice(0, 5).join(", ")}${more}` : `${name} ${a.points} (${source})`);
  }
  for (const d of Array.isArray(doubt) ? doubt.slice(0, 40) : []) {
    const hit = answers.get(norm(words(d?.name, 60))), reason = words(d?.reason, 200);
    if (!hit || !reason) { skipped++; continue; }
    doubts.push(`${hit.name}: ${reason}${link(d.source) && ` (${d.source})`}`);
  }
  const note = [
    `Checked by Claude: ${added.length} added, ${doubts.length} doubtful.`,
    ...(added.length ? ["", "NEW", ...added] : []), ...(doubts.length ? ["", "DOUBTFUL (still in the list)", ...doubts] : []),
  ].join("\n");
  return { rows, note, added: added.length, doubtful: doubts.length, skipped };
}

export async function onCheck(request, { db, call, secret }, now = Date.now()) {
  if (!(await same(request.headers.get("Authorization"), secret && `Bearer ${secret}`))) return new Response("Not found", { status: 404 });

  if (request.method === "GET") {
    const paper = await draft(db, today(now + 864e5));
    if (!paper) return json({ error: "no paper could be drafted" }, 409);
    const stale = today(now - FRESH_DAYS * 864e5);
    const questions = [], missed = new Map();
    for (const { id, key, times } of await db.missed(paper.questions.map((q) => q.id))) missed.set(id, [...(missed.get(id) ?? []), [key, times]]);
    for (const [i, q] of paper.questions.entries()) {
      if (paper.approved || q.note || (q.checked && q.checked > stale && !missed.has(q.id))) continue; // new misses are worth another look
      const byName = new Map();
      for (const [key, { name, points }] of await db.list(q.id)) {
        const a = byName.get(name) ?? { name, points, spellings: [] };
        if (key !== norm(name)) a.spellings.push(key);
        byName.set(name, a);
      }
      questions.push({ n: i + 1, question: q.text, category: q.category, answers: [...byName.values()], missed: missed.get(q.id) ?? [] });
    }
    return json({ day: paper.day, approved: paper.approved, to_check: questions });
  }

  if (request.method === "POST") {
    const body = await readJson(request, 300_000);
    const paper = await db.paper();
    if (body?.done === true) {
      // before 8pm the usual message is still to come and will show the notes
      const late = new Date(now + 8 * 36e5).getUTCHours() >= 20 && paper?.day > today(now) && !paper.approved;
      if (late) await prepare({ db, call }, paper.day);
      return json({ messaged: late });
    }
    const q = Number.isInteger(body?.n) ? paper?.questions[body.n - 1] : undefined;
    // the question text must match too: the owner may have swapped or reworded it since it was read
    if (!q || body.day !== paper.day || body.question !== q.text) return json({ error: "not a question on the current paper; GET again" }, 409);
    if (paper.approved) return json({ error: "already approved; nothing saved" }, 409);
    const { rows, note, ...counts } = review(await db.list(q.id), body);
    // a repeat (say, after a lost reply) must not replace the note that lists what was really added
    if (!(await db.saveCheck({ day: paper.day, position: body.n - 1, id: q.id, note, on: today(now), rows })))
      return json({ error: "already checked, or the paper changed; nothing saved. GET again" }, 409);
    return json({ saved: true, ...counts });
  }
  return new Response("Not found", { status: 404 });
}
