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

## Changing things

`main` is protected: push a branch, open a pull request, merge when `test` is green.
Merging deploys the page.

## Known limits

- Answer lists and point values are a hand-picked draft, not fully fact-checked.
- Answers are visible in `app.js`, so players can peek.
- A correct answer missing from the list scores 0.
