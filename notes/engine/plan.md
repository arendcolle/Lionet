# Search engine and evaluation: plan

2026-12-17. Read this first when you pick the work up again. Progress is in `progress.md` next to it. Event data with people's names is in `.claude/eval-local/` of the main checkout, outside git.

## Goal

An event organizer types who they need and gets ten people they would invite, today, whatever the topic, the place or the kind of event. Organizers are Flemish delegations first, then other delegations, universities, associations, companies and cultural houses.

We must be able to improve that without asking the customer each time. So the work has two halves: an evaluation that says how good a search is and where it fails, and an engine in which one part can be swapped without touching the rest.

## Done when

Measured on held-out questions that were never used for tuning:

- 80% of the people in the first ten are good answers. The old method had 44% on 7 questions.
- The new method is at least as good as the old one in every domain.
- First people within 15 s, finished list within 3 min (median).
- At most $1.50 a search at list prices.
- The old method still runs with one setting.

## Principles

1. **MECE.** Every list of options, buckets or causes splits on one named dimension, without overlap or gap.
2. **One owner per responsibility.** Before adding code, find its row in the tables below. No row means a new owner, two rows mean a wrong boundary.
3. **Cheapest disproof first.** Write the hypothesis down, find the quickest check that could prove it wrong, run that check, then build.
4. **Fix the bucket with the most misses per hour of work.** The scorecard names it.
5. **Measure, then decide.** A change to the engine is kept when the development questions improve and no domain gets clearly worse.
6. **The goal stays a better tool for organizers.** A better score that an organizer would not notice is not worth code.

## Who owns what in a search

| Question | Owner | Gives |
| --- | --- | --- |
| What was asked? | `parse` | chips |
| Which parts run, on which model, with which budget? | `method` (new) | one named recipe |
| Who could it be? | `lanes/*`, one lane per kind of source | people with pages |
| What does a page say about them? | `pageread`, `extract` | claims with a quote |
| Are two records one person? | `resolve`, `identity` | entries |
| Does this person fit the question today? | `check` (new) | a verdict with a reason |
| In which order? | `rank` | candidates |
| What do staff see? | `present`, `web` | pages |

The engine never imports `present` or `web`. The pages read stored searches, candidates and claims and never call a lane, a check or a model. So the front end can change in another session at the same time.

## Who owns what in the evaluation

| Question | Owner |
| --- | --- |
| Which kinds of events exist? | `evals/taxonomy` |
| Who was invited to a real event? | events, each name found on the event's own page |
| What would the organizer have typed? | questions, one or more per event |
| Is this person a good answer? | labels, one per question and person, kept and reused by every later run |
| How good is a method, and where? | scorecard |

The evaluation calls the engine through one entry point, a search with a method name. The engine knows nothing about the evaluation.

## Kinds of events

Four dimensions. Every question has one value on each.

| Dimension | Values |
| --- | --- |
| **Domain**, the subject of the event | life sciences and health · digital, AI and chips · energy, climate, ocean and food · industry, trade, logistics and finance · government, law, diplomacy and security · visual arts, heritage, design and architecture · film, music, stage, fashion and literature · education, language, society and media |
| **Role**, what the invited person does there | speaks · advises or coaches · hosts or partners · performs or shows work · attends as a guest |
| **Organizer** | Flemish or Belgian delegation · delegation of another country or region · university or student group · association or chamber · company, incubator or investor · cultural house |
| **Tie to the organizer's country** | required · wished · not asked |

Place and the way the question is typed (short like the customer, or a full sentence) vary across the set.

## How a gold question is made

1. Find a real event from the last two years with a public list of speakers or guests.
2. Check by script that each name is on the page.
3. Look up what each person does today, and drop the ones who moved to another kind of job.
4. Write the question the organizer could have typed, without the event's name. An event with a mixed panel gives several questions.
5. Describe what the invited people have in common: seniority, distance, tie, public speaking. Those facts give the rules for a good answer.

A search also finds good people who were never invited. So each new person in a top ten gets a label from a judge that follows those rules. The judge is trusted only after it passes a test: people who were invited score high, near misses (right field and wrong place, a namesake, someone who left) score low.

Half of the questions are for tuning. The other half is held out.

## Hypotheses, cheapest check first

| | Hypothesis | Cheapest check |
| --- | --- | --- |
| H1 | A strong model that searches the web freely beats the old method in every domain | Development questions, both methods |
| H2 | Several short searches side by side find as much as one long search, in less than half the time | Same questions, same total number of web actions |
| H3 | Sonnet finds nearly as many good people as Opus at half the price | Swap the model |
| H4 | A check per person puts the good ones on top | Reorder stored results, no new search |
| H5 | The stored database helps only when the check confirms the person | Same |
| H6 | MagicX splits a question into parts better or faster than `parse` | Run both on the gold questions |
| H7 | A people database through Treg finds good people or fresher jobs that the web search misses | Ten questions, under $1 |

## Order of work

1. Events, questions and judge.
2. `method` switch with the old pipeline as `classic`, and the score of `classic`.
3. The `research` method, from the parts that win H1 to H5.
4. H6 and H7, kept only when the score or the speed improves.
5. Rounds on the weakest bucket until the bar is met or two rounds bring nothing.
6. Held-out score, review, pull request.

## Not doing

- The look of the pages.
- Deploying, or making the new method the default on the demo server. The owner decides after seeing the result.
- Removing the old method or `crate/`.
