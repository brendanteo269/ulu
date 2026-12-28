// Scores answers the way Krillion describes (krillion.io/faq):
//  - mechanical prompts: by familiarity, here 12 months of English Wikipedia page views
//  - other prompts: by judgment (edit app.js by hand)
//  - one "gem" (100) per prompt, picked for fun, and a "too clever" (15) go-to obscure pick
// Run: node tools/rarity.js   (rewrites the mechanical prompts in app.js)
const fs = require("node:fs");
const { QUESTIONS } = require("../app.js");

const PERIOD = "2025120100/2026113000";
const HEADERS = { "User-Agent": "ulu-rarity-script (https://github.com/brendanteo269/ulu)" };
const MECHANICAL = {
  "Name a station on the East-West Line": { titles: (n) => [`${n} MRT station`, `${n} station`], gem: "Gul Circle", clever: "Tuas Link" },
  "Name an island that is part of Singapore (not the main one)": { titles: (n) => [n, `${n}, Singapore`], gem: "Pulau Hantu", clever: "Lazarus Island" },
  "Name an HDB town": { titles: (n) => [`${n}, Singapore`, `${n} New Town`, n], gem: "Tengah", clever: "Bukit Timah" },
};
// share of answers, most familiar first: 10 points, then 30, then 60, the rest 85
const SHARES = [[10, 0.15], [30, 0.35], [60, 0.65], [85, 1]];

async function getJson(url) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: HEADERS });
    if (res.status === 404) return null;
    if (res.ok) return res.json();
    if (res.status !== 429 || attempt === 5) throw new Error(`${res.status} ${url}`);
    await new Promise((done) => setTimeout(done, attempt * 3000));
  }
}

// Views of the first candidate article that exists and is about Singapore. No article = 0, i.e. obscure.
async function views(name, candidates) {
  // a redirect to a list or a wider area is not an article about this answer
  const words = name.split(/[ /]/).filter((w) => w.length > 2 && w !== "Pulau" && w !== "Island");
  for (const title of candidates) {
    const q = new URLSearchParams({ action: "query", format: "json", formatversion: "2", redirects: "1", prop: "extracts", exintro: "1", explaintext: "1", titles: title });
    const page = (await getJson(`https://en.wikipedia.org/w/api.php?${q}`)).query.pages[0];
    if (page.missing || !/Singapore/.test(page.extract) || /may refer to/.test(page.extract)) continue;
    if (page.title.startsWith("List of") || !words.some((w) => page.title.includes(w))) continue;
    const name = encodeURIComponent(page.title.replaceAll(" ", "_"));
    const data = await getJson(`https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/${name}/monthly/${PERIOD}`);
    return { article: page.title, views: (data?.items ?? []).reduce((sum, m) => sum + m.views, 0) };
  }
  return { article: null, views: 0 };
}

async function main() {
  let source = fs.readFileSync("app.js", "utf8");
  const report = {};
  for (const [question, { titles, gem, clever }] of Object.entries(MECHANICAL)) {
    const tiers = QUESTIONS.find(([q]) => q === question)[1];
    const answers = [];
    for (const entry of Object.values(tiers).join(",").split(",")) {
      const name = entry.split("|")[0];
      answers.push({ entry, name, ...(await views(name, titles(name))) });
    }
    answers.sort((a, b) => b.views - a.views || a.name.localeCompare(b.name));
    const rest = answers.filter((a) => a.name !== gem && a.name !== clever);
    if (rest.length !== answers.length - 2) throw new Error(`gem or clever missing: ${question}`);
    rest.forEach((a, i) => (a.points = a.views ? SHARES.find(([, share]) => (i + 1) / rest.length <= share)[0] : 85));
    Object.assign(answers.find((a) => a.name === gem), { points: 100 });
    Object.assign(answers.find((a) => a.name === clever), { points: 15 });

    const lines = [10, 15, 30, 60, 85, 100].map((p) => `    ${p}: ${JSON.stringify(answers.filter((a) => a.points === p).map((a) => a.entry).join(","))}`);
    const start = source.indexOf(`["${question}", {`);
    const end = source.indexOf("}]", start);
    source = `${source.slice(0, start)}["${question}", {\n${lines.join(",\n")} ${source.slice(end)}`;
    report[question] = answers.map(({ name, article, views, points }) => ({ name, points, views, article }));
  }
  fs.writeFileSync("app.js", source);
  fs.writeFileSync("tools/familiarity.json", JSON.stringify({ period: PERIOD, report }, null, 1) + "\n");
  for (const [q, rows] of Object.entries(report))
    console.log(q, `| ${rows.filter((r) => !r.article).length}/${rows.length} with no article |`, rows.map((r) => `${r.name}=${r.points}/${r.views}`).join("; "));
}
main();
