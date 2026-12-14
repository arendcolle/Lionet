# First customer feedback, December 2026

The customer tried one search, "researchers nowadays at UCLA that have a link with Belgium", and used the results page. Each point below says what Lionet does now, what changes and how the change is tested. Each change has its own pull request. Nothing in `crate/` changes.

## What changes

| Feedback | Cause found | Change | Test |
| --- | --- | --- | --- |
| People who left UCLA years ago are listed | An institution chip matches any claim at the organization, of any year | A job claim (`works_at`, `affiliated_with`) at the institution matches only when it is undated or reaches into the last two years. `worked_at` and `hosted_by` never match. A study or fellowship claim matches at any time, so "alumni" questions keep working | Unit test on `evidence.institution` with old, recent and undated claims |
| Many people without any UCLA link, the best two only around place 30 | The institution chip only keeps people from being cut. It does not decide who matches | With an institution chip, a person without a match at it is no confirmed match. They move below the matches, under "Tie, topic not confirmed" | Unit test on `rank.tier`, then `lionet-rerank` on a copy of the database for the stored MIT search, counting people above and below the line before and after |
| Excel puts every column in column A | The export writes commas. Excel on a Belgian locale splits on semicolons | Both exports write semicolons. The importer already reads either | The export test reads the header with `;` |
| Add or Skip in the list changes nothing, and someone added is not in the network | Not reproduced in the list itself. Back shows the browser's cached copy of the page, from before the change | Pages carry `Cache-Control: no-store`, so Back loads them again. Static files keep `no-cache` | Header test, and a browser script: add a person on the results page, press Back, and the network count on the home page has gone up |
| Previous and Next are lost after a Skip, and they skip over people | Previous and Next walk only the people who are not skipped, so the page of a skipped person has no place in the walk | The walk follows the cards the list shows, in its order. A card skipped on this search keeps its place, as it does in the list. The page that was opened always has its place | Unit test on `walk`: a skipped card keeps its place and its neighbours |

## Left as it is

- Search for non-academic people, such as "theater programmers in NYC". The lanes lean on research data. That is a larger piece of work than this round.
- The page design. It is a separate round with the owner.
- Live searches. The local Claude login expired while the owner was away, so the search change is checked on stored searches with `lionet-rerank`, which makes no model call.
