# Search engine and evaluation: progress

## 2026-12-17

- Branch `engine/research-method`, worktree `.claude/worktrees/engine`.
- Starting point from the comparison on 7 questions: old method 31 good people of 70 shown, web research on Opus without a limit 50 of 58.
- `evals/taxonomy.py` has the four dimensions. `evals/events.py` has the event format and a checker that opens the pages and looks for each name (`python -m evals.events FILE --out FILE`).
- Event research: 24 agents, one per domain and organizer group (belgian, foreign, other). They write `.claude/eval-local/events/raw/` and, once checked, `events/good/`.

### Design of the switch (decided, to build)

Both methods share every step and contract. A method is one row in `src/lionet/method.py` that says how three steps run:

| Part | `classic` | `research` |
| --- | --- | --- |
| Researcher in the scout lane | Haiku, 4 to 6 angles, 8 searches each, opens no pages | strong model, fewer and wider angles, about 25 web actions in total, may open pages |
| Fit step | `fitcheck`: Haiku judges topic and job from stored claims, skips people the researcher found | `check`: a model judges each of the first ~15 people against the whole question, with web access |
| Lanes | all | all, as long as each earns its place on the scorecard |

`check` returns the same `FitOut` (yes, partly, no) as `fitcheck`, so `rank` stays the only owner of the order. One change in `rank.tier`: a person the researcher found counts as confirmed only when no verdict says otherwise. In `classic` those people have no verdict, so nothing changes there.

`LIONET_METHOD` picks the method, default `classic`. The model belongs to the method and not to `llm.MODEL`. The prompt hash contains the model, so recorded answers for `classic` stay valid.
- The switch is built: `method.py`, `check.py`, prompts `research.md` and `check.md`, `AGENTS` in `llm.py`. `LIONET_MODELS=task=model` swaps a model for a test. The old pipeline's 1251 tests pass unchanged.
- First live question on `research` ("program directors of theaters in New York City"): the first ten all fit, $1.39, 202 s. Of that, the researcher took 83 s, reading its pages another 80 s, the check 20 s.
- Subagents share one budget of 200 web searches a turn. Work that searches a lot runs through `evals/agent.py`, one `claude -p` session per call.
- H6 and H7 waited for two keys that were stored cut off. Both were tested on 2026-12-26, see "MagicX and treg".

### The gold set

- 130 real events collected, 65 used. 64 questions: 8 domains with 8 each, half for tuning and half held out, plus 7 questions a customer typed. `python -m evals.run NAME --method M --questions tune`, then `evals.judge NAME`, then `evals.scorecard NAME`.
- Who gets invited, from the 372 guests of those events: 48% lead an organization or department, 47% are established experts or makers, 5% are early in their career. 48% work in the event's area. At Belgian events 51% have a tie to Belgium, and 17 of 27 guest lists mix people with and without one.
- Rules that follow. Rank people who lead or are established above people early in their career. Place limits the list only when the question asks for people from there. A tie is a bonus unless the question asks for it.
- The judge was tested on 122 people with a known answer. Sonnet: 46 of 58 invited people scored good and 63 of 64 people from another subject a miss, $1.43. Opus: 48 of 58 and 60 of 64, $4.33. They agree on 114. Sonnet gives up sooner on people with little on the web, so Opus looks again at its "unknown" answers.

### First score, 16 tuning questions (runs `classic-1` and `research-1`, partly labelled)

- `classic` 32% good of the first ten, `research` 56% with the 35 people that had no label counted as misses. Where labels are complete: climate 52% against 85%, digital 22% against 85%.
- Of the people the check called "yes", 83 of 87 are good. 87 of the 90 good people in `research` came through the researcher, 2 only from the web lane and 1 only from the stored lists.
- People the staff already have in their list (section network) stand first on the page. None of the 26 in a top ten was a good answer. In `classic`, 50 of 65 people from the stored lists were misses.
- Plan usage: about 4% of the week for 50 searches with labels.

### Next, in order of gain per hour

1. `research` runs only the lanes that earn a place (seeds for the first 15 s, scout). Drop web, web_topic, openalex and linkedin there, and drop the two lookup passes, because the check already looks up today's job.
2. The check also covers the first people of the network section. A "no" sets them aside, so they stop standing first.
3. A person without a "yes" or "partly" never stands above one who has it.
4. Read each angle's pages as soon as that angle answers, and read them side by side. Reading took as long as the research (80 s).
5. Try the researcher alone with other models and more, shorter angles (`scratchpad/probe.py NAME MODEL ANGLES IDS`), score the leads, then pick.
6. Prompt rule from the events: leaders and established people first, early career last.
7. Repeat the whole tuning set, then the held-out set once, judged by Opus. Then a timing run with one search at a time and `--live`.
8. Import test: engine modules never import `present`, `web` or `evals`.
9. Final review, pull request, result page for the owner.

### The researcher alone, eight tuning questions (one per domain)

| Setting | Good | Partly | Miss | First ten full of good people | Cost a question |
|---|---|---|---|---|---|
| Opus, normal effort | 135 | 43 | 3 | 100% | $1.04 |
| Opus, low effort | 79 | 24 | 6 | 89% | $0.35 |
| Sonnet, normal effort | 53 | 13 | 2 | 62% | $0.32 |

- Each setting ran two starting points, three when the question has a tie. Calls took 83 to 96 s at the median with 18 running side by side.
- Kept Opus at normal effort. Whatever is lost after this step is lost in page reading, the check or the ranking.
- Page reading takes as long as its longest call. Those calls read pages that name many leads and write 5,000 to 9,700 tokens.

### MagicX and treg (tested 2026-12-26)

**MagicX does not replace `parse` (H6 is wrong).** Its field for the parts of a typed question came back empty on 16 of 16 tuning questions. Its docs say the field fills only once someone picks a suggestion. An answer takes 1.6 s. What it does give, without a catalog of ours, is a follow-up to choose from, such as a region for a question about French puppeteers. That is a front-end idea. The product behind the key still has a sample set-up: an empty box suggests "Check grades".

**treg is not needed (H7 is right in one place, and Parallel covers it).** Spent: $0.23 of the $1.

| Use | Result |
|---|---|
| Source of people, 32 tuning questions, the question sent as typed | 2 of 102 invited guests in the first 20, against 31 for `research` |
| Quality of its first ten, 8 short questions, one per domain | 44% good, against 86% for `research` and 49% for `classic` |
| Today's job of 12 people whose job change is known | 7 right, 1 old title, 2 namesakes, 2 without an answer |

- A perfect job lookup would repair few misses. People who left their job are 2 of the 32 misses on the held-out questions.
- 32 of its 35 good people are not in the list of `research`.

**The first list on the page is nearly all wrong.** `research` shows stored people after about 18 s and replaces them when the check ends, some 3 minutes later. On the same 8 questions that first list has 1 good person in 80 places. treg's people search has 35 in 80, in 2 s, for $0.005. Seven of the 8 questions ask for no Belgian tie, and the stored people were collected for one, so a question that asks for a tie may do better than this.

That search is Parallel's `findall/entity-search`. Called directly with the key Lionet already has, it gave 18 of the same 20 people in 1.6 s.

### Second score, all 32 tuning questions, every person labelled

| | `classic` | `research` (run 2) |
|---|---|---|
| Good people in the first ten | 35% | 82% |
| Invited people found in the first 20 | 18 of 102 | 29 of 102 |
| Cost a search at list price | $0.81 | $1.25 |

- `research` is better in all 8 domains and equal or better on all 32 questions. By domain: climate 95, digital 92, visual 92, stage 90, business 80, health 78, government 70, society 62.
- 17% of the people the researcher names are lost, because Lionet cannot read the page (74 of 835) or does not find the name on it (71).
- The order among people with a "yes" makes no difference that the labels can show (0.963 as it is, 0.962 in the researcher's order, 0.946 at random), so it stays.
- The judge now asks Opus again about every "wrong place", because Sonnet took the city of an event for a condition.

### Fixed after run 2

- A partial match with a tie stood above a full match without one. This was 16 of the 56 misses.
- A stored person whom nobody confirmed filled the list when a question has few answers (10 of the 56). They now stand in the folded group.
- A middle initial on the page hid the person the researcher named.
- A page that names twenty people took up to 45 s in one call. It now takes several calls of at most six people.

### Time of one search with nothing else running (run `time-research-1`, before the last fix)

148, 152 and 163 s, first people after 13 to 21 s. Reading the question 9 s, research 70 to 80 s, reading pages 30 to 50 s, check 14 to 25 s.
`classic` on the same three questions: 117, 168 and 94 s, and its lookups after that ended at 117, 313 and 141 s.

### Review of the whole change (Opus, 2026-12-18)

| | Finding | Outcome |
|---|---|---|
| R1 | The check never saw a researched person whom the word matches had cut for place or tie | Fixed. The check takes the researcher's people in its order, cut or not, except after a death |
| R2 | A researched person without a verdict stands above a "partly" | Kept. In run 2, 8 of 9 such people were good answers against 45 of 76 with "partly" |
| R3 | A test used a real person's name | Fixed |
| R4 | An old first record lowered a person the check confirmed | Fixed |
| R5 | When the check fails, the list keeps the order of the word matches | Kept as the fallback. A failed check must not empty the list |
| R6 | A long staff list could use all 24 checks | Fixed. At most 6 checks go to the staff's own network |
| R7 | A network person with "partly" stands first on the page | Open, for the owner. None of the 26 network people in a first ten of run 2 was a good answer |
| R8 | A one-word name no longer matched an initial | Fixed |
| R9 | An unknown method name failed only inside a search | Fixed. The server refuses to start |
| R10, R11 | Three places read the last check's answer, one of them once per card | Fixed. `store.last_fit` is the only reader |
| R12 | Opus looks again only at the runs named on the command line | Kept. Every run in a comparison is judged before it is scored |

### Third score, all 32 tuning questions (run 3, before the review fixes)

| | `classic` | `research` run 2 | `research` run 3 |
|---|---|---|---|
| Good people in the first ten places | 35% | 82% | 85% |
| Good among the people shown | 35% | 82% | 87% |
| Invited people found in the first 20 | 14 of 102 | 14 of 102 | 25 of 102 |
| Cost a search at list price | $0.81 | $1.25 | $1.21 |

- By domain: digital 95, stage 95, climate 92, visual 88, business 85, government 85, health 78, society 62.
- Society is low because one question has 4 answers in total (a professor of Dutch studies in the Bay Area). The list now shows those 4 and stops, where run 2 filled the page with stored people nobody confirmed.
- Misses by cause: neighbouring kind of work 34 (was 47), left the job 4, wrong place 3.
- 4 searches at once: first people after 18 s, done after 195 s (median).

### Held-out test, cut to fit a usage limit

The owner set a limit on subscription usage on 2026-12-18. The held-out test therefore runs on 16 of the 32 held-out questions, two per domain, chosen by script to mirror the full set on organizer and tie. The new method runs first. The six tuning questions that the review fixes touch were not rerun; the held-out run uses the fixed code.

### Held-out test (2026-12-18)

All 32 held-out questions after all: the meter showed room. They come from real events and were never used for tuning. Each method ran once, on engine code `f9b154f`, four searches at once, and every person in a first ten has a label.

| | `classic` | `research` |
|---|---|---|
| Good people in the first ten | 46% | 90% |
| Invited people found in the first 20 | 22 of 109 | 30 of 109 |
| First people (median) | 24 s | 18 s |
| Finished list (median) | 210 s | 213 s |
| Cost a search at list price | $0.91 | $1.28 |

- Corrected on 2026-12-26: the table counted 23 and 46 invited people before. It now leaves out people the search knew only from the site of the event itself, which lists its guests. The other tables here are corrected the same way.
- `research` is better in all 8 domains and on each of the 32 questions.
- By domain, `classic` then `research`: business 42 and 92, climate 52 and 100, digital 32 and 82, government 50 and 92, health 42 and 80, society 38 and 80, stage 57 and 98, visual 50 and 95.
- By tie: required 44 and 83, wished 41 and 91, not asked 49 and 93.
- The 32 misses of `research` in a first ten: 25 do a neighbouring kind of work (an advisor where an investor was asked), 2 lack the tie, 2 the place, 2 left the job, 1 is unclear. 4 of the 25 are people from the staff's own network with "partly".
- The check now sees people the word matches had cut. On the first 16 questions, 30 people cut for a missing tie got "yes" or "partly" from the check.

### Against the bar in the plan

| Bar | Result |
|---|---|
| 80% good in the first ten on held-out questions | 90% |
| At least as good as `classic` in every domain | Yes, by 30 to 50 points |
| First people within 15 s | 18 s with four searches at once. Alone: 13, 15 and 21 s |
| Finished within 3 min | 213 s with four at once. Alone: 148, 152 and 163 s, measured before the page-reading fix |
| At most $1.50 a search | $1.28 |
| The old method runs with one setting | `LIONET_METHOD=classic`, the default |

### What is left

- The first list, shown while the research runs, has 1 good person in 80 places. It is on the to-do list with the measured alternative.
- The customer's 7 questions were not run on the new method, to stay under the usage limit.
- People from the staff's own network with "partly" stand first on the page. The decision is on the to-do list.
- 17% of the researcher's people are lost on pages Lionet cannot read. The text of a search result could stand in for the page.
- Speed: the researcher waits 9 s for `parse`, and the check runs 24 people in two waves of 12.
- H2 (several short searches side by side) was not tested. H6 and H7 are tested, see "MagicX and treg".
- The page does not show the check's reason yet. The back end gives it as `CardView.why`.
- `evals.scorecard` reads the tuning questions unless it gets `--questions held_out`.
