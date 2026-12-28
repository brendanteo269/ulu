# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

People in Singapore, friends of each other, who open a shared link on their phone and play in a few spare minutes, then compare scores.

## Product Purpose

A daily Singapore guessing game, built in public. Any correct answer scores; the more ulu (obscure) the answer, the more points. The target is 5 questions a day, rotating daily.

## Positioning

Knowing the obscure correct answer beats knowing the obvious one.

## Operating Context

Short phone session: 20 seconds per question, typed answers. A near miss offers "Did you mean ...?", and wrong guesses can be retried until the clock runs out. The finished result can be copied and shared.

## Capabilities and Constraints

- Live today: one puzzle of 7 questions, no daily rotation.
- Wanted (not built): 5 questions a day with daily rotation. The master file has 100 questions, but only 7 have points and can be played.
- The page must never contain answers; the server scores each guess.
- Cloudflare Worker and Neon Postgres. The page is static HTML, CSS and JS under a strict Content Security Policy (no third-party assets; fonts would need a `font-src 'self'` addition).
- No accounts or cookies.
- Open: how scores and rank thresholds map to 5 questions (today they assume 700 maximum).

## Brand Commitments

- Name "Ulu" and the tagline "How ulu can you go?" stay.
- "Ulu" means how far out in Singapore you are: a well-connected place like Dhoby Ghaut is the opposite of ulu; Tuas and Lim Chu Kang are ulu. Rarer answers put you further out. The design must carry this idea and be visually stunning.
- No generated artwork (the owner rejected AI graphics). The look follows a 1963 Singapore report book (red cloth cover, name label, red marks, crossed-out options), foolscap paper, Arial exam type and country erasers, for a fictional school. The result posts you to a place between Dhoby Ghaut and Lim Chu Kang.
- Colours, type, layout, rank names and the share format are open to replacement.

## Evidence on Hand

- Real questions and point values in `private/master.json` (never published).
- Point values are estimates, not from player data. No testimonials, player counts or press exist.
