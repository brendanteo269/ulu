// Tomorrow's paper: picks 5 questions from different categories, briefs the owner on Telegram, takes edits and approval.
import { norm, closest } from "./match.mjs";
import { today, same } from "./api.mjs";

const SIZE = 5;
const MAX_LINES = 10; // Cloudflare allows 50 outside calls per request, and a line can take 6
const HELP = `Reply to change it, one change per line. The number is the question.
2 Laksa 30 (set points, or add a new answer)
2 Laksa = Laksa lemak (accept another spelling)
2 remove Laksa
2 ask Name a noodle dish (new wording)
2 swap (another question)
d7 30 (dispute 7: accept it as a new answer worth 30)
d7 = Laksa (dispute 7: another spelling of Laksa)
d7 no (dispute 7: reject it)
stats (who is playing)
show (see it all again)
ok (approve)`;

// Least recently played first, one per category, never a category in `taken`.
export function choose(pool, count, taken = []) {
  const used = new Set(taken), out = [];
  const shuffled = pool.map((q) => ({ q, r: Math.random() })).sort((a, b) => a.r - b.r).map(({ q }) => q);
  for (const q of shuffled.sort((a, b) => (a.last ?? "").localeCompare(b.last ?? ""))) {
    if (out.length === count) break;
    if (used.has(q.category)) continue;
    used.add(q.category);
    out.push(q.id);
  }
  return out;
}

const niceDay = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-SG", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

async function say(call, text, buttons) {
  const parts = text.match(/[^]{1,4000}/g); // Telegram stops at 4096
  for (const [i, part] of parts.entries())
    await call("sendMessage", { text: part, link_preview_options: { is_disabled: true }, ...(buttons && i === parts.length - 1 && { reply_markup: { inline_keyboard: buttons } }) });
}

const buttons = ({ day, approved, questions }) => [
  ...(approved ? [] : [[{ text: "Approve", callback_data: `${day} ok` }]]),
  questions.map((_, i) => ({ text: `Swap ${i + 1}`, callback_data: `${day} ${i + 1} swap` })),
];

async function questionText({ db }, q, n) {
  const bands = new Map(); // points -> names; one name can have several spellings
  for (const { name, points } of (await db.list(q.id)).values()) bands.set(points, (bands.get(points) ?? new Set()).add(name));
  const lines = [...bands].sort(([a], [b]) => b - a).map(([points, names]) => `${points}: ${[...names].join(", ")}`);
  const note = q.note ?? (q.checked ? `Checked by Claude on ${niceDay(q.checked)}.` : "NOT CHECKED by Claude.");
  return `${n}. ${q.text}\n[${q.category}]\n\n${lines.join("\n")}\n\n${note}`;
}

async function brief(ctx, paper) {
  for (const [i, q] of paper.questions.entries()) await say(ctx.call, await questionText(ctx, q, i + 1));
  // an extra: a fault here must not stop the paper from being approved
  const disputes = await ctx.db.disputes().catch((err) => (console.error("disputes", err.message), []));
  if (disputes.length) await say(ctx.call, `Players say these should count:\n\n${disputes.map((d) => `d${d.id}. "${d.said}" (${d.votes}x)\n${d.text}`).join("\n\n")}`);
  const fresh = (await ctx.db.pool()).filter((q) => !q.last).length;
  await say(ctx.call, `${niceDay(paper.day)}\n${paper.questions.map((q, i) => `${i + 1}. ${q.text}`).join("\n")}\n
${paper.approved ? "Approved." : "NOT APPROVED. It stays off the site until you approve."}
Questions never played: ${fresh}\n\n${HELP}`, buttons(paper));
}

// The paper for `day`, picked now if there is none. Nothing if too few categories have questions with points.
export async function draft(db, day) {
  const paper = await db.paper();
  if (paper && paper.day >= day) return paper;
  const ids = choose(await db.pool(), SIZE);
  if (ids.length < SIZE) return null;
  await db.create(day, ids);
  return db.paper();
}

// Safe to run again: picks once, and says nothing after approval.
export async function prepare(ctx, day) {
  const paper = await draft(ctx.db, day);
  if (!paper) return say(ctx.call, `No paper for ${niceDay(day)}: fewer than ${SIZE} categories have questions with points.`);
  if (!paper.approved) await brief(ctx, paper);
}

// "d7 30", "d7 = Laksa" or "d7 no": settles a player's dispute. The change counts from the next time the question is played.
async function settle({ db }, id, verdict) {
  const d = id < 2 ** 31 ? await db.openDispute(Number(id)) : null;
  if (!d) return `There is no open dispute d${id}.`;
  if (/^no$/i.test(verdict)) return await db.closeDispute(d.id), `d${id} rejected: "${d.said}".`;
  const answers = await db.list(d.questionId), same = verdict.match(/^=\s*(.+)$/)?.[1];
  const hit = same ? answers.get(norm(same)) : { name: d.said, points: /^\d+$/.test(verdict) ? Number(verdict) : 0 };
  if (!hit) {
    const near = closest(norm(same), answers);
    return `That question has no answer "${same}".${near ? ` Did you mean ${near}?` : ""}`;
  }
  if (hit.points < 1 || hit.points > 100) return `Reply "d${id} 30" (points 1 to 100), "d${id} = Laksa" or "d${id} no".`;
  if (!answers.has(d.key)) await db.addSpelling(d.questionId, d.key, hit.name, hit.points);
  await db.closeDispute(d.id);
  return same ? `d${id} accepted: "${d.said}" now counts as ${hit.name}.` : `d${id} accepted: ${d.said}, ${hit.points}.`;
}

// Telegram signs whoever opens this button, which is what lets the page in (stats.mjs).
async function openStats(call) {
  const button = { text: "Stats", web_app: { url: "https://ulugame.pages.dev/stats" } };
  await say(call, "Who is playing:", [[button]]);
  await call("setChatMenuButton", { menu_button: { type: "web_app", ...button } }); // and keep it beside the message box
}

// One line from the owner. Returns the reply, or nothing if it already sent one.
async function run(ctx, line, paper) {
  const { db } = ctx;
  if (/^(show|\/start|help)$/i.test(line)) return void (await brief(ctx, paper));
  if (/^\/?stats$/i.test(line)) return void (await openStats(ctx.call));
  const locked = paper.approved && paper.day <= today();
  if (/^(ok|approved?)$/i.test(line)) {
    await db.approve(paper.day);
    return `Approved. ${paper.day <= today() ? "It is live within a minute." : `Goes live at 12am, ${niceDay(paper.day)}.`}`;
  }
  const [, id, verdict] = line.match(/^d(\d+)\s*(.+)$/i) ?? [];
  if (id) return settle(ctx, id, verdict);
  const [, n, rest] = line.match(/^(\d+)\s+(.+)$/) ?? [];
  const q = paper.questions[n - 1];
  if (!q) return `Did not understand "${line}".\n\n${HELP}`;
  if (locked) return "That paper is already live, so it is locked. The next one comes at 8pm.";

  if (/^swap$/i.test(rest)) {
    const ids = paper.questions.map(({ id }) => id);
    const others = paper.questions.filter((x) => x !== q).map((x) => x.category);
    const [id] = choose((await db.pool()).filter((x) => !ids.includes(x.id)), 1, others);
    if (id === undefined) return "No other question fits: the 5 must be from different categories.";
    await db.swap(paper.day, n - 1, id);
    const now = await db.paper();
    return void (await say(ctx.call, `Swapped. ${await questionText(ctx, now.questions[n - 1], n)}`, buttons(now)));
  }
  const wording = rest.match(/^ask\s+(.+)$/i)?.[1];
  if (wording) {
    if (wording.length > 120) return "Too long: keep the question to 120 characters.";
    await db.setText(q.id, wording);
    return `Q${n} now asks: ${wording}`;
  }

  const answers = await db.list(q.id);
  const missing = (name) => {
    const near = closest(norm(name), answers);
    return `Q${n} has no answer "${name}".${near ? ` Did you mean ${near}?` : ""}`;
  };
  const gone = rest.match(/^remove\s+(.+)$/i)?.[1];
  if (gone) {
    const hit = answers.get(norm(gone));
    if (!hit) return missing(gone);
    if (new Set([...answers.values()].map((a) => a.name)).size === 1) return "That is the only answer left. Swap the question instead.";
    await db.remove(q.id, hit.name);
    return `Q${n} removed ${hit.name} (was ${hit.points}).`;
  }
  const [, name, spelling] = rest.match(/^(.+?)\s*=\s*(.+)$/) ?? [];
  if (spelling) {
    const hit = answers.get(norm(name)), key = norm(spelling);
    if (!hit) return missing(name);
    if (!key || key.length > 60) return `"${spelling}" cannot be used as a spelling.`;
    if (answers.has(key)) return `Q${n} already accepts "${spelling}" for ${answers.get(key).name}.`;
    await db.addSpelling(q.id, key, hit.name, hit.points);
    return `Q${n} also accepts "${spelling}" for ${hit.name}.`;
  }
  const [, answer, digits] = rest.match(/^(.+?)\s+(\d+)$/) ?? [];
  if (!answer) return `Did not understand "${line}".\n\n${HELP}`;
  const points = Number(digits), key = norm(answer), hit = answers.get(key);
  if (points < 1 || points > 100) return "Points must be 1 to 100.";
  if (hit) {
    await db.setPoints(q.id, hit.name, points);
    return `Q${n} ${hit.name}: ${hit.points} → ${points}`;
  }
  if (!key || answer.length > 60) return `"${answer}" cannot be used as an answer.`;
  const near = closest(key, answers);
  await db.addSpelling(q.id, key, answer, points);
  return `Q${n} added NEW answer ${answer}: ${points}${near ? `. It looks like ${near}. If it is the same thing, send "${n} remove ${answer}" and "${n} ${near} = ${answer}".` : ""}`;
}

// Telegram's webhook. Only Telegram knows the secret, and only the owner's chat is obeyed.
export async function onTelegram(request, { db, call, secret, chat }) {
  if (request.method !== "POST" || !chat || !(await same(request.headers.get("X-Telegram-Bot-Api-Secret-Token"), secret)))
    return new Response("Not found", { status: 404 });
  const update = await request.json();
  const { message, callback_query: press } = update;
  if (String((press?.message ?? message)?.chat?.id) !== String(chat)) return new Response("ok");
  const ctx = { db, call };
  // always answer 200: Telegram repeats anything else, and a repeated swap would swap again
  try {
    if (press) await call("answerCallbackQuery", { callback_query_id: press.id });
    let lines = (press?.data ?? message?.text ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
    let paper = await db.paper();
    if (!paper) return await say(call, "No paper yet. The first one comes at 8pm."), new Response("ok");
    if (press) {
      const [day, ...command] = lines[0].split(" ");
      if (day !== paper.day) return await say(call, "That button belongs to an older paper."), new Response("ok");
      lines = [command.join(" ")];
    }
    const replies = [];
    const extra = lines.splice(MAX_LINES);
    for (const line of lines) {
      const reply = await run(ctx, line, paper);
      if (reply) replies.push(reply);
      paper = await db.paper();
    }
    if (extra.length) replies.push(`\nToo many lines: only the first ${MAX_LINES} were done. Send the rest again, from:\n${extra[0]}`);
    if (replies.length) await say(call, replies.join("\n"), paper.approved ? undefined : buttons(paper));
  } catch (err) {
    console.error(err.message);
    await say(call, `That failed: ${err.message}`).catch(() => {});
  }
  return new Response("ok");
}
