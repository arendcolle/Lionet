# First customer feedback, December 2026

The customer tried one search, "researchers nowadays at UCLA that have a link with Belgium", and used the results page. Each point below says what Lionet does now, what changes and how the change is tested. Each change has its own pull request. Nothing in `crate/` changes.

## What changes

| Feedback | Cause found | Change | Test |
| --- | --- | --- | --- |
| People who left UCLA years ago are listed | An institution chip matches any claim at the organization, of any year | A job or hosted fellowship (`works_at`, `affiliated_with`, `hosted_by`) at the institution matches only when it is undated, open-ended or reaches into the last two years. `worked_at` never matches. Study matches at any time, so "alumni" questions keep working | Unit test on `evidence.institution` with old, recent and undated claims |
| Many people without any UCLA link, the best two only around place 30 | The institution chip only keeps people from being cut. It does not decide who matches | With a required chip for an organization Lionet knows, a person without a match at it is no confirmed match. They move below the matches, under "Tie, topic not confirmed" | Unit test on `rank.tier`, then `lionet-rerank` on a copy of the database for the stored MIT search, counting people above and below the line before and after |
| Excel puts every column in column A | The export writes commas. Excel on a Belgian locale splits on semicolons | Both exports write semicolons. The importer already reads either | The export test reads the header with `;` |
| Add or Skip in the list changes nothing | The tunnel rewrites Host, so the check against other websites refused every post from the list's script. The page reloaded unchanged. A person page posts a plain form, which passed | `Sec-Fetch-Site` decides when the browser sends it. Origin is compared with Host only when it does not | Unit test with the tunnel's headers, and a browser script that skips a card through a proxy that rewrites Host |
| Someone added is not in the network right away | Back shows the browser's cached copy of the page, from before the change | Pages carry `Cache-Control: no-store` and reload when the browser restores them, so Back shows the current state. Static files keep `no-cache` | Header test, and a browser script: add a person on the results page, press Back, and the network count on the home page has gone up |
| Previous and Next are lost after a Skip | Previous and Next walk only the people who are not skipped, so the page of a skipped person has no place in the walk | The opened card keeps its place in the walk when it is skipped. Other skipped people are still passed over, as the list's count leaves them out | Unit test on `walk`: a skipped card keeps its neighbours |

## Left as it is

- Search for non-academic people, such as "theater programmers in NYC". The lanes lean on research data. That is a larger piece of work than this round.
- The page design. It is a separate round with the owner.
- The live search of 2026-12-15 on the customer's question found 84 people, 32 of them in the top group. It did not find one of the two researchers the customer named, whom the demo server's search did find.
