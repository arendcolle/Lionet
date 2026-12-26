# How Lionet scores outside the United States

2026-12-26, branch `engine/broader`, run `base-tune`: 30 questions, one run each, the `research` method at commit 8838755 (`src/lionet` as in 9aadb1f).

## The answer

- 89% of the places in the first ten hold a good person (266 of 300). A stronger judge puts it at 94%.
- That is no better than in the US. The US tuning set scores 90% to 94% on its questions that ask for no Belgian tie, and 28 of these 30 questions ask for none.
- The Netherlands (72%), business (78%) and visual arts (82%) score lowest. One narrow question lowers both the Netherlands and visual arts.
- No place rule or tie rule cut a person the researcher named. The largest loss is in reading: 109 good people were named by the researcher and lost because Lionet could not read their page or did not recognize their name on it.
- One score is too high. "South African poets and fiction writers" counts 10 of 10, and five of those ten live in the US. With those five counted as wrong, the total is 87% and South Africa 82%.

## Scores

Good means the judge gave the person the full score. "Stronger judge" replaces the first judge's verdict where Opus looked again at a person the first judge did not call good.

| Country | Questions | Good | Stronger judge | Invited people found |
|---|---|---|---|---|
| France | 4 | 95% | 98% | 11 of 20 |
| United Kingdom | 4 | 90% | 98% | 4 of 16 |
| Germany | 3 | 90% | 93% | 4 of 7 |
| Netherlands | 4 | 72% | 82% | 7 of 13 |
| Southern Europe | 3 | 90% | 100% | 4 of 6 |
| Central Europe | 4 | 90% | 98% | 3 of 8 |
| South Africa | 4 | 95% | 95% | 6 of 16 |
| Asia | 4 | 88% | 90% | 6 of 14 |

| Domain | Questions | Good | Stronger judge |
|---|---|---|---|
| Digital | 4 | 90% | 98% |
| Government | 4 | 95% | 95% |
| Stage and books | 3 | 97% | 100% |
| Society | 4 | 85% | 98% |
| Health | 3 | 97% | 100% |
| Climate | 4 | 90% | 95% |
| Business | 4 | 78% | 85% |
| Visual arts | 4 | 82% | 85% |

| Who | Questions | Good | Stronger judge |
|---|---|---|---|
| Expert | 12 | 87% | 92% |
| Maker | 6 | 93% | 98% |
| Founder | 3 | 90% | 100% |
| Leader | 5 | 86% | 88% |
| Official | 4 | 90% | 95% |

| Language | Questions | Good | Stronger judge |
|---|---|---|---|
| English | 26 | 89% | 94% |
| German | 2 | 90% | 100% |
| French | 1 | 90% | 90% |
| Dutch | 1 | 70% | 90% |

In a group of four questions one person is 2.5 points and one poor question can take off 10, so a gap under 10 points between two groups says little.

## Where the places in the first ten go wrong

34 of the 300 places hold nobody good.

| Cause | All | Netherlands | Business | Visual | Rule |
|---|---|---|---|---|---|
| The person left the job, and the check said yes without looking on the web | 7 | 0 | 3 | 0 | `check.py:58`, `check.py:40`, `lanes/scout.py:95` |
| Neighbouring work, and the check said yes. The stronger judge calls 14 of the 18 good | 18 | 6 | 4 | 2 | `prompts/check.md:13` |
| The list ran out of confirmed people, so a "partly" stands in the ten | 7 | 3 | 2 | 3 | `rank.py:232` |
| Empty place, the researcher found too few people | 2 | 2 | 0 | 2 | `prompts/research.md:15` |

All seven people who left were confirmed from stored facts alone. For six of them every fact came from a page without a date. Lionet gives such a page the day it was read as its date (`lanes/scout.py:95`), and the line the check reads shows no date at all (`check.py:40`). A page from August 2025 therefore reads as today.

## Where good people are lost

The researcher named 679 people. The judge scored them and the 100 people who were invited to the real events. These are the good ones that do not reach the page, or reach it below the tenth place.

| Cause | All | Netherlands | Business | Visual | Rule |
|---|---|---|---|---|---|
| **Not found:** invited, good, never named by the researcher | 32 | 1 | 1 | 3 | `prompts/research.md:15` |
| **Lost in reading** | **109** | **13** | **9** | **7** | |
| Long page cut: only 12,000 characters around the names are kept, and nothing after 40,000 | 19 | 5 | 5 | 4 | `pageread.py:333`, `pageread.py:19` |
| Name stands in a header, footer, form or side column, or outside the main part | 17 | 0 | 0 | 0 | `pageread.py:27`, `pageread.py:144` |
| The page links to nothing any more (404) | 16 | 2 | 0 | 1 | `pageread.py:285` |
| The page reader's quote does not hold the full name, or is not word for word. On one staff page name and job title run together, which lost 5 | 11 | 1 | 2 | 0 | `extract.py:180`, `extract.py:178`, `pageread.py:28` |
| Name written in another way: a second surname, a title, family name first, a Japanese name without a space | 10 | 0 | 1 | 0 | `lanes/scout.py:29`, `extract.py:175` |
| Under 300 characters of text, mostly pages that need a browser | 10 | 1 | 0 | 0 | `pageread.py:293` |
| The name is not on the page the researcher gave | 10 | 3 | 1 | 0 | none |
| Refused, timed out, broken certificate or encrypted PDF | 9 | 1 | 0 | 2 | `pageread.py:282` |
| robots.txt forbids it, which Lionet should respect | 5 | 0 | 0 | 0 | `pageread.py:212` |
| Named in the text Lionet kept, but the page reader missed them | 2 | 0 | 0 | 0 | none |
| **Cut by a place, tie or institution rule** | **0** | 0 | 0 | 0 | |
| **Judged wrong by the check:** "no" (6) or "partly" (21) | 27 | 2 | 6 | 4 | `prompts/check.md:13` |
| **Not checked:** past the limit of 24 people | 6 | 0 | 4 | 0 | `check.py:12` |
| **Shown too low:** confirmed, below the tenth place | 172 | 16 | 19 | 21 | `rank.py:232` |

"Shown too low" is mostly a full list. A wrong person stood above a confirmed good one in 19 places.

The US set loses people in reading too: 139 of 844 named people in the run closest to this one, against 132 of 679 here. The share of names not recognized on a page that was read is higher here, 13% against 7%.

## What the US assumption costs

- `prompts/research.md:5` says the organizer works in the United States. Four questions name the country as a word such as "Spanish" or "South African", and the parser then reads no place (`prompts/parse.md:9`). For the South African poets the researcher ran 9 of its 21 searches on the US, and five of the first ten live there. For Spanish defence officials it ran 3 of 18 on Washington, without harm.
- Lionet checks people from its own database after the researcher's. They are people in the US: 165 of the 167 it checked got a "no". The first list, which appears after 17 seconds, comes from the same database, so outside the US it is very likely wrong. This run did not store that list, so its score is not measured.
- Nobody is set aside for the wrong country outside the US. A question about France gets the place kind "abroad" and no country code (`geo.py:252`), and only a US question sets people aside (`rank.py:299`). The check catches them instead.
- Dutch university pages write "A.B. Surname (First name)". Lionet does not see that this is the same person as "First name Surname" (`scout.py:108`, `identity.py:112`). That gave five doubles in two Dutch questions, two of them in a first ten.

## What to fix first

1. **Keep the text around every name the researcher gave, and accept the ways a name is written.** Look in the whole page when the main part lacks the name, share the 12,000 characters among the names, and use the rule that already exists for one person's pages (`anchored`, `extract.py:203`). 57 good people in 30 searches fall under these rules, about two a search. The first ten gains at most 3 or 4 places, because most lists are already full.
2. **Do not confirm a current job from an undated page without the web.** 7 wrong people leave the first ten, and 4 good people already on the list move up. 125 people in the first ten were confirmed this way, so it costs at least four more web checks a search.
3. **Take the organizer's country from a setting and name it in the prompts,** and let "Spanish" and "South African" count as a place. 5 wrong places in one of the 30 questions, and a first list that fits the country.

These gains are counted from this run. None of them is tested in a search.

## How far to trust this

- **The judge.** It called 40 of 58 invited people good (46 of 58 in the US set), and 60 of 60 people invited for another subject a miss. Opus confirmed all 60 of a random draw of its "good" labels, and called 16 of 30 others good. So the first judge is strict and the real score lies between 89% and 94%, before the correction for the poets.
- **One run, small groups.** Three or four questions per country. The Netherlands is 80% without its question on Latin American photo archives, where the researcher found 12 people.
- **Easier questions than in the US set.** 28 of 30 ask for no tie, and 45% of the invited people were found against 30% in the US run. The questions were written from the events, so a search can find the event's own page.
- **Language is mixed up with country.** The Dutch question is about the Netherlands. The languages cannot be told apart from their countries.
- **59 questions in place of 64.** Five cells gave no usable event after two tries, all meant for a Belgian organizer: health in France, Southern Europe and Central Europe, visual arts in the UK, and stage in Germany. A Belgian body organized 26 of the 59 events.
- The held-out half (29 questions) has not been run.

## How to run it again

The questions, labels and scripts are outside git in `.claude/eval-local/world`, because they hold real names.

```
W=.../worktrees/broader LIONET_EVAL_DATA=.../eval-local/world .../eval-local/pinned.sh evals.run NAME --method research --questions tune --at-once 4
```

Then `evals.judge NAME` and `evals.scorecard NAME` the same way. In the data folder, `funnel.py NAME --judge` follows every named person, `lostwhy.py NAME` gives the rule that lost them, and `slots.py NAME` explains the places in the first ten.
