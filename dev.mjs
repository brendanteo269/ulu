// Local server with no install and no accounts: the real API over an in-memory copy of the master file.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { handle, today } from "./worker/api.mjs";
import { load } from "./db/load.mjs";
import { choose } from "./worker/daily.mjs";

const { questions, answers } = load();
const picked = choose(questions.filter((q) => answers.get(q.id).size), 5).map((id) => questions.find((q) => q.id === id)); // new paper every restart
const PORT = process.env.PORT || 8417;
const totals = new Map([40, 55, 90, 90, 120, 145, 160, 185, 210, 240, 275, 330].map((total, n) => [total, 1 + (n % 3)])); // made-up classmates
const db = {
  puzzle: async () => ({ day: today(), questions: picked.map((q) => ({ id: q.id, text: q.question, answers: answers.get(q.id) })) }),
  record: async (result) => console.log("result", result),
  dispute: async (claim) => console.log("dispute", claim),
  count: async (day, event) => console.log("count", day, event),
  addTotal: async (day, total) => totals.set(total, (totals.get(total) ?? 0) + 1),
  totals: async () => [...totals].sort(([a], [b]) => a - b),
  time: async (day, seconds) => console.log("time", day, seconds),
};
// made-up numbers for http://127.0.0.1:8417/stats, which needs no Telegram here
const daysAgo = (n) => today(Date.now() - n * 864e5);
const sample = (day) => ({ day, today: today(),
  overall: { since: daysAgo(11), visits: 1176, starts: 930, finishes: 712, took: { plays: 700, quick: 75, middle: 110, slow: 165 } },
  days: Array.from({ length: 14 }, (_, n) => ({ day: daysAgo(13 - n), plays: 8 + n * 7 + (n % 3) * 9, ...(n > 1 ? { visits: 20 + n * 12, starts: 15 + n * 10, finishes: 10 + n * 8 } : { visits: null, starts: null, finishes: null }) })),
  questions: picked.map((q, n) => ({ n: n + 1, text: q.question, guesses: 30 + n * 5, wrong: 4 + n * 6, average: n ? 20 + n * 9 : null })),
  wrong: ["chickenrice", "x".repeat(60), "<b>bold</b>"].map((key, n) => ({ n: n + 1, key, times: 9 - n * 3 })),
  hours: Array.from({ length: 17 }, (_, n) => ({ hour: n + 7, guesses: 3 + ((n * 7) % 40) })) });
const FILES = { "/stats": ["stats.html", "text/html"], "/stats.js": ["stats.js", "text/javascript"], "/stats.css": ["stats.css", "text/css"],
  "/": ["index.html", "text/html"], "/about": ["about.html", "text/html"], "/icon.png": ["icon.png", "image/png"], "/app.js": ["app.js", "text/javascript"], "/style.css": ["style.css", "text/css"],
  "/fonts/archivo.woff2": ["fonts/archivo.woff2", "font/woff2"], "/fonts/edu-sa-beginner.woff2": ["fonts/edu-sa-beginner.woff2", "font/woff2"], "/fonts/oooh-baby.woff2": ["fonts/oooh-baby.woff2", "font/woff2"] };

createServer(async (req, res) => {
  const url = `http://${req.headers.host}${req.url}`;
  const { pathname: path, searchParams } = new URL(url);
  if (FILES[path]) {
    const [file, type] = FILES[path];
    res.writeHead(200, { "Content-Type": type.startsWith("text/") ? `${type}; charset=utf-8` : type });
    return res.end(await readFile(new URL(`public/${file}`, import.meta.url)));
  }
  if (path === "/api/stats") return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(sample(searchParams.get("day") ?? today())));
  let body = "";
  for await (const chunk of req) if ((body += chunk).length > 1000) return res.writeHead(413).end();
  const out = await handle(new Request(url, { method: req.method, headers: req.headers, body: body || undefined }), db);
  res.writeHead(out.status, Object.fromEntries(out.headers));
  res.end(await out.text());
}).listen(PORT, "127.0.0.1", () => console.log(`http://127.0.0.1:${PORT}`));
