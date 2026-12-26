# 4. The memory

An office types its name, and Lionet fills a drawer with the events it has held, who came and what was decided there. You ask the drawer a question by pressing its handles, and the cards that answer it stand up.

## What to try first

1. Press "Use the example office", then "Add the example guest lists". Press "Dries Claes" on the front of the drawer, then "Came". Take a card.
2. Press "New event" and use the example dinner. Past guests stand up at once and new people join them while the search runs. Decide with the buttons or with I, N and L. Z takes a decision back.
3. Press "Handover" and choose a colleague. Give each guest to somebody or let them go, and print the page.

The address options in `design/README.md` show the other states, such as an office without public events or a search that stops.

## What is shared with the app's data

- The people, sources, past events, colleagues and what each guest did come from `shared/event.json`.
- The search plays through `shared/lionet.js`, so people arrive in the order and at the pace recorded there.
- Decisions, answers, notes and handovers stay in the browser after a reload.

## What is only drawn

- Looking up the office. Any name gives the example office.
- Adding guest lists. The button reveals what the data already holds. The data does not say where regrets, contacts and notes come from, so the split between public pages and the office's own lists is mine.
- "Look further" always answers that there is nobody new.
- The end date on a card, three years after the last event. I picked that number.

## What I would not keep

- The drawer at half the window while you decide about one person. The card needs that room more.
- Cards standing up kind by kind when more people fit than the drawer can show. It keeps the names readable, and it hides how many there are in the other kinds.
- The row "To decide, Invited, Not this time, Later" on the drawer. It belongs with the event.
