# The paper

The guest list is a memorandum of one sheet, two sides, and the maker and the head of office work on the same page. Press the question mark beside a name and the margin answers: why, who says so, what is not known, who here knows this guest and who else could come.

Start it with `python3 -m http.server 8792 --directory design` and open `http://127.0.0.1:8792/2-paper/`.

## What to try first

1. Open `?fast`, press "Use this example", then Enter twice. The names take their lines within four seconds.
2. Press ? beside line 2. Then press "Not this time", give a reason and put the next person on the line.
3. Press "Ready for the head", then "Sign", type a name and print. The PDF is one sheet, two sides.

`?reader` opens the page as the head gets it. `?done&data=panel.json` shows 40 places. `?show=empty`, `missing`, `refused` and `error` show what happens when something goes wrong.

## From the app's data

- The people, reasons, quotes, sources, dates, doubts and colleagues come from `design/shared/event.json` or `panel.json`.
- The pace of the search and the memory between visits come from `design/shared/lionet.js`.

## Only drawn

- The search. Whatever you type, you get the example.
- "Look further" waits a moment and finds nobody.
- The head's copy is the same browser with another address. Nothing is sent to anyone.
- An invited guest's answer is marked by hand.

## What I would not keep

- The handwritten typeface for longer remarks. It tells people's words from Lionet's, and I find it slower to read than print.
- An open answer hides the sources of the names next to it until you close it.
- Side two at 60 names. Every name fits, in 8 point type, and some answers stay on the screen.

## Files

- `app.js` holds the sheet, the search and every decision. `margin.js` writes the answers.
- `words.js` turns numbers, dates and doubts into words. `pen.js` draws the marks and handles typing in the text.
- `word.js` copies the sheet for Word. `style.css` uses points for screen and paper, so both break lines the same way.
