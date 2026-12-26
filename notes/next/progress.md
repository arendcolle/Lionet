# Progress

## State, 2026-12-26 evening

- Branch `engine/faster`, on top of `engine/research-method` (pull request 127, open).
- Three research reports are being written to `.claude/eval-local/next/research/`: `customer.md`, `patterns.md`, `moat.md`.
- The server waits for its owner to approve a login. Everything else goes on without it.

## S2 and S3: a cheaper check

`.claude/eval-local/next/check_lab.py VARIANT...` checks the same 384 people of 16 tuning questions again, 272 of them with a label, without a new search. Its output is in `check-VARIANT.json` next to it.

The bar is the check as it is now, one Sonnet call with web access per person: 90% of its "yes" are good people, and 95% of the good people get a "yes". 24 people cost $0.49.
