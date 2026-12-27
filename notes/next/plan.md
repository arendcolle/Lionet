# Next round: faster, cheaper, broader, and five interfaces

2026-12-26. Read this first when you pick the work up again. Results go in `progress.md` next to it. The brief, the strategy and all data with people's names are outside git, in `.claude/eval-local/next/`.

## The angle

An organizer has an event and an empty guest list. Today they ask Copilot, check each name by hand and keep an Excel list. A change is worth making when it gets that person to a list they would send invitations from sooner, or with fewer wrong names, or with people they would not have found. Every change names which of the three it does.

## Where a search spends its time and money

`research`, 32 held-out questions, four searches at once.

| Step | Median time | Mean cost |
|---|---|---|
| Read the question | 12 s | $0.001 |
| Stored people, first list | 4 s | 0 |
| Web research and reading its pages | 146 s | $0.81 and $0.04 |
| Check of 24 people | 37 s | $0.49 |

## Tracks

| Track | Done when | Branch |
|---|---|---|
| Speed and cost | Three changes that each cut time or cost of a step or a search by half, with the share of good people in the first ten within 3 points | `engine/faster` |
| Recall and precision | A new question set by country, industry and kind of question, scored, and the two weakest groups improved | `engine/broader` |
| Interfaces | Five interfaces that start from different answers to "what is this product?", each usable from question to guest list on sample people | `ui/1-…` to `ui/5-…` |
| Bold ideas | Each idea has a check that could kill it. The ones that survive run as an experiment | one branch each |
| Server | The new method runs next to the live app on the server, and the timings there are known | none |

## Who owns what

| Responsibility | Owner |
|---|---|
| Which parts run in a search, on which model | `method` |
| Finding people quickly for the first list | a lane of its own, chosen by `method` |
| Whether a person fits | `check` |
| Which questions, which labels, which score | `evals/` |
| What staff see | each `ui/*` branch, which reads people through one data file and never calls a lane, a check or a model |
| Sample people for the interfaces | one invented set, the same in all five, so that they can be compared |

## Hypotheses for speed and cost, cheapest check first

| | Hypothesis | Check that could prove it wrong |
|---|---|---|
| S1 | A people search by description gives a useful first list within 5 s | Good people in the first ten it shows, against 1 in 80 places now |
| S2 | Checking several people in one call costs half as much with the same answers | The same people, one per call and six per call, against the labels |
| S3 | A smaller model can settle the clear cases, and only the doubtful ones need the larger one | Same people and labels, no new search |
| S4 | The researcher needs less effort when the people search has already supplied names | Researcher at low effort plus the people search, against the researcher alone |
| S5 | Lionet need not read a page again that the researcher has read | Share of facts lost when its own quotes are used |
| S6 | A second search on a topic can reuse people confirmed in an earlier one | Overlap between related questions in the set |

## Rules for this round

- Tune on the `tune` questions. The held-out set is run once per finished change.
- One change per commit, one subject per pull request. Nothing is merged. The owner chooses.
- The live app on the server keeps running as it is. Tests there use their own port and data folder.
- Model calls use the subscription.
- The repository is public: invented people only, no strategy, no names.
