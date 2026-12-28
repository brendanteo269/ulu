// Writes private/seed.sql from the master file. Usage: node db/seed.mjs [puzzle-date]
import { writeFileSync } from "node:fs";
import { load, FIRST_PUZZLE } from "./load.mjs";
import { today } from "../worker/api.mjs";

const day = process.argv[2] ?? today();
if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("date must be YYYY-MM-DD");
const lit = (v) => (typeof v === "number" ? v : `'${v.replaceAll("'", "''")}'`);
const insert = (table, row, conflict) => `insert into ${table} values (${row.map(lit).join(", ")}) on conflict ${conflict};`;

const { questions, answers } = load();
const sql = ["begin;"];
for (const q of questions) sql.push(insert("questions", [q.id, q.question], "(id) do update set text = excluded.text"));
for (const [id, keys] of answers)
  for (const [key, { name, points }] of keys)
    sql.push(insert("answers", [id, key, name, points], "(question_id, key) do update set name = excluded.name, points = excluded.points"));
FIRST_PUZZLE.forEach((id, position) => sql.push(insert("puzzles", [day, position, id], "(day, position) do update set question_id = excluded.question_id")));
sql.push("commit;");
writeFileSync(new URL("../private/seed.sql", import.meta.url), sql.join("\n") + "\n");
console.log(`private/seed.sql: ${questions.length} questions, ${[...answers.values()].reduce((n, k) => n + k.size, 0)} spellings, puzzle ${day}`);
