# Ulu

A daily-style Singapore guessing game, built in public. 7 questions, 20 seconds each.
Any correct answer scores. The more ulu (obscure) it is, the more points.
A near miss gets "Did you mean ...?", and a wrong guess can be retried until the clock runs out.

## How it fits together

- `public/` — the page. It holds no answers.
- `worker/` — a Cloudflare Worker that serves the puzzle and scores each guess.
- `db/` — Neon Postgres schema and seed generator.
- `private/master.json` — every question and answer. **Not in git**, because it holds future puzzles.

## Run it locally

Needs Node 22+ and `private/master.json`. No install, no accounts, nothing saved:

```bash
node dev.mjs
```

```bash
node --test
```

## Deploy (not done yet)

1. Create a Neon project in **AWS Singapore**. Run `db/schema.sql` in its SQL editor.
2. `node db/seed.mjs`, then run `private/seed.sql` there too.
3. `npm install` (commit the lockfile).
4. `npx wrangler login`
5. `npx wrangler secret put DATABASE_URL` and paste the Neon connection string.
6. `npm run deploy`

## How points are decided

Modelled on what [Krillion's FAQ](https://krillion.io/faq) describes:

- **MRT, islands, HDB towns:** familiarity, measured as 12 months of English Wikipedia page views
  (`node tools/rarity.js`, numbers in `tools/familiarity.json`).
- **Food, Singlish, drinks, songs:** judged by hand with LLM help, because page views mislead there.
- **Every question:** one 100-point answer picked for fun, and one 15-point "too clever" pick.

## What is stored

Anonymous results only: date, question, the guess (lower-cased, punctuation removed) and points.
No account, address or cookie.

## Known limits

- Point values are estimates, not from real player data.
- A script can probe answers; the rate limit only slows it.
- The first puzzle's answers were public in this repo's history.
- A correct answer missing from the list scores 0.

## Answer sources (checked 28 Dec 2026)

- MRT: [East–West line](https://en.wikipedia.org/wiki/East%E2%80%93West_MRT_line)
- HDB towns and estates: [New towns of Singapore](https://en.wikipedia.org/wiki/New_towns_of_Singapore)
- National Day songs: [National Day Parade](https://en.wikipedia.org/wiki/National_Day_Parade)
- Islands: [List of islands of Singapore](https://en.wikipedia.org/wiki/List_of_islands_of_Singapore)
- Singlish: [Singlish vocabulary](https://en.wikipedia.org/wiki/Singlish_vocabulary)
- Drinks: [Kopi](https://en.wikipedia.org/wiki/Kopi_(drink)), [kopitiam codewords](https://sethlui.com/secret-kopitiam-codewords-singapore/)
- Food: [Singaporean cuisine](https://en.wikipedia.org/wiki/Singaporean_cuisine)

Mostly Wikipedia, and some long pages were only partly readable. Missing an answer? Open an issue.
