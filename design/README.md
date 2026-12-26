# Five answers to "what is Lionet?"

Each folder is one design. They start from the same facts and principles (`principles.md`) and split on one question: when in the life of a guest list does the user need it? So they differ in what the user works on, in the order of things and in look. Take parts from each.

| | When | The question it answers | Branch |
|---|---|---|---|
| 3. The list | before planning, with names in hand | Is what we have still right? | `ui/3-list` |
| 1. The room | while planning | Who is missing from this room? | `ui/1-table` |
| 2. The paper | at approval | Can we defend every name? | `ui/2-paper` |
| 5. One at a time | from the first idea to the day after | What needs me now? | `ui/5-one` |
| 4. The memory | between events and between colleagues | What happened here before me? | `ui/4-memory` |

## Look at one

```bash
git switch ui/1-table
```

```bash
python3 -m http.server 8790 --directory design
```

Then open `http://127.0.0.1:8790/1-table/`. No build step and no account. All people in `shared/event.json` are invented.

Add to the address:

- `?fast` to shorten the waiting, `?done` to start with a finished search
- `?data=panel.json` for a panel with 40 places instead of a dinner with 12
- `?show=empty`, `?show=missing`, `?show=refused` or `?show=error` for those states

## What is shared

- `principles.md`: the facts, the principles and who Lionet is.
- `shared/event.json`: one event, its people, the office's old list and its past events. `python3 shared/check.py` checks it.
- `shared/lionet.js`: loads the data and plays the search, so that people arrive over time as they do in the app. A design never invents its own data.
