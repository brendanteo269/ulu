import test from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { handle, today } from "./worker/api.mjs";

const saved = [];
const db = {
  puzzle: async (day) => ({ day, questions: [{ id: 2, text: "Name a station" }] }),
  answers: async () => new Map([["gulcircle", { name: "Gul Circle", points: 100 }], ["taukwapau", { name: "Tau Kwa Pau", points: 85 }]]),
  record: async (r) => saved.push(r),
};
const post = (body, headers = {}) =>
  handle(new Request("https://ulu.test/api/answer", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) }), db);

test("puzzle gives question text only", async () => {
  const res = await handle(new Request("https://ulu.test/api/puzzle"), db);
  assert.deepStrictEqual(await res.json(), { day: today(), questions: ["Name a station"] });
});

test("scores a guess and saves it", async () => {
  assert.deepStrictEqual(await (await post({ day: today(), n: 0, answer: " GUL-circle " })).json(), { status: "scored", name: "Gul Circle", points: 100 });
  assert.deepStrictEqual(await (await post({ day: today(), n: 0, answer: "nowhere" })).json(), { status: "unknown" });
  assert.strictEqual(saved.length, 2);
});

test("near misses are offered back, not scored", async () => {
  for (const [typed, name] of [["Tao Gua Bao", "Tau Kwa Pau"], ["TAUKUAPAU", "Tau Kwa Pau"], ["gul cirlce", "Gul Circle"], ["gul circle mrt", "Gul Circle"]])
    assert.deepStrictEqual(await (await post({ day: today(), n: 0, answer: typed })).json(), { status: "suggest", name }, typed);
  for (const typed of ["gu", "circle", "laksa"])
    assert.deepStrictEqual(await (await post({ day: today(), n: 0, answer: typed })).json(), { status: "unknown" }, typed);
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

test("page keeps its security policy, holds no answers and injects no HTML", () => {
  const html = readFileSync("public/index.html", "utf8");
  const js = readFileSync("public/app.js", "utf8");
  assert.match(html, /Content-Security-Policy" content="default-src 'none'/);
  assert.doesNotMatch(html, /unsafe-|<script>|<style>|\son\w+=/i);
  for (const [, id] of js.matchAll(/\$\("(\w+)"\)/g)) assert.ok(html.includes(`id="${id}"`), `missing #${id}`);
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|eval\(|Gul Circle/);
});
