# Progress

## State, 2026-12-26 evening

- Branch `engine/faster`, on top of `engine/research-method` (pull request 127, open).
- Three research reports are being written to `.claude/eval-local/next/research/`: `customer.md`, `patterns.md`, `moat.md`.
- The server waits for its owner to approve a login. Everything else goes on without it.

## S2 and S3: a cheaper check

`.claude/eval-local/next/check_lab.py VARIANT...` checks the same 384 people of 16 tuning questions again, 272 of them with a label, without a new search. Its output is in `check-VARIANT.json` next to it.

The bar is the check as it is now, one Sonnet call with web access per person: 90% of its "yes" are good people, and 95% of the good people get a "yes". 24 people cost $0.49.

| Check, on the same people | "Yes" that are good | Good that get "yes" | 24 people |
|---|---|---|---|
| Now: one Sonnet call with web access per person | 90% | 95% | $0.49 |
| One Sonnet call for all 24, facts only, no web | 91% | 68% | $0.05, 9 s |
| One Haiku call for all 24, facts only, no web | 89% | 50% | under $0.01, 23 s |
| **Sonnet on the facts settles "yes" and "no", the web check gets the rest** | 88% | 97% | $0.22 |

- The two-step check costs 55% less. 34% of the people still need the web.
- None of the 100 people the first step rejected has a label "good" (56 of them have a label).
- The last row is worked out from stored answers. It still has to run inside full searches.
- To watch: a "yes" on facts alone for a stored person, whose pages may be old. The first step should settle "yes" only for people whose pages this search read.
