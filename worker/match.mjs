// Fuzzy matching. A clear misspelling of one answer scores. A less certain one is offered back to the player.
// NFKD splits accents off their letters, so "café" is "cafe".
export const norm = (s) => s.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 60);

// Folds the usual ways of romanising the same sound: "tao gua bao" and "tau kwa pau" both become "taukuapau".
const plain = (key) => key
  .replace(/^pulau|(mrt|station|island)+$/g, "")
  .replace(/w/g, "u").replace(/b/g, "p").replace(/d/g, "t").replace(/g/g, "k").replace(/z/g, "s")
  .replace(/ku(ih|eh|ey|ay)/g, "kueh").replace(/ao/g, "au").replace(/(.)\1+/g, "$1");
// Remembered, because every guess folds every answer again and long lists made that slow.
const folded = new Map();
const fold = (key) => {
  let out = folded.get(key);
  if (out === undefined) {
    if (folded.size > 20000) folded.clear();
    folded.set(key, (out = plain(key)));
  }
  return out;
};

// Edits between two strings: insert, delete, replace, or swap two neighbours.
export function distance(a, b) {
  let prev2, prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], prev2[j - 2] + 1);
    }
    [prev2, prev] = [prev, row];
  }
  return prev[b.length];
}

// What is left of two names once the words both contain are taken out: only that part can show they are the same thing.
const without = (x, y, shared) => {
  for (const word of shared.map(fold)) if (word.length > 2 && x.includes(word) && y.includes(word)) [x, y] = [x.replace(word, ""), y.replace(word, "")];
  return [x, y];
};

const compass = (key) => String(key.match(/north|south|east|west/g));
// The closest answer's name, or null. Short words must be nearly right; longer ones get more slack.
// `said` is the typed words: Pulut Hitam and Pulut Tai Tai share one, so only "hitam" and "taitai" are compared.
export function closest(key, answers, said = []) {
  const typed = fold(key);
  if (typed.length < 3) return null;
  const slack = key.length < 5 ? 0 : typed.length < 7 ? 1 : typed.length < 11 ? 2 : 3;
  let best = null, bestScore = Infinity;
  for (const [candidate, { name }] of answers) {
    const other = fold(candidate);
    if (Math.abs(typed.length - other.length) > slack) continue; // cannot be close: skips the slow part
    const edits = distance(typed, other);
    if (edits > slack) continue;
    const [x, y] = without(typed, other, said), left = Math.min(x.length, y.length), typos = distance(key, candidate);
    if (edits > (left > 5 ? slack : 1) || typos > 3 || compass(key) !== compass(candidate)) continue;
    // another name gets less slack than the name shown, or the offer looks random: "Sabrina" was close to "Spring", once ESG
    if (candidate !== norm(name) && edits && (edits > 1 || left < 6 || key[0] !== candidate[0])) continue;
    if (typed[0] !== other[0] && (edits > 1 || left < 5)) continue; // people rarely get the first letter wrong
    const score = edits * 100 + typos; // tie-break on what was actually typed
    if (score < bestScore) [best, bestScore] = [name, score];
  }
  return best;
}

const words = (s) => s.normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f'’.]/g, "").split(/[^a-z0-9]+/).filter(Boolean);
const single = (word) => word.replace(/s$/, "");

// Words that tell two real answers apart, so a difference in them is never a typo.
const telling = (key) => String(key.match(/north|south|east|west|upper|lower|pulau|island|\d/g));
// Surely the same thing misspelt: a plural, another romanisation, two slips in 8 letters or three in 13.
// Words both names share do not count towards those letters: Wings of Life is not Wings of Time.
// Failing that, one slip in 7 letters or two in 13, shared words included.
// The first letter must agree: Soon Kueh is not Mee Hoon Kueh.
// Words from the question (`common`) never count: Kueh Tahu is not Kueh Tart.
// 3 for the same sound, 2 for the stricter second rule, 1 for the first, 0 for none.
function sure(a, b, shared = [], common = []) {
  const x = fold(a).replace(/s$/, ""), y = fold(b).replace(/s$/, ""), size = Math.min(x.length, y.length);
  if (size < 5 || x[0] !== y[0] || Math.abs(x.length - y.length) > 3 || telling(a) !== telling(b)) return 0;
  const edits = distance(x, y);
  if (!edits) return 3;
  if (a[0] !== b[0]) return 0; // b and p sound alike, but Boiling is not Prowling
  const cut = size - Math.min(...without(x, y, common).map((s) => s.length)); // letters the question gave away
  if (edits <= (size - cut > 12 ? 2 : size - cut > 5 && Math.min(a.length, b.length) - cut > 6 ? 1 : 0)) return 2;
  if (edits > 3) return 0;
  const rest = Math.min(...without(x, y, [...shared, ...common]).map((s) => s.length));
  return edits <= (rest > 12 ? 3 : rest > 7 ? 2 : 0) ? 1 : 0;
}

// How much of a name (0 to 1) the typed words cover, in any order: "Ben Kheng" is all of Benjamin Kheng.
// 0 if a typed word is not in the name. Shortened words count only beside a whole one.
function cover(typed, name) {
  const left = [...name];
  let letters = 0, whole = false;
  for (const word of typed) {
    let at = left.findIndex((w) => single(w) === single(word) || sure(w, word));
    if (at >= 0) whole ||= word.length > 3;
    else at = left.findIndex((w) => word.length > 2 && w.startsWith(word));
    if (at < 0) return 0;
    letters += left.splice(at, 1)[0].length;
  }
  return whole ? letters / name.join("").length : 0;
}

const MOST = 0.7; // share of an answer's letters that counts as most of it
const COMPASS = /^(north|south|east|west)$/; // never ignored: Tampines East is not Tampines
const SHORT = { sg: "singapore", spore: "singapore", bt: "bukit", bkt: "bukit", pt: "point", rd: "road" };
const PEOPLE = /singer|figure|pioneer|singaporean who/i; // questions answered with a person's name

// What a guess means: scored (with name and points), suggest (with name), vague (say more) or unknown.
// Words from the question add nothing, so "Luge Sentosa" is "Luge". Part of a name scores only if it is most of one
// answer and of no other: "aquarium" is S.E.A. Aquarium. So does a sure misspelling of that much: "asian civilisation".
// A clear part or a looser typo is offered back. A loose word such as "island" or "black", or a lone first name such as
// "James", only gets "be more specific", or players could fish for 100-point answers with common words.
export function match(typed, question, answers) {
  const key = norm(typed), scored = ({ name, points }) => ({ status: "scored", name, points });
  if (!key) return { status: "unknown" };
  if (answers.has(key)) return scored(answers.get(key));
  const long = answers.get(norm(typed.toLowerCase().replace(/\b(sg|spore|bt|bkt|pt|rd)\b/g, (w) => SHORT[w]))); // "keep sg clean"
  if (long) return scored(long);

  const filler = new Set(["singapore", "mrt", "lrt", "grc", "jc", "nlb", "fm", "of", ...words(question).filter((w) => w.length > 3 && !COMPASS.test(w))].map(single));
  const trim = (list) => list.slice(list[0] === "the" ? 1 : 0).filter((w) => !filler.has(single(w)));
  const all = words(typed), said = trim(all), short = said.join("");
  if (!short) return { status: "vague" };
  if (answers.has(short)) return scored(answers.get(short));
  // typed without spaces: "bedokreservoir" is Bedok
  const tail = said.length === 1 && [...filler].find((w) => w.length > 4 && short.endsWith(w) && answers.has(short.slice(0, -w.length)));
  if (tail) return scored(answers.get(short.slice(0, -tail.length)));

  const exact = new Map(), near = new Map(); // answer's name -> its best matching part
  const surely = [null, new Map(), new Map(), new Map()], covered = new Map(); // by how sure: answer's name -> the answer; -> with the share of it typed
  const initials = said.length > 1 ? said.filter((w) => w.length === 1) : []; // Kopi C Gao is not Kopi Gao
  const guess = fold(short), slack = guess.length < 11 ? 1 : 2;
  const common = [...filler].filter((w) => w.length > 2);
  const lone = said.length === 1, person = lone && PEOPLE.test(question);
  const kinds = all.filter((w) => w.length > 3 && w !== "singapore" && filler.has(single(w))); // "museum" in "toy museum"
  for (const [candidate, { name, points }] of answers) {
    // other spellings are stored without spaces, so they only match whole, with or without "Singapore"
    const parts = candidate === norm(name) ? trim(words(name)) : [candidate.replace(/^singapore|singapore$/g, "")];
    const total = parts.join("").length, own = words(name), shared = candidate === norm(name) ? own : [...own, ...said]; // another spelling has no spaces to split at
    const sayable = initials.every((w) => own.includes(w));
    const note = (how) => how && surely[how].set(name, { name, points });
    if (sayable) note(Math.max(sure(key, candidate, shared, common), sure(short, candidate, shared, common)));
    if (said.length > 1 && candidate === norm(name)) {
      const share = cover(said, parts);
      if (share) covered.set(name, { name, points, share });
    }
    for (let from = 0; from < parts.length; from++) for (let to = from + 1; to <= parts.length; to++) {
      const part = parts.slice(from, to).join(""), share = part.length / total;
      const most = share > (person ? 0.99 : MOST);
      const anchored = kinds.some((w) => own.some((o) => single(o) === single(w))); // says what kind of thing it is too
      const clear = most || (!person && !COMPASS.test(part) && part.length > 2 && (to - from > 1 || anchored || (from === 0 && part.length > 3 && share >= 0.5)));
      const hit = { name, points, share, most, clear };
      if (most && sayable) note(sure(short, part, shared, common));
      if (single(part) === single(short)) {
        if (!(exact.get(name)?.share >= share)) exact.set(name, hit);
      } else if (short.length > 5 && Math.abs(part.length - short.length) <= 3 && compass(part) === compass(short)) {
        const edits = distance(guess, fold(part));
        if (edits <= slack && !(near.get(name)?.edits <= edits)) near.set(name, { ...hit, edits });
      }
    }
  }

  const found = [...exact.values()];
  if (found.length && short.length > 2) {
    const whole = found.filter((a) => a.share === 1);
    // "lapis" is Kueh Lapis although Lapis Sagu has it too, but never the rarer of two readings
    if (whole.length === 1 && found.every((a) => a.points >= whole[0].points)) return scored(whole[0]);
    if (found.length > 1 || !found[0].clear) return { status: "vague" };
    return found[0].most ? scored(found[0]) : { status: "suggest", name: found[0].name };
  }
  const likely = surely.findLast((found) => found?.size) ?? surely[1]; // a closer spelling beats a looser one
  if (likely.size === 1) return scored([...likely.values()][0]);
  if (!likely.size && covered.size) {
    const hits = [...covered.values()], full = hits.filter((a) => a.share === 1);
    // as above: "siloso fort" is Fort Siloso, not the rarer Fort Siloso Skywalk
    const hit = full.length === 1 && hits.every((a) => a.points >= full[0].points) ? full[0] : hits[0];
    if (hits.length > 1 && hit !== full[0]) return { status: "vague" };
    return hit.share > MOST ? scored(hit) : { status: "suggest", name: hit.name };
  }
  const typo = closest(key, answers, said) ?? closest(short, answers, said);
  if (typo) return { status: "suggest", name: typo };
  const least = Math.min(...[...near.values()].map((a) => a.edits)), close = [...near.values()].filter((a) => a.edits === least);
  if (!close.length) return { status: "unknown" };
  return close.length === 1 && close[0].clear ? { status: "suggest", name: close[0].name } : { status: "vague" };
}
