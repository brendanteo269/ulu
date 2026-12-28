// Local server with no install and no accounts: the real API over an in-memory copy of the master file.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { handle, today } from "./worker/api.mjs";
import { load, FIRST_PUZZLE } from "./db/load.mjs";

const { questions, answers } = load();
const text = new Map(questions.map((q) => [q.id, q.question]));
const db = {
  puzzle: async () => ({ day: today(), questions: FIRST_PUZZLE.map((id) => ({ id, text: text.get(id) })) }),
  answers: async (id) => answers.get(id),
  record: async (result) => console.log("result", result),
};
const FILES = { "/": ["index.html", "text/html"], "/app.js": ["app.js", "text/javascript"], "/style.css": ["style.css", "text/css"],
  "/fonts/archivo.woff2": ["fonts/archivo.woff2", "font/woff2"], "/fonts/reenie-beanie.woff2": ["fonts/reenie-beanie.woff2", "font/woff2"] };

createServer(async (req, res) => {
  const url = `http://${req.headers.host}${req.url}`;
  const path = new URL(url).pathname;
  if (FILES[path]) {
    const [file, type] = FILES[path];
    res.writeHead(200, { "Content-Type": type.startsWith("text/") ? `${type}; charset=utf-8` : type });
    return res.end(await readFile(new URL(`public/${file}`, import.meta.url)));
  }
  let body = "";
  for await (const chunk of req) if ((body += chunk).length > 1000) return res.writeHead(413).end();
  const out = await handle(new Request(url, { method: req.method, headers: req.headers, body: body || undefined }), db);
  res.writeHead(out.status, Object.fromEntries(out.headers));
  res.end(await out.text());
}).listen(8417, "127.0.0.1", () => console.log("http://127.0.0.1:8417"));
