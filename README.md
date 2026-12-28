# Ulu

A daily-style Singapore guessing game, built in public. 7 questions, 20 seconds each.
Any correct answer scores. The more ulu (obscure) it is, the more points.

**Play:** https://brendanteo269.github.io/ulu/

## Run it

No install and no dependencies. Open `index.html`, or:

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

## Test it

```bash
node --test
```

## How points are decided

Modelled on what [Krillion's FAQ](https://krillion.io/faq) describes:

- **MRT, islands, HDB towns:** familiarity, measured as 12 months of English Wikipedia page views
  (`node tools/rarity.js`, numbers in `tools/familiarity.json`).
- **Food, Singlish, drinks, songs:** judged by hand with LLM help, because page views mislead there.
- **Every question:** one 100-point answer picked for fun, and one 15-point "too clever" obvious-obscure pick.

## Changing things

`main` is protected: push a branch, open a pull request, merge when `test` is green.
Merging deploys the page.

## Known limits

- Point values are estimates, not from real player data.
- Answers are visible in `app.js`, so players can peek.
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
