// Shows what players would get for a list of guesses, before anything is saved. Used by the nightly check.
// node rehearse.mjs paper.json <n> add.json guesses.txt
//   paper.json: the reply to GET /api/check. add.json: the draft "add" list, or [].
//   guesses.txt: one line per answer, "Exact Answer Name | guess, guess". A line starting "? |" holds wrong guesses.
import { readFileSync } from "node:fs";
import { norm, match } from "./match.mjs";

const [paper, n, add, guesses] = process.argv.slice(2);
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const q = read(paper).to_check.find((x) => x.n === Number(n));
const answers = new Map(), put = (typed, a) => { const key = norm(typed); if (key && !answers.has(key)) answers.set(key, a); };
for (const { name, points, spellings = [] } of q.answers) for (const s of [name, ...spellings]) put(s, { name, points });
for (const { name, points, spellings = [] } of read(add)) {
  const a = answers.get(norm(name)) ?? { name, points };
  for (const s of [name, ...spellings]) {
    if (answers.has(norm(s)) && answers.get(norm(s)).name !== a.name) console.log(`CLASH "${s}" already means ${answers.get(norm(s)).name}, not ${a.name}`);
    put(s, a);
  }
}

let fair = 0, right = 0;
for (const line of readFileSync(guesses, "utf8").split("\n").filter((l) => l.includes("|"))) {
  const [want, list] = line.split("|").map((s) => s.trim());
  for (const guess of list.split(",").map((s) => s.trim()).filter(Boolean)) {
    const { status, name } = match(guess, q.question, answers), got = name ? `${status} ${name}` : status;
    if (want === "?") { if (status === "scored") console.log(`WRONG "${guess}" scores as ${name}`); continue; }
    fair++;
    if (status === "scored" && norm(name) === norm(want)) right++;
    else console.log(`MISS "${guess}" should be ${want}: ${got}`);
  }
}
// thoughtless guesses: these should almost never score
for (const guess of "james,john,mary,david,steve,bob,cares,balls,sands,bares,yes,no,one,two,red,green,blue,water,house,big,good,new,old,the,singapore".split(",")) {
  const { status, name } = match(guess, q.question, answers);
  if (status === "scored") console.log(`THOUGHTLESS "${guess}" scores as ${name}`);
}
console.log(`${right} of ${fair} fair guesses score as the right answer (${fair ? Math.round((100 * right) / fair) : 0}%)`);
