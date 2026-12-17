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
