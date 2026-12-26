# Five answers to "what is Lionet?"

Each folder is one design. They start from the same facts and principles (`principles.md`) and from a different answer to that question, so they differ in what the user works on, in the order of things and in look. Take parts from each.

| | Lionet is | The user works on | Branch |
|---|---|---|---|
| 1 | a table with empty chairs | the places at the event | `ui/1-table` |
| 2 | the paper the head of office signs | one page of text | `ui/2-paper` |
| 3 | the guest list you already have, repaired | the rows of a spreadsheet | `ui/3-list` |
| 4 | the memory of the office | people the office knows, over the years | `ui/4-memory` |
| 5 | a colleague who puts one name before you | one decision at a time | `ui/5-one` |

## Look at one

```bash
git switch ui/1-table
```

```bash
python3 -m http.server 8790 --directory design
```

Then open `http://127.0.0.1:8790/1-table/`. No build step and no account. All people in `shared/event.json` are invented.

Add `?fast` to the address to skip the waiting, and `?done` to start with a finished search.

## What is shared

- `principles.md`: the facts, the principles and who Lionet is.
- `shared/event.json`: one event, its people, the office's old list and its past events. `python3 shared/check.py` checks it.
- `shared/lionet.js`: loads the data and plays the search, so that people arrive over time as they do in the app. A design never invents its own data.
