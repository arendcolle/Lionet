# Progress

## State, 2026-12-26 evening

- `engine/faster` holds the new method `swift` (people search first, researcher from the first second, a check that runs ahead). `research` and `classic` are unchanged except for the two-step check in `research`.
- `engine/broader` holds a second question set by country (being collected).
- `idea/check-my-list` and `idea/refill` are product experiments (being built).
- `ui/base` has the design principles and sample people, and `ui/1-…` to `ui/5-…` start from it.
- The server has a second copy of the app in `~/lionet-next` with its own database. It waits for a sign-in to Claude there, so that tests use the subscription.

## A plain assistant against Lionet

The same 16 held-out questions, typed in one sentence to a model with web search and no other instruction ("Give me a list of 10 people I can invite, with ... a source link"). Same judge, same labels. Copilot itself was not measured.

| | Good in the first ten | Invited guests found | Time | Cost |
|---|---|---|---|---|
| Plain Sonnet | 72% | 4 of 50 | 38 s | $0.15 |
| Plain Opus | 88% | 10 of 50 | 72 s | $0.40 |
| Lionet `classic` | 51% | 12 of 50 | 209 s | $0.91 |
| Lionet `research` | 91% | 14 of 50 | 213 s | $1.31 |

- Leaving out guests known only from the event's own site, which `research` had read, took it from 25 of 50 to 14. In the first ten it finds 10, as many as plain Opus.
- On the first ten names the lead over a strong plain assistant is 3 points. It will shrink with each model.
- What Lionet has over it: more good people, a check of each one, and what the office itself knows and decides. The rest of this round works on those, and on time and cost.

## S1: a people search gives the first list

- A model turns the question into five descriptions, a people search returns about 90 profiles in 3 s for $0.025, and a model picks from them. The lane ends 14 to 20 s after the question and costs $0.15.
- On eight tuning questions it picked 104 people. 66 are good, 9 are not, and the judge could not confirm 29 because their only page is a profile it cannot open. 58 of the 66 are not in any list `research` gave.
- The page hid them at first: 56 of the first 60 places went to stored people matched on words, 1 of them good. People a model picked now stand above word matches from the first list on.
- Profiles come from LinkedIn through the search service, as in the `classic` method. Whether they may be stored is an open question for the owner.

## A result list opens in 0.3 s instead of 4 s

SQLite read all 587,000 stored facts once for every person on the page. The query now starts from the person (`CROSS JOIN` in `Store._person_claims`). Six real searches on the server: 2.9 to 4.4 s before, 0.2 to 0.5 s after. It helps every method, so it has its own pull request from main (`fix/slow-list`).

## Cheaper models where they answer the same

Same people, same labels, no new searches.

| Call | Before | Now | Good people | Cost a search |
|---|---|---|---|---|
| Check on stored facts | Sonnet | Sonnet, low effort | 97% to 96% get "yes" | $0.05 to $0.02 for 24 people |
| Web check of a doubtful person | Sonnet, $0.025 | Sonnet, low effort, $0.019 | 23 of 30 both | a quarter less |
| Reading the profiles | Sonnet, 25 a call | Haiku, low effort, 10 a call | 79 to 76 | $0.13 to $0.012 |

Tried and dropped: Haiku for the web check (16 of 30 good people instead of 23), two web actions instead of four (22 of 30, 13% cheaper), the question read at low effort (1.5 s faster, other wording), a cache on name folding (0.3 s of 1.3 s).

## Two people of one employer at most

In 21 of 88 lists the first ten held three or more people of one employer, such as five of one newspaper. The third and later one now stands behind the others of the same group, unless the question names an institution. Lists with a crowd go from 21 to 7, and the share of good people stays 90%.

## Half the cost and half the time, with a loss to check

32 tuning questions, first forty people of the new run labelled. `swift-3` is the method `swift` with the researcher at low effort, the cheaper readers and at most six web checks a round.

| | `research` | `swift-3` |
|---|---|---|
| Good people in the first ten | 85% | 78%, before the new order |
| Good people on the whole list | 12.6 of 17.8 | 20.5 of 31.7 |
| Guests who were really invited | 14 and 25 of 102 in two runs | 12 of 102 |
| First useful people | about 200 s | about 20 s for a search on its own |
| Done | 195 s | 108 s |
| Cost | $1.24 | $0.65 |

- `research` kept 20 people a question and only its first ten are labelled, so its whole list is somewhat better than the table says.
- The new order puts the researcher's people first among the confirmed ones. Applied to the stored lists it takes the new people in the first ten from 8.0 to 8.5 good. A new run has to show it.
- The researcher found 10 of the 12 invited guests, the people search 1. The people search gives breadth and speed, the researcher gives the names an organizer knows.
- The count of invited guests was too high for every method until today. A search that opens the event's own site reads the guest list it is tested on. In `swift-3` 15 of 27 guests came that way, in `research` on the held-out questions 16 of 46. The scorecard now leaves them out.
- What is left is a small number that moves a lot: two runs of `research` found 14 and 25. A difference under about ten guests says little.
- Scores taken while the judge still runs are too low: it has a second pass over every "wrong place". Two judges at once also lost each other's labels, which is fixed.
- One in ten names from the people search had letters or remarks behind it ("AIA, LEED AP"). They are cut now, so the same person found twice is one card.

## One in five people the researcher found was thrown away

In `swift-3` the researcher named 652 people and 499 reached the list. For 80 of the others no page could be opened (robots.txt, a block, a dead link), and 50 were not on the page it cited. 124 of them were not on the list by another way either. Labelled apart: 101 good, 14 partly, 9 wrong. So the search paid for about three good people a question and dropped them.

- Reading those pages by another way would go around a site's refusal, so that is out.
- The people search knows most of them by name: 55 of 63, in 1.6 s and for $0.005 a person. A small model then reads role, employer and fit from the profile itself, as for every other profile. It keeps 26 of the 63: 23 good, 1 partly, 2 wrong. That should give about 1.4 more good people a question for $0.02.
- Taking the employer from the researcher and the title from the profile was dropped as an idea: one person had moved, and the two together would have made a job that does not exist.
- A web check of each would find more, for about seven times the price.
- Only methods with the `profiles` lane do this, so `research` stays as it was measured.

## The cheaper search with both repairs

`swift-4` is `swift-3` with the researcher's people first in their group and the dropped people looked up by name. 32 tuning questions, everybody labelled.

| | `research` | `swift-3` | `swift-4` |
|---|---|---|---|
| Good people in the first ten | 85% | 78% | 83% |
| Good people on the whole list | 12.7 of 17.8 | 20.5 of 31.7 | 22.1 of 31.6 |
| Guests who were really invited, in the first ten | 17 of 102 | 7 of 102 | 14 of 102 |
| Guests who were really invited, on the list | 14 and 25 of 102 in two runs | 12 of 102 | 15 of 102 |
| Done, median | 195 s | 108 s | 102 s |
| Cost | $1.24 | $0.65 | $0.66 |

- 42 dropped people came back onto the lists: 38 good, 4 partly, none wrong.
- Low effort is now the researcher's default for every method (`AGENTS` in `llm.py`). `LIONET_MODELS=research=opus` gives the old setting.

## Four starting points for the researcher

Hypothesis: following the people beside the best ones finds more invited guests than the workplace and the public stage. On 32 questions it found 31 of 102, against 13 and 25. Without guests read from the event's own site it finds 11, and `work` and `stage` together stay the best pair (18). A third start, "who is known for this", would add three guests and about four good people for $0.14 more. Not added: the search has to stay cheap.

## A review of the new flow

A fresh reviewer found no blocker and five real gaps, all fixed with a test: a list that folded away when the people search found nobody, web checks spent on the office's own people, a doubtful person called a part fit past the limit, ties missed in words such as "Vlamingen", and a failed parse that threw the researcher's people away.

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
