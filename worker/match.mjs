// Fuzzy matching. A near match is only ever offered back to the player, never scored on its own.
export const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

// Folds the usual ways of romanising the same sound: "tao gua bao" and "tau kwa pau" both become "taukuapau".
const fold = (key) => key
  .replace(/^pulau|(mrt|station|island)+$/g, "")
  .replace(/w/g, "u").replace(/b/g, "p").replace(/d/g, "t").replace(/g/g, "k")
  .replace(/ao/g, "au").replace(/(.)\1+/g, "$1");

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

// The closest answer's name, or null. Short words must be nearly right; longer ones get more slack.
export function closest(key, answers) {
  const typed = fold(key);
  if (typed.length < 3) return null;
  const slack = typed.length < 4 ? 0 : typed.length < 7 ? 1 : typed.length < 11 ? 2 : 3;
  let best = null, bestScore = Infinity;
  for (const [candidate, { name }] of answers) {
    const other = fold(candidate);
    const edits = distance(typed, other);
    if (edits > slack) continue;
    const score = edits * 100 + distance(key, candidate); // tie-break on what was actually typed
    if (score < bestScore) [best, bestScore] = [name, score];
  }
  return best;
}
