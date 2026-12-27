# 4. The memory

An office types its name, and Lionet fills a drawer with the events it has held, who came and what was decided there. You ask the drawer a question, and the cards that answer it stand up. While you decide about an event or a person, the drawer is shut at the edge of the window.

## What to try first

1. Press "Use the example office", then "Add the example guest lists". Type "dries 2026" on the front of the drawer and press Enter. Take a card.
2. Press "New event" and use the example dinner. The people you asked before are on the sheet at once, and new people join them while the search runs. Invite them there, or press a name to read the card first. On a card, I invites, N is not this time, L is later and Z takes the last decision back.
3. Mark somebody on the sheet as "Sent regrets". The place opens, and the next person who fits it is on the sheet.
4. Press "Handover" and choose Nadia Goossens-Amrani. Give her guest to a colleague, and print the page.

The address options in `design/README.md` show the other states, such as an office without public events or a search that stops.

## What is shared with the app's data

- The people, sources, past events, colleagues and what each guest did come from `shared/event.json`.
- The search plays through `shared/lionet.js`, so people arrive in the order and at the pace recorded there.
- Decisions, answers, notes and handovers stay in the browser after a reload.

## What is only drawn

- Looking up the office. Any name gives the example office.
- Adding guest lists. The button reveals what the data already holds. The data does not say where regrets, contacts and notes come from, so the split between public pages and the office's own lists is mine.
- The ask line. It matches words with names, years, answers, places and events, and says which words it did not find.
- A warning that comes from a note. I look for words such as "do not", "avoid" and "agree in advance". The app needs a mark that the writer of the note sets.
- "Look further" always answers that there is nobody new.
- The end date on a card, three years after the last event. I picked that number.

## What I would not keep

- Cards standing up kind by kind when more people fit than the drawer can show. It keeps the names readable, and it hides how many there are in the other kinds.
- The strip of card edges while the drawer is shut. It shows where the drawer went, and a search field in the top bar would do the same work in less room.
