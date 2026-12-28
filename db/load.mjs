// Reads private/master.json (never committed: it holds future puzzles).
import { readFileSync } from "node:fs";
import { norm } from "../worker/api.mjs";

export const FIRST_PUZZLE = [2, 31, 12, 41, 11, 33, 81];

export function load(file = new URL("../private/master.json", import.meta.url)) {
  const questions = JSON.parse(readFileSync(file, "utf8"));
  const answers = new Map(); // question id -> key -> { name, points }
  for (const q of questions) {
    const keys = new Map();
    for (const { answer, aliases = [], points } of q.answers) {
      if (!points) continue; // unscored answers are not ready to be played
      for (const spelling of [answer, ...aliases]) {
        const seen = keys.get(norm(spelling));
        if (seen && seen.name !== answer) throw new Error(`question ${q.id}: "${spelling}" means two answers`);
        keys.set(norm(spelling), { name: answer, points });
      }
    }
    answers.set(q.id, keys);
  }
  return { questions, answers };
}
