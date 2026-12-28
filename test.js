const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const { QUESTIONS, norm, buildLookup } = require("./app.js");

test("7 questions, no duplicate answers, only known point tiers", () => {
  assert.strictEqual(buildLookup(QUESTIONS).length, 7);
  for (const [, tiers] of QUESTIONS)
    for (const points of Object.keys(tiers)) assert.ok(["10", "15", "30", "60", "85", "100"].includes(points));
});

test("each question has exactly one 100-point answer", () => {
  for (const [question, tiers] of QUESTIONS) assert.strictEqual(tiers[100].split(",").length, 1, question);
});

test("lookup ignores case, spaces and punctuation", () => {
  const [mrt] = buildLookup(QUESTIONS);
  assert.deepStrictEqual(mrt.get(norm("  GUL-circle ")), ["Gul Circle", 100]);
  assert.strictEqual(mrt.get(norm("nowhere")), undefined);
});

test("page keeps its security policy and has no inline code or HTML injection", () => {
  const html = fs.readFileSync("index.html", "utf8");
  assert.match(html, /Content-Security-Policy" content="default-src 'none'/);
  assert.doesNotMatch(html, /unsafe-|<script>|<style>|\son\w+=/i);
  assert.doesNotMatch(fs.readFileSync("app.js", "utf8"), /innerHTML|insertAdjacentHTML|eval\(/);
});
