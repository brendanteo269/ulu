// Scores answers the way Krillion describes (krillion.io/faq):
//  - mechanical prompts: by familiarity, here 12 months of English Wikipedia page views
//  - other prompts: by judgment (edit app.js by hand)
//  - one "gem" (100) per prompt, picked for fun, and a "too clever" (15) go-to obscure pick
// Run: node tools/rarity.js   (rewrites the points of the mechanical prompts in private/master.json)
const fs = require("node:fs");
const MASTER = "private/master.json";

const PERIOD = "2025120100/2026113000";
const HEADERS = { "User-Agent": "ulu-rarity-script (https://github.com/brendanteo269/ulu)" };
const MECHANICAL = {
  2: { titles: (n) => [`${n} MRT station`, `${n} station`], gem: "Gul Circle", clever: "Tuas Link" },
  12: { titles: (n) => [n, `${n}, Singapore`], gem: "Pulau Hantu", clever: "Lazarus Island" },
  11: { titles: (n) => [`${n}, Singapore`, `${n} New Town`, n], gem: "Tengah", clever: "Bukit Timah" },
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
  const master = JSON.parse(fs.readFileSync(MASTER, "utf8"));
  const report = {};
  for (const [id, { titles, gem, clever }] of Object.entries(MECHANICAL)) {
    const question = master.find((q) => q.id === Number(id));
    const answers = [];
    for (const a of question.answers) answers.push({ a, name: a.answer, ...(await views(a.answer, titles(a.answer))) });
    answers.sort((x, y) => y.views - x.views || x.name.localeCompare(y.name));
    const rest = answers.filter((x) => x.name !== gem && x.name !== clever);
    if (rest.length !== answers.length - 2) throw new Error(`gem or clever missing: ${question.question}`);
    rest.forEach((x, i) => (x.a.points = x.views ? SHARES.find(([, share]) => (i + 1) / rest.length <= share)[0] : 85));
    answers.find((x) => x.name === gem).a.points = 100;
    answers.find((x) => x.name === clever).a.points = 15;
    report[question.question] = answers.map(({ a, name, article, views }) => ({ name, points: a.points, views, article }));
  }
  fs.writeFileSync(MASTER, JSON.stringify(master, null, 1) + "\n");
  fs.writeFileSync("tools/familiarity.json", JSON.stringify({ period: PERIOD, report }, null, 1) + "\n");
  for (const [q, rows] of Object.entries(report)) console.log(q, rows.map((r) => `${r.name}=${r.points}/${r.views}`).join("; "));
}
main();
