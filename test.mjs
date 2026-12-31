import test from "node:test";
import assert from "node:assert";
import { readFileSync, mkdtempSync, writeFileSync, copyFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { handle, today, odds, readJson, same, visitor } from "./worker/api.mjs";
import { makeDb } from "./worker/db.mjs";
import { closest, match, norm } from "./worker/match.mjs";
import { choose, prepare, onTelegram } from "./worker/daily.mjs";
import { onCheck } from "./worker/check.mjs";
import { isOwner, onStats } from "./worker/stats.mjs";

const saved = [], claims = [];
const answers = new Map([["gulcircle", { name: "Gul Circle", points: 100 }], ["taukwapau", { name: "Tau Kwa Pau", points: 85 }]]);
const db = {
  puzzle: async (day) => ({ day, questions: [{ id: 2, text: "Name a station", answers }] }),
  record: async (r) => saved.push(r),
  dispute: async (d) => claims.push(d),
};
const post = (body, headers = {}) =>
  handle(new Request("https://ulu.test/api/answer", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) }), db);

test("puzzle gives question text and score chances, never answers", async () => {
  const res = await handle(new Request("https://ulu.test/api/puzzle"), db);
  assert.deepStrictEqual(await res.json(), { day: today(), questions: ["Name a station"], odds: [[[0, 0.2], [85, 0.4324], [100, 0.3676]]] });
});

test("scores a guess and saves it", async () => {
  assert.deepStrictEqual(await (await post({ day: today(), n: 0, answer: " GUL-circle " })).json(), { status: "scored", name: "Gul Circle", points: 100 });
  assert.deepStrictEqual(await (await post({ day: today(), n: 0, answer: "nowhere" })).json(), { status: "unknown" });
  assert.strictEqual(saved.length, 2);
});

test("loose near misses are offered back, not scored", async () => {
  for (const [typed, name] of [["TAKUPAU", "Tau Kwa Pau"], ["gul cirlec", "Gul Circle"]])
    assert.deepStrictEqual(await (await post({ day: today(), n: 0, answer: typed })).json(), { status: "suggest", name }, typed);
  for (const typed of ["gu", "laksa"])
    assert.deepStrictEqual(await (await post({ day: today(), n: 0, answer: typed })).json(), { status: "unknown" }, typed);
});

test("part of an answer counts only when it is clear which one", () => {
  const list = new Map([["S.E.A. Aquarium", 10], ["Siloso Beach", 10], ["Fort Siloso", 15], ["Palawan Beach", 30], ["The Palawan @ Sentosa", 85],
    ["Fantasy Island", 100], ["Universal Studios Singapore", 10], ["Sentosa Monorail", 85], ["Tampines", 10]].map(([name, points]) => [norm(name), { name, points }]));
  list.set("singaporeoceanarium", list.get("seaaquarium"));
  const say = (typed) => { const { status, name } = match(typed, "Name an attraction on Sentosa", list); return name ? `${status} ${name}` : status; };
  for (const typed of ["aquarium", "The Aquarium", "aquarium sentosa", "oceanarium", "SEA Aquarium Singapore"]) assert.strictEqual(say(typed), "scored S.E.A. Aquarium", typed);
  assert.strictEqual(say("monorail"), "scored Sentosa Monorail");
  for (const typed of ["aquarum", "acquarium"]) assert.strictEqual(say(typed), "scored S.E.A. Aquarium", typed);
  assert.strictEqual(say("universal"), "suggest Universal Studios Singapore");
  // several answers, a common word that would give away 100 points, the rarer of two readings, only the question's own word
  for (const typed of ["siloso", "beach", "island", "palawan", "sentosa"]) assert.strictEqual(say(typed), "vague", typed);
  for (const typed of ["casino", "Tampines East", "a", "!!"]) assert.strictEqual(say(typed), "unknown", typed);
});

test("a sure misspelling scores, and a different real answer does not", () => {
  const list = (...names) => new Map(names.map((name) => [norm(name), { name, points: 30 }]));
  const say = (typed, question, answers) => { const { status, name } = match(typed, question, answers); return name ? `${status} ${name}` : status; };
  const museums = list("Asian Civilisations Museum", "Peranakan Museum", "National Museum of Singapore");
  for (const typed of ["asian civilisation", "Asian Civilization Museum", "asian civilisation museum", "civilisation asian", "asiancivilisations"])
    assert.strictEqual(say(typed, "Name a museum or heritage gallery", museums), "scored Asian Civilisations Museum", typed);
  const water = list("Lower Peirce", "Upper Peirce", "East Coast Parkway", "Jurong Island");
  assert.strictEqual(say("lower pierce", "Name a place", water), "scored Lower Peirce");
  for (const typed of ["West Coast Parkway", "Jurong"]) assert.doesNotMatch(say(typed, "Name a place", water), /scored/, typed);
  assert.doesNotMatch(say("Soon Kueh", "Name a dish", list("Mee Hoon Kueh")), /scored/);
  const sentosa = new Map([["fortsiloso", { name: "Fort Siloso", points: 15 }], ["fortsilososkywalk", { name: "Fort Siloso Skywalk", points: 85 }]]);
  assert.strictEqual(say("siloso fort", "Name an attraction", sentosa), "scored Fort Siloso");
  const singers = list("Benjamin Kheng", "Narelle Kheng", "Kit Chan");
  for (const typed of ["ben kheng", "Kheng Benjamin"]) assert.strictEqual(say(typed, "Name a singer", singers), "scored Benjamin Kheng", typed);
  for (const typed of ["kheng", "ben"]) assert.doesNotMatch(say(typed, "Name a singer", singers), /scored/, typed);
  const drinks = list("Kopi O Kosong", "Kopi C Kosong", "Kopi Gao");
  for (const typed of ["kopi k kosong", "kopi c gao"]) assert.doesNotMatch(say(typed, "Name a drink", drinks), /scored/, typed);
  // two slips in a longer word, three in a very long one, but never a different thing that shares a word
  for (const typed of ["asian civilizatoin", "asian civlizaton museum", "asain civlisatoin"]) assert.strictEqual(say(typed, "Name a museum or heritage gallery", museums), "scored Asian Civilisations Museum", typed);
  assert.strictEqual(say("madam tussand", "Name an attraction", list("Madame Tussauds")), "scored Madame Tussauds");
  for (const [typed, name] of [["surfing", "Swimming"], ["Wings of Life", "Wings of Time"], ["kuehbully", "Kueh Bugis"], ["Lim Bo Seng", "Lim Boon Keng"]])
    assert.doesNotMatch(say(typed, "Name one", list(name)), /scored/, typed);
  const tutu = new Map([["kuehtutu", { name: "Tutu Kueh", points: 30 }]]); // stored as another spelling
  assert.doesNotMatch(say("kuehbulu", "Name one", tutu), /scored/);
  assert.strictEqual(say("char kuey teow", "Name a dish", list("Char Kway Teow")), "scored Char Kway Teow");
});

test("saying what kind of thing it is helps, and thoughtless guesses give nothing away", () => {
  const list = (names) => new Map(Object.entries(names).flatMap(([name, others]) => [name, ...others].map((s) => [norm(s), { name, points: 85 }])));
  const say = (typed, question, answers) => { const { status, name } = match(typed, question, answers); return name ? `${status} ${name}` : status; };
  const museum = "Name a museum or heritage gallery", museums = list({ "Mint Museum of Toys": [], "Singapore Art Museum": ["sam"], "Red Dot Design Museum": [] });
  for (const typed of ["toy museum", "Singapore Toy Museum", "museum of toys"]) assert.strictEqual(say(typed, museum, museums), "suggest Mint Museum of Toys", typed);
  for (const typed of ["toy", "museum"]) assert.strictEqual(say(typed, museum, museums), "vague", typed);
  assert.strictEqual(say("war museum", museum, museums), "unknown");
  // Krillion's "James method": a first name, or any short word, must not turn into an answer
  const people = list({ "Benjamin Sheares": [], "David Marshall": [], "Sylvester Sim": [], "Stefanie Sun": ["stefanie"] }), who = "Name a Singaporean singer or band";
  for (const typed of ["James", "David", "Benjamin", "Sylvester", "Sylvestor", "cares", "balls"]) assert.doesNotMatch(say(typed, who, people), /scored|suggest/, typed);
  assert.strictEqual(say("Stefanie", who, people), "scored Stefanie Sun");
  const food = list({ "Black Pepper Crab": [], "Long Long Time Ago": [] });
  for (const typed of ["black", "long"]) assert.strictEqual(say(typed, "Name one", food), "vague", typed);
  // another name is hidden from the player, so a typo of one must be very close
  const kueh = list({ "Pineapple Tart": ["kueh tart"], "Pulut Tai Tai": [], "Kueh Lapis": [] }), sort = "Name a type of kueh";
  for (const typed of ["kueh tahu", "kueh tiao", "pulut hitam"]) assert.strictEqual(say(typed, sort, kueh), "unknown", typed);
  assert.doesNotMatch(say("Sabrina", "Name an acronym", list({ ESG: ["spring"] })), /ESG/);
  assert.doesNotMatch(say("West Coast Highway", "Name an expressway", list({ "East Coast Parkway": ["east coast highway"] })), /East/);
  assert.strictEqual(say("bedokreservoir", "Name a reservoir", list({ Bedok: [] })), "scored Bedok");
  assert.strictEqual(say("amk grc", "Name a Group Representation Constituency", list({ "Ang Mo Kio": ["amk"] })), "scored Ang Mo Kio");
});

test("a player can dispute a rejected guess, but not one that already scores", async () => {
  const claim = (body, headers = {}) => handle(new Request("https://ulu.test/api/dispute", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) }), db);
  const before = saved.length;
  for (const answer of ["  Tuas  South ", "gul circle", "!!"]) assert.strictEqual((await claim({ day: today(), n: 0, answer })).status, 200);
  assert.deepStrictEqual(claims, [{ questionId: 2, key: "tuassouth", said: "Tuas South" }]);
  assert.strictEqual(saved.length, before, "a dispute is not a guess");
  assert.strictEqual((await claim({ day: "2999-01-01", n: 0, answer: "x" })).status, 400);
  assert.strictEqual((await claim({ day: today(), n: 0, answer: "x" }, { Origin: "https://evil.test" })).status, 403);
});

test("answer sheet lists each answer once by points, and never a future paper", async () => {
  const sheet = (day) => handle(new Request(`https://ulu.test/api/sheet?day=${day}`), { ...db, puzzle: async (d) => ({ day: d, questions: [{ id: 2, answers: new Map([...answers, ["gul", { name: "Gul Circle", points: 100 }]]) }] }) });
  assert.deepStrictEqual(await (await sheet(today())).json(), [[[100, ["Gul Circle"]], [85, ["Tau Kwa Pau"]]]]);
  for (const day of ["2999-01-01", today(Date.now() + 864e5), "", "x"]) assert.strictEqual((await sheet(day)).status, 400, day);
});

test("the class is every finished total, and only possible ones are added", async () => {
  const kept = new Map([[120, 2]]);
  const desk = { ...db, addTotal: async (day, total) => kept.set(total, (kept.get(total) ?? 0) + 1), totals: async () => [...kept] };
  const send = (body, headers = {}) => handle(new Request("https://ulu.test/api/class", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) }), desk);
  assert.deepStrictEqual(await (await send({ day: today(), total: 85 })).json(), [[120, 2], [85, 1]]);
  assert.deepStrictEqual(await (await handle(new Request(`https://ulu.test/api/class?day=${today()}`), desk)).json(), [[120, 2], [85, 1]]);
  for (const body of [null, {}, { day: today() }, { day: today(), total: 101 }, { day: today(), total: -1 }, { day: today(), total: 1.5 }, { day: "2999-01-01", total: 5 }])
    assert.strictEqual((await send(body)).status, 400, JSON.stringify(body));
  assert.strictEqual((await send({ day: today(), total: 85 }, { Origin: "https://evil.test" })).status, 400);
  assert.strictEqual((await handle(new Request("https://ulu.test/api/class?day=2999-01-01"), desk)).status, 400);
  assert.deepStrictEqual([...kept], [[120, 2], [85, 1]]);
});

test("rejects bad, oversized, future and cross-site requests", async () => {
  for (const body of [null, {}, { day: today(), n: 9, answer: "x" }, { day: today(), n: "0", answer: "x" },
    { day: "2999-01-01", n: 0, answer: "x" }, { day: today(), n: 0, answer: "x".repeat(61) }])
    assert.strictEqual((await post(body)).status, 400, JSON.stringify(body));
  assert.strictEqual((await post({ day: today(), n: 0, answer: "x" }, { Origin: "https://evil.test" })).status, 403);
});

test("Singapore day starts at 16:00 UTC", () => {
  assert.strictEqual(today(Date.UTC(2026, 11, 28, 15, 59)), "2026-12-28");
  assert.strictEqual(today(Date.UTC(2026, 11, 28, 16, 0)), "2026-12-29");
});

test("likelier answers weigh more, and extra spellings change nothing", () => {
  const one = new Map([["a", { name: "A", points: 10 }], ["b", { name: "B", points: 100 }]]);
  const chances = odds(one);
  assert.ok(Math.abs(chances.reduce((s, [, c]) => s + c, 0) - 1) < 0.001);
  assert.ok(chances[1][1] > 9 * chances[2][1]);
  assert.deepStrictEqual(odds(new Map([...one, ["bee", { name: "B", points: 100 }]])), chances);
});

test("class position matches a hand-worked case and rises with the score", () => {
  const js = readFileSync("public/app.js", "utf8");
  const { spreadOf, aheadOf, classmates, fiveNumbers, ordinal, othersIn, standing } = new Function(`${js.slice(js.indexOf("const CLASS"), js.indexOf("async function api"))}; return { spreadOf, aheadOf, classmates, fiveNumbers, ordinal, othersIn, standing };`)();
  const coin = [[0, 0.5], [10, 0.5]]; // two of these: 0, 10, 20 with chances 1/4, 1/2, 1/4
  const spread = spreadOf([coin, coin]);
  assert.deepStrictEqual([0, 10, 20, 200].map((t) => aheadOf(t, spread)), [0.125, 0.5, 0.875, 1]);
  assert.deepStrictEqual(fiveNumbers([100, 10, 40, 20]), [10, 17.5, 30, 55, 100]);
  const others = classmates(spread); // the 39 behind the graph
  assert.deepStrictEqual([0, 10, 20].map((t) => others.filter((o) => o === t).length), [10, 19, 10]);
  // real players: your own total is taken out once, ties share a place and count half
  assert.deepStrictEqual(othersIn([[10, 1], [50, 2], [90, 1]], 50), [10, 50, 90]);
  assert.deepStrictEqual(standing(50, [10, 50, 90, 100]), { place: 3, ahead: 0.375 });
  assert.deepStrictEqual([standing(0, [10, 20]), standing(30, [10, 20])], [{ place: 3, ahead: 0 }, { place: 1, ahead: 1 }]);
  assert.deepStrictEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 40].map(ordinal), ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "40th"]);
});

test("page keeps its security policy, holds no answers and injects no HTML", () => {
  const html = readFileSync("public/index.html", "utf8");
  const js = readFileSync("public/app.js", "utf8");
  assert.match(html, /Content-Security-Policy" content="default-src 'none'/);
  assert.doesNotMatch(html, /unsafe-|<script>|<style>|\son\w+=/i);
  for (const [, id] of js.matchAll(/\$\("(\w+)"\)/g)) assert.ok(html.includes(`id="${id}"`), `missing #${id}`);
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|eval\(|Gul Circle/);
});

const pool = ["Food", "Food", "Food", "Places", "Transport", "Language", "Sport", "Nature"].map((category, id) => ({ id, category, last: null }));

test("a paper has 5 questions from 5 categories, least recently played first", () => {
  for (let run = 0; run < 200; run++) {
    const ids = choose(pool.map((q) => (q.id === 0 || q.id === 7 ? { ...q, last: "2026-12-01" } : q)), 5);
    assert.strictEqual(new Set(ids.map((id) => pool[id].category)).size, 5);
    assert.ok(!ids.includes(0) && !ids.includes(7), "played question picked while fresh ones were left");
  }
  assert.strictEqual(choose(pool.slice(0, 4), 5).length, 2); // too few categories: never doubles up
  assert.ok(!["Food", "Places"].includes(pool[choose(pool, 1, ["Food", "Places"])[0]].category));
});

// The owner's side over a small in-memory database.
function desk() {
  const text = new Map(pool.map((q) => [q.id, `Name a thing ${q.id}`]));
  const lists = new Map(pool.map((q) => [q.id, new Map([["laksa", { name: "Laksa", points: 10 }], ["satay", { name: "Satay", points: 60 }]])]));
  let paper = null;
  const notes = new Map(), dates = new Map(), open = [], misses = [];
  const sent = [];
  const db = {
    paper: async () => paper && { ...paper, questions: paper.ids.map((id) => ({ id, text: text.get(id), category: pool[id].category, note: notes.get(id), checked: dates.get(id) })) },
    pool: async () => pool,
    list: async (id) => new Map(lists.get(id)),
    create: async (day, ids) => (paper = { day, approved: false, ids }),
    swap: async (day, n, id) => (paper = { day, approved: false, ids: paper.ids.with(n, id) }),
    approve: async () => (paper = { ...paper, approved: true }),
    setText: async (id, t) => text.set(id, t),
    setPoints: async (id, name, points) => lists.get(id).forEach((a) => a.name === name && (a.points = points)),
    addSpelling: async (id, key, name, points) => lists.get(id).set(key, { name, points }),
    saveCheck: async ({ id, note, on, rows }) => {
      if (paper.approved || notes.has(id)) return false;
      notes.set(id, note); dates.set(id, on);
      rows.forEach(({ key, name, points }) => lists.get(id).set(key, { name, points }));
      return true;
    },
    missed: async (ids) => ids.includes(misses[0]?.id) ? misses : [],
    disputes: async () => open.filter((x) => x.open).map((x) => ({ ...x, text: text.get(x.questionId) })),
    openDispute: async (id) => open.find((x) => x.id === id && x.open),
    closeDispute: async (id) => (open.find((x) => x.id === id).open = false),
    remove: async (id, name) => lists.get(id).forEach((a, key) => a.name === name && lists.get(id).delete(key)),
  };
  const call = async (method, body) => { if (method === "sendMessage") sent.push(body); };
  const post = (update, secret = "s3cret") => onTelegram(new Request("https://ulu.test/api/telegram", { method: "POST",
    headers: { "X-Telegram-Bot-Api-Secret-Token": secret }, body: JSON.stringify(update) }), { db, call, secret: "s3cret", chat: "7" });
  return { db, call, sent, open, misses, post, type: (line, id = 7) => post({ message: { chat: { id }, text: line } }) };
}
const TOMORROW = today(Date.now() + 864e5);

test("the brief shows everything, repeats until approved, then stops", async () => {
  const d = desk();
  await prepare(d, TOMORROW);
  assert.strictEqual(d.sent.length, 6);
  assert.match(d.sent[0].text, /60: Satay\n10: Laksa/);
  assert.match(d.sent[5].text, /NOT APPROVED/);
  const { ids } = await d.db.paper().then((p) => ({ ids: p.questions.map((q) => q.id) }));
  await prepare(d, TOMORROW);
  assert.deepStrictEqual((await d.db.paper()).questions.map((q) => q.id), ids, "second run must not pick again");
  assert.strictEqual(d.sent.length, 12);
  await d.post({ callback_query: { id: "1", data: d.sent[5].reply_markup.inline_keyboard[0][0].callback_data, message: { chat: { id: 7 } } } });
  assert.strictEqual((await d.db.paper()).approved, true);
  await prepare(d, TOMORROW);
  assert.strictEqual(d.sent.length, 13); // only the "Approved" reply
});

test("the owner can edit points, answers, spellings, wording and questions", async () => {
  const d = desk();
  await prepare(d, TOMORROW);
  const q = (await d.db.paper()).questions[1];
  await d.type("2 LAKSA 30\n2 Ice Kacang 85\n2 Satay = Sate\n2 ask Name a hawker dish");
  assert.deepStrictEqual([...(await d.db.list(q.id))], [["laksa", { name: "Laksa", points: 30 }], ["satay", { name: "Satay", points: 60 }],
    ["icekacang", { name: "Ice Kacang", points: 85 }], ["sate", { name: "Satay", points: 60 }]]);
  assert.strictEqual((await d.db.paper()).questions[1].text, "Name a hawker dish");
  await d.type("2 remove satay");
  assert.deepStrictEqual([...(await d.db.list(q.id)).keys()], ["laksa", "icekacang"]);
  for (const bad of ["2 Laksa 101", "2 Laksa 0", "9 Laksa 30", "0 Laksa 30", "2 remove Nothing", "2 Laksa = laksa", "hello"]) await d.type(bad);
  assert.strictEqual((await d.db.list(q.id)).size, 2);
  assert.strictEqual((await d.db.list(q.id)).get("laksa").points, 30);
  await d.type("ok");
  await d.type("3 swap");
  const paper = await d.db.paper();
  assert.strictEqual(paper.approved, false, "a swapped paper needs approving again");
  assert.strictEqual(new Set(paper.questions.map((x) => x.category)).size, 5);
});

test("the owner settles disputes, even while the paper is locked", async () => {
  const d = desk();
  d.open.push(...["Rojak", "Laksa lemak", "Pizza"].map((said, i) => ({ id: i + 1, questionId: 0, key: norm(said), said, votes: 2, open: true })));
  await prepare(d, today());
  assert.match(d.sent.find((m) => /should count/.test(m.text)).text, /d1\. "Rojak" \(2x\)\nName a thing 0/);
  await d.type("ok");
  for (const bad of ["d1 0", "d1 101", "d1 maybe", "d2 = Nothing", "d9 30", "d99999999999 30"]) await d.type(bad);
  assert.strictEqual((await d.db.disputes()).length, 3);
  await d.type("d1 60\nd2 = laksa\nD3 no");
  assert.strictEqual((await d.db.disputes()).length, 0);
  const list = await d.db.list(0);
  assert.deepStrictEqual([list.get("rojak"), list.get("laksalemak"), list.has("pizza")], [{ name: "Rojak", points: 60 }, { name: "Laksa", points: 10 }, false]);
  d.db.disputes = async () => { throw new Error("no table"); };
  await d.type("show");
  assert.match(d.sent.at(-1).text, /Approved/, "a fault in disputes must not stop the brief");
});

test("a live paper is locked, and strangers are ignored", async () => {
  const d = desk();
  await prepare(d, today());
  assert.strictEqual((await d.post({ message: { chat: { id: 7 }, text: "ok" } }, "wrong")).status, 404);
  await d.type("ok", 8);
  assert.strictEqual((await d.db.paper()).approved, false);
  await d.type("ok");
  const { id } = (await d.db.paper()).questions[0];
  await d.type("1 Laksa 99");
  assert.strictEqual((await d.db.list(id)).get("laksa").points, 10);
  assert.match(d.sent.at(-1).text, /locked/);
});

test("a rehearsal shows misses, clashes and thoughtless hits", () => {
  const dir = mkdtempSync(join(tmpdir(), "ulu-")), put = (name, text) => (writeFileSync(join(dir, name), text), join(dir, name));
  for (const file of ["worker/match.mjs", "tools/rehearse.mjs"]) copyFileSync(new URL(file, import.meta.url), join(dir, file.split("/")[1]));
  const paper = put("p.json", JSON.stringify({ to_check: [{ n: 1, question: "Name a dish", answers: [{ name: "Laksa", points: 10, spellings: ["laksalemak"] }] }] }));
  const add = put("a.json", JSON.stringify([{ name: "Rojak", points: 30, spellings: ["rujak", "laksa", "james"] }]));
  const out = execFileSync(process.execPath, [join(dir, "rehearse.mjs"), paper, "1", add, put("g.txt", "Laksa | laksa lemak, curry mee\nRojak | rujak\n? | rojak")], { encoding: "utf8" });
  rmSync(dir, { recursive: true });
  for (const line of [/CLASH "laksa"/, /MISS "curry mee"/, /WRONG "rojak"/, /THOUGHTLESS "james"/, /2 of 3 fair/]) assert.match(out, line);
});

test("short forms and FM are understood", () => {
  const list = new Map([["keepsingaporeclean", { name: "Keep Singapore Clean", points: 30 }], ["yes933", { name: "YES 933", points: 10 }], ["sgclean", { name: "SG Clean", points: 60 }]]);
  for (const [typed, name] of [["keep sg clean", "Keep Singapore Clean"], ["SG Clean", "SG Clean"], ["yes 93.3 FM", "YES 933"]])
    assert.strictEqual(match(typed, "Name a thing", list).name, name);
  assert.strictEqual(match("fm", "Name a thing", list).status, "vague");
});

test("the Claude check can add and flag, and nothing else", async () => {
  const d = desk();
  const check = (body, key = "k") => onCheck(new Request("https://ulu.test/api/check", { method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${key}` }, body: body && JSON.stringify(body) }), { db: d.db, secret: "k" });
  assert.strictEqual((await check(null, "wrong")).status, 404);
  assert.strictEqual((await onCheck(new Request("https://ulu.test/api/check", { headers: { Authorization: "Bearer undefined" } }), { db: d.db })).status, 404);

  const { day, to_check } = await (await check()).json(); // picks the paper if there is none
  assert.strictEqual(day, TOMORROW);
  assert.strictEqual(to_check.length, 5);
  const { n, question } = to_check[0], { id } = (await d.db.paper()).questions[0], source = "https://example.org/a";
  const add = [{ name: "Rojak", points: 30, spellings: ["Rojak!", "Rujak"], source }, { name: "satay", points: 10, spellings: ["Sate"], source },
    { name: "No source", points: 30 }, { name: "Bad points", points: 100, source }, { name: "x".repeat(61), points: 30, source }, null];
  const doubt = [{ name: "Laksa", reason: "Test\nreason", source }, { name: "Not there", reason: "x" }];
  assert.strictEqual((await check({ day, n, question: "Something else", add })).status, 409);
  assert.deepStrictEqual(await (await check({ day, n, question, add, doubt })).json(), { saved: true, added: 2, doubtful: 1, skipped: 5 });
  assert.strictEqual((await check({ day, n, question, add: [] })).status, 409, "a repeat must not replace the note");
  assert.deepStrictEqual([...(await d.db.list(id))], [["laksa", { name: "Laksa", points: 10 }], ["satay", { name: "Satay", points: 60 }],
    ["rojak", { name: "Rojak", points: 30 }], ["rujak", { name: "Rojak", points: 30 }], ["sate", { name: "Satay", points: 60 }]]);
  assert.strictEqual((await (await check()).json()).to_check.length, 4, "a checked question is not asked for again");
  const { paper } = d.db;
  d.db.paper = async () => { const p = await paper(); return { ...p, questions: p.questions.map((q) => ({ ...q, note: null })) }; }; // later, on a new paper
  assert.strictEqual((await (await check()).json()).to_check.length, 4);
  d.misses.push({ id, key: "rojakk", times: 3 });
  const again = (await (await check()).json()).to_check;
  assert.deepStrictEqual([again.length, again[0].missed, again[1].missed], [5, [["rojakk", 3]], []], "unless players have since typed something that did not score");
  d.db.paper = paper;

  const done = async (time) => (await onCheck(new Request("https://ulu.test/api/check", { method: "POST", headers: { Authorization: "Bearer k" },
    body: '{"done":true}' }), { ...d, secret: "k" }, Date.parse(`${today()}T${time}+08:00`))).json();
  assert.deepStrictEqual([await done("19:40"), d.sent.length], [{ messaged: false }, 0], "the 8pm message is still to come");
  assert.deepStrictEqual(await done("20:30"), { messaged: true });
  assert.match(d.sent[0].text, /1 doubtful[^]*NEW\nRojak 30 \(https[^]*DOUBTFUL[^]*Laksa: Test reason/);
  assert.match(d.sent[1].text, /NOT CHECKED/);
  await d.type("ok");
  assert.strictEqual((await check({ day, n: 2, question: to_check[1].question, add })).status, 409, "an approved paper is closed");
  assert.deepStrictEqual(await done("20:40"), { messaged: false });
  assert.deepStrictEqual((await (await check()).json()).to_check, []);
});

test("impossible days never reach the database", async () => {
  const closed = { puzzle: async () => assert.fail("asked the database") };
  for (const day of ["2026-02-31", "0000-00-00", "2020-01-01", "2026-13-01", "2999-01-01"])
    assert.strictEqual((await handle(new Request(`https://ulu.test/api/sheet?day=${day}`), closed)).status, 400, day);
  for (const day of [[today()], 20261228, null]) assert.strictEqual((await post({ day, n: 0, answer: "x" })).status, 400);
});

test("a request body is read only up to its limit", async () => {
  let pulled = 0;
  const body = new ReadableStream({ pull(c) { pulled++; c.enqueue(new Uint8Array(1000).fill(32)); } }); // never ends
  assert.strictEqual(await readJson(new Request("https://ulu.test", { method: "POST", body, duplex: "half" }), 5000), null);
  assert.ok(pulled < 20);
  assert.strictEqual(await readJson(new Request("https://ulu.test", { method: "POST", body: "{" }), 50), null);
  assert.strictEqual(await readJson(new Request("https://ulu.test"), 50), null);
});

test("secrets, visitor addresses, accents and long guesses", async () => {
  assert.deepStrictEqual([await same("k", "k"), await same("j", "k"), await same(null, "k"), await same("", undefined)], [true, false, false, false]);
  assert.strictEqual(visitor("203.0.113.9"), "203.0.113.9");
  assert.strictEqual(visitor("2001:db8:1:2:3:4:5:6"), visitor("2001:0DB8:1:2::9"));
  assert.notStrictEqual(visitor("2001:db8:1:2::9"), visitor("2001:db8:1:3::9"));
  assert.strictEqual(visitor("2001:db8::1"), "2001:db8:0:0");
  assert.strictEqual(norm("Café"), "cafe");
  assert.ok(norm("\ufdfa".repeat(60)).length <= 60);
  assert.strictEqual(closest("gulcirclex", answers), "Gul Circle");
});

test("the game survives a database outage once a paper is stored", async () => {
  const day = (n) => new Date(Date.UTC(2030, 0, n)).toISOString().slice(0, 10); // days no other test uses: papers are remembered
  let queries = 0, down = false, live = day(1), kv = null;
  const sql = async () => {
    queries++;
    if (down) throw new Error("down");
    return [{ day: live, id: 1, text: "Name a dish", answers: [["laksa", { name: "Laksa", points: 10 }]] }];
  };
  const store = { get: async () => kv && JSON.parse(kv), put: async (key, value) => { kv = value; } };
  const read = makeDb(sql, store);
  assert.strictEqual((await read.puzzle(day(1))).questions[0].answers.get("laksa").points, 10);
  await read.puzzle(day(1));
  assert.strictEqual(queries, 1, "a live paper is read once");
  down = true;
  assert.strictEqual((await read.puzzle(day(2))).day, day(1), "yesterday's paper stands in");
  await assert.rejects(makeDb(sql, undefined).puzzle(day(5)));
  const broken = { get: async () => { throw new Error("KV"); }, put: async () => { throw new Error("KV"); } };
  down = false; live = day(3);
  assert.strictEqual((await makeDb(sql, broken).puzzle(day(3))).day, day(3), "works without KV");
});

test("a long message from the owner is cut off with a warning, not dropped silently", async () => {
  const d = desk();
  await prepare(d, TOMORROW);
  await d.type(Array.from({ length: 12 }, (_, i) => `1 Dish${i} 30`).join("\n"));
  assert.match(d.sent.at(-1).text, /first 10[^]*1 Dish10 30/);
  assert.strictEqual((await d.db.list((await d.db.paper()).questions[0].id)).size, 12); // 2 to start with, 10 added
});

test("only the owner, signed by Telegram within a day, can open the stats", async () => {
  const token = "1:test", now = Date.now();
  const sign = ({ id = 7, at = now, key = token } = {}) => {
    const fields = { auth_date: String(Math.floor(at / 1000)), query_id: "q", signature: "other", user: JSON.stringify({ id, first_name: "A & B" }) };
    const text = Object.keys(fields).sort().map((k) => `${k}=${fields[k]}`).join("\n");
    const hash = createHmac("sha256", createHmac("sha256", "WebAppData").update(key).digest()).update(text).digest("hex");
    return new URLSearchParams({ ...fields, hash }).toString();
  };
  assert.strictEqual(await isOwner(sign(), token, "7"), true);
  for (const bad of [sign({ id: 8 }), sign({ key: "2:other" }), sign({ at: now - 25 * 3600e3 }), sign({ at: now + 3600e3 }), sign().replace("q", "r"), sign().replace(/hash=.*/, ""), "hash=zz", "", null])
    assert.strictEqual(await isOwner(bad, token, "7"), false, bad);
  assert.strictEqual(await isOwner(sign({ key: "" }), "", "7"), false, "no token set");
  const asked = [], get = (query, note) => onStats(new Request(`https://ulu.test/api/stats${query}`, { headers: note ? { "X-Telegram-Init-Data": note } : {} }),
    { db: { stats: async (day) => (asked.push(day), { days: [] }) }, token, chat: "7" });
  assert.strictEqual((await get("")).status, 404);
  assert.strictEqual((await get("?day=2999-01-01", sign())).status, 400, "never a future paper");
  assert.deepStrictEqual(asked, []);
  assert.strictEqual((await get("", sign())).status, 200);
  assert.deepStrictEqual(asked, [today()]);
});

test("visits, starts and finishes are tallied, and nothing else is", async () => {
  const tallied = [], times = [], count = (body, headers = {}) => handle(new Request("https://ulu.test/api/count", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) }),
    { count: async (...row) => tallied.push(row), time: async (...row) => times.push(row) });
  for (const event of ["visit", "start", "finish"]) assert.strictEqual((await count({ event })).status, 200);
  for (const body of [{ event: "x" }, {}, null, { event: ["visit"] }]) assert.strictEqual((await count(body)).status, 400);
  assert.strictEqual((await count({ event: "visit" }, { Origin: "https://evil.test" })).status, 403);
  assert.deepStrictEqual(times, []);
  for (const seconds of [113, 1, 1800, 0, -5, 1801, 9.5, "60", null]) await count({ event: "finish", seconds });
  await count({ event: "start", seconds: 60 });
  assert.deepStrictEqual(times, [115, 5, 1800].map((seconds) => [today(), seconds]));
  assert.deepStrictEqual(tallied.slice(0, 3), ["visit", "start", "finish"].map((event) => [today(), event]));
});

test("the stats page keeps its security policy, and the bot opens it", async () => {
  const html = readFileSync("public/stats.html", "utf8"), js = readFileSync("public/stats.js", "utf8");
  assert.match(html, /Content-Security-Policy" content="default-src 'none'/);
  assert.doesNotMatch(html, /unsafe-|<script>|<style>|\son\w+=/i);
  for (const [, id] of js.matchAll(/\$\("(\w+)"\)/g)) assert.ok(html.includes(`id="${id}"`), `missing #${id}`);
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|eval\(/);
  const d = desk();
  await prepare(d, TOMORROW);
  await d.type("stats");
  assert.match(d.sent.at(-1).reply_markup.inline_keyboard[0][0].web_app.url, /^https:.*\/stats$/);
});

test("search engines get valid pages, and the about page is as locked down as the game", () => {
  const read = (file) => readFileSync(`public/${file}`, "utf8"), site = "https://ulugame.pages.dev/";
  for (const [file, url] of [["index.html", site], ["about.html", `${site}about`]]) {
    const html = read(file);
    assert.match(html, /Content-Security-Policy" content="default-src 'none'/);
    assert.doesNotMatch(html, /unsafe-|<script>|<style>|\son\w+=|noindex/i);
    assert.ok(html.includes(`<link rel="canonical" href="${url}">`) && read("sitemap.xml").includes(`<loc>${url}</loc>`));
    assert.ok(html.match(/name="description" content="([^"]+)"/)[1].length <= 165);
  }
  assert.equal(JSON.parse(read("index.html").match(/ld\+json">([^]+?)<\/script>/)[1])["@graph"].length, 2);
});
