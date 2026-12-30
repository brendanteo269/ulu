# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

People in Singapore, friends of each other, who open a shared link on their phone and play in a few spare minutes, then compare scores.

## Product Purpose

A daily Singapore guessing game, built in public. Any correct answer scores; the more ulu (obscure) the answer, the more points. 5 questions a day from different categories, one try a day per phone.

## Positioning

Knowing the obscure correct answer beats knowing the obvious one.

## Operating Context

Short phone session: 20 seconds per question, typed answers. A near miss offers "Did you mean ...?", and wrong guesses can be retried until the clock runs out. The finished result can be copied and shared.

## Capabilities and Constraints

- Live: 5 questions a day (the first paper, 2026-12-28, has 7), approved by the owner on Telegram the evening before. The master file has 100 questions; 36 have points and can be played.
- The page must never contain answers; the server scores each guess.
- Cloudflare Worker and Neon Postgres. The page is static HTML, CSS and JS under a strict Content Security Policy (no third-party assets; fonts would need a `font-src 'self'` addition).
- No accounts or cookies.
- Ranks and grades are a share of the maximum, so they work for any number of questions.

## Brand Commitments

- Name "Ulu" and the tagline "How ulu can you go?" stay.
- "Ulu" means how far out in Singapore you are: a well-connected place like Dhoby Ghaut is the opposite of ulu; Tuas and Lim Chu Kang are ulu. Rarer answers put you further out. The design must carry this idea and be visually stunning.
- No generated artwork (the owner rejected AI graphics). The look follows a 1963 Singapore report book (red cloth cover, name label, red marks, crossed-out options), a PSLE exam paper in Arial (Ans line, marks box, right margin) and kuti-kuti (five plastic pieces, each cooler than the last, won by answering; country erasers were rejected as misleading), for a fictional school. Time runs back along a 20 cm ruler, the report shows the class as a box and whisker graph, like Canvas, and wide screens show it all on a wooden school desk. The result posts you to a place between Dhoby Ghaut and Lim Chu Kang.
- Colours, type, layout, rank names and the share format are open to replacement.

## Evidence on Hand

- Real questions and point values in `private/master.json` (never published).
- Point values are estimates, not from player data. No testimonials, player counts or press exist.
