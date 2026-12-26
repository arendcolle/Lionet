# 1. The room

The plan of the room is the page: every shape is a place, and it fills when you invite someone.
The sentence above the plan names the one thing the room still lacks, and it changes with every decision.

`design/README.md` says how to open it.

## What to try first

1. Choose the dinner, then "Find people for this room". The search takes 40 seconds, or 4 with `?fast`.
2. Decide on the person who is open: Invite, Not this time or Later. Read the sentence after each decision. The next person who opens is one the sentence asks for.
3. Invite all twelve, then "Print the room". The plan, twelve folded cards and the names with their reasons fit on five sheets.

The panel has 40 places: choose it on the first screen or add `?data=panel.json`. `?done` skips the wait. `?show=empty`, `missing`, `refused` and `error` show the other states.
Keys: Tab from kind to kind, arrows between places, Enter to open, I, N and L to decide, Z to take back, Escape to close.

## What uses the shared example data

- People, roles, reasons, sources, doubts, what a colleague wrote, and the times at which people are found.
- The sentence. Its rules are in `sentence.js` and read only the people in the room and those still waiting.
- The plan. `room.js` works out every position, and `node design/1-table/check.mjs` checks that no two places overlap.
- Decisions are kept in the browser. A reload continues the search where it was.

## What is only drawn

- Reception, mentor day and trade mission have places and a printed plan, but no people. Their kinds are those of the dinner. The 12 pairs and 12 tables are my numbers.
- Typing a sentence sets the plan and the number of places. The subject and the kinds stay those of the example.
- "Look further" for one place waits and finds nobody.
- Moving someone at the table changes the plan and the cards. The search does not know who should sit together.

## What I would not keep

- The black table takes 15% of a 1280 by 900 screen and holds only labels.
- Last names in outline for people you have not invited yet. They read well from 28 px, and in a smaller room plan they do not.
- The plan on a phone. It is a picture one tap away, and you work in a list of kinds.
