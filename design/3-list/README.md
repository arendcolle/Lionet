# 3. The list

You paste the guest list you already have, and Lionet checks every row and stops at the ones that need you. You settle those with one key each, then the list goes back to Excel with your own columns in your own order and three more: what changed, the source and the day it was checked.

## Try this first

1. Copy rows from Excel and paste them on the first screen, or choose "Use the example list". Check the columns and press Enter.
2. Press Enter through the rows. Enter takes what Lionet found and never takes anybody off, that is T. In row 17 the guest changed jobs, and you choose the person (P), the job (J) or both (B). Z takes back the last step.
3. Press "Find people for the gaps". The guests who have a place then say "Invited", and only they are printed. Open one, press "Sent regrets", and the next person for that place comes up.

`?fast` checks 20 rows in 3 seconds and `?done` skips the wait. `node design/3-list/check.mjs` tests the paste, the columns, the decisions and the way back.

## What is real

- Reading the list: tabs, semicolons or commas, line breaks inside a cell, with or without a heading, columns in any order, headings in English, Dutch or French. A CSV file works too.
- Finding people who are on the list twice, in any list.
- Every decision, undo, reload, the copy for Excel and the print.
- The people, the sources and the answers per row come from `design/shared/event.json`. Another list than the example is read and goes back, and its rows say "Not checked".

## What is only drawn

- The check takes 30 seconds because I chose that. The data has no times.
- Nothing leaves the browser. The line that says which columns are sent describes what the app would do.
- "Look further" always finds nobody.
- Excel files (.xlsx) are refused with a message.

## What I would not keep

- The search for new guests at the bottom of the sheet. It works, but choosing new people needs more room than a row.
- The letter keys, apart from Enter, T, K and Z. Few people will learn the rest.
- One decision per row when a list has 50 changes. "Take all fixes" covers only small corrections, such as a title or a swapped name. Long lists need the same for renamed organisations.
