// Writes private/seed.sql from the master file. Usage: node db/seed.mjs
// The database is the source of truth once seeded: wording and answers already there are left alone,
// so running this again adds newly scored questions without undoing edits made on Telegram.
import { writeFileSync } from "node:fs";
import { load } from "./load.mjs";

const lit = (v) => (typeof v === "number" ? v : `'${v.replaceAll("'", "''")}'`);
const row = (values) => `(${values.map(lit).join(", ")})`;

const { questions, answers } = load();
const sql = ["begin;"];
for (const q of questions)
  sql.push(`insert into questions (id, text, category) values ${row([q.id, q.question, q.category])} on conflict (id) do update set category = excluded.category;`);
for (const [id, keys] of answers)
  if (keys.size) sql.push(`insert into answers (question_id, key, name, points) select * from (values\n${[...keys].map(([key, { name, points }]) => row([id, key, name, points])).join(",\n")}\n) v where not exists (select 1 from answers where question_id = ${id});`);
sql.push("commit;");
writeFileSync(new URL("../private/seed.sql", import.meta.url), sql.join("\n") + "\n");
console.log(`private/seed.sql: ${questions.length} questions, ${[...answers.values()].reduce((n, k) => n + k.size, 0)} spellings`);
