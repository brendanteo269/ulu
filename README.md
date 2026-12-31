# Ulu

A daily Singapore guessing game, built in public. 5 questions, 20 seconds each, one try a day.
Any correct answer scores. The more ulu (obscure) it is, the more points.
A clear misspelling scores (up to 2 slips in a longer name, 3 in a very long one). A looser near miss gets "Did you mean ...?", which can still be confirmed after the clock stops, and a wrong guess can be retried until the clock runs out.
Part of an answer counts when it is most of one answer and of no other ("aquarium" is S.E.A. Aquarium). A looser word gets "Be more specific" (`worker/match.mjs`).
"Toy museum" is offered Mint Museum of Toys, because it says what kind of thing it is too.

Play: https://ulugame.pages.dev

## How it fits together

- `public/` — the page. It holds no answers.
- `public/about.html`, `robots.txt`, `sitemap.xml`, `llms.txt`, `share.png` — for search engines, AI assistants and link previews. The 32-letter `.txt` file
  proves the site is ours to IndexNow (Bing and others). It is meant to be public.
- `worker/` — a Cloudflare Worker that serves the puzzle and scores each guess.
- `pages/` — the ulugame.pages.dev address. It serves a copy of `public/` and forwards only `/api/` to the Worker,
  so page views do not use up the Worker's daily requests. `npm run deploy` updates both.
- `db/` — Neon Postgres schema and seed generator.
- `private/master.json` — every question and answer. **Not in git**, because it holds future puzzles.

## The daily paper

1. **8pm** (Singapore): the Worker picks 5 questions from 5 different categories, least recently played first, and sends the owner every question, answer and point value on Telegram. Before that, at 5pm, a scheduled Claude task compares the answers with official directories, adds missing ones, rehearses what people might type against the real matcher until at least 95% of fair guesses score, and flags doubtful ones through a private link (`worker/check.mjs`). It cannot remove, rescore or approve anything, and the message shows what it did. It runs again at 9pm for any question swapped in after the message.
2. The owner replies to change points, answers, spellings or wording, swaps a question, then presses **Approve**.
3. **11pm**: the same message again, only if it is still not approved.
4. **12am**: the approved paper goes live and is locked. Without approval, the previous paper stays up until it is approved.

**Disputes:** on the report, a player can press the flag beside a rejected guess. The 8pm message lists the 10 most
claimed, each with a number. Reply `d7 30` (accept as a new answer), `d7 = Laksa` (another spelling) or `d7 no`. It counts from
the next time that question is played; marks already given do not change.

Edits are saved in the database, which is the source of truth after seeding. `private/master.json` does not get them.

## Fair matching

Krillion compares a guess with first names and hidden nicknames, so typing "James" turns into a rare answer (the "James method").
Here a guess is compared with the whole answer. A lone first name or common word only gets "Be more specific", words from the question
never count towards a match, a guess under 5 letters must be spelt right, and a typo of a hidden other name must be very close.
Checked on 2026-12-30 with 1,308 first names on every question: 0.05% scored and 0.23% got a "Did you mean".

Most rejected correct guesses were missing names, not typos, so the nightly check is also given what players typed that scored 0.
It is asked about a question again whenever there are new ones.

## Stats

Send the bot `stats` and press the button. Overall: visits, drop-off, finishes and typical time to finish. By day: visits, starts, finishes, plays per day, wrong guesses and busy hours
(`public/stats.html`, `worker/stats.mjs`). Telegram signs who opened it, so only the owner's account gets the numbers.
It needs the Telegram app; Telegram in a browser tab will not show it. Locally, `/stats` shows made-up numbers.

- Visits, starts and finishes are counted once a day per phone. Someone determined could inflate them.
- Time runs from Begin to the report book, to the nearest 5 seconds. Over 30 minutes is left out.
- "Plays" is a minimum: the most right answers to any one question. It misses anyone who scored nothing on it.

## Run it locally

Needs Node 22+ and `private/master.json`. No install, no accounts, nothing saved:

```bash
node dev.mjs
```

```bash
node --test
```

## Deploy

1. Create a Neon project in **AWS Singapore**. Run `db/schema.sql` in its SQL editor.
2. `node db/seed.mjs`, then run `private/seed.sql` there too.
3. `npm install` (commit the lockfile).
4. `npx wrangler login`
5. `npx wrangler secret put DATABASE_URL` and paste the Neon connection string.
6. `npm run deploy`
7. Create a bot with [@BotFather](https://t.me/BotFather), then run `node tools/set-telegram.mjs`
8. For the nightly Claude check, run `node tools/set-check-key.mjs`, save the password as a network secret on a Claude cloud environment, and schedule `tools/check-prompt.md` there

## How points are decided

Points measure how unlikely a typical Singaporean is to say the answer. Picture 100 Singaporeans, each naming as many
answers as they can in 20 seconds. How many of them say this one?

| Out of 100 | Points |
|---|---|
| 30 or more | 10 |
| 10 to 29 | 30 |
| 3 to 9 | 60 |
| Under 3 | 85 |

- **Every question:** one 100-point answer picked for fun, and one 15-point "too clever" pick, both chosen by hand. The idea comes from
  [Krillion](https://krillion.io/faq).
- These are judgments by Claude, corrected by the owner, not measurements. Page views were used before and dropped:
  they put Eunos above Bedok.
- Once enough people have played, the `results` table shows what they really say. Each player gives one answer there,
  so its shares run lower than the table above and need converting first.

## Position in class

Real: the position, percentile and box and whisker graph compare a player with everyone who has finished the same paper so far
(`totals` table, `/api/class`). They change as more people finish.

Until 10 others have finished, or if the totals cannot be loaded, the page shows an estimate and says so: an imagined class of 40, where
an answer's chance of being written is taken as 1 / its points, plus a flat 20% chance of scoring nothing (`odds()` in `worker/api.mjs`).

## Shared picture

Share sends the report book as a picture (`drawReport()` in `public/app.js`), drawn on the player's own phone. It shows marks,
never questions or answers. Computers copy it instead. A browser that cannot do pictures shares the text line.

## When something breaks

- **Database down:** the newest live paper is also kept in Workers KV (`PAPER`), so the game carries on with it. Guesses are not saved meanwhile.
- **8pm message fails:** tried 3 times, 30 seconds apart. The 11pm run is the last chance.
- **Player's connection drops:** each request is retried once, then the page offers a retry.
- **Flood of guesses:** saving stops at about 200 MB, so the database cannot fill up.

## What is stored

Anonymous results only: date, question, the guess (lower-cased, punctuation removed) and points.
Daily totals of how many phones opened, started and finished the game, how long plays took, and how many players ended with each total, with nothing about who.
Disputed guesses are kept as typed, with a count and no link to who sent them.
No account, address or cookie. Today's attempt is also kept on the player's own phone (`localStorage`), which is how one try a day works,
and so is a note of what was counted today.

## Known limits

- A lone first name scores only if it is listed as another name ("stefanie", "jj"), so add those only when just one person fits.
- Point values are estimates, not from real player data.
- Totals are sent by each phone and taken on trust, so someone determined could send false ones and shift the class.
- Clearing site data or using a private tab gives another try, and the answer sheet (`/api/sheet`) can be opened by anyone who knows the address, though never for a future day.
- The free Neon plan allows about 400 active hours a month. Every guess wakes the database for 5 minutes, so round-the-clock play would use it up.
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
