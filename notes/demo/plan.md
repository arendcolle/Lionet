# Record a demo video of Lionet without paying for a search

A script records a one-minute walkthrough of Lionet: ask a question, watch the results come in, open a new person, add them, then look at the whole network on the map. The search in the video is fake. A demo server runs the real app on a fresh demo database, with made-up people and a stand-in for the model, so recording costs nothing and every take starts from the same state. Everything lives in `demo/` on the branch `demo/fake-search`, and nothing under `src/` changes.

## The storyboard

The shots, their lengths and what each proves are in `demo/script.md`. `demo/run.sh record` needs the app-demo skill installed on this Mac (`~/.claude/skills/app-demo`, or set `APP_DEMO`).

The map clicks use the app's own behaviour from the map-hover change: a cluster zooms in, a dot opens its card without moving the list. The fly-over to Flanders stays a scripted move, since no click goes from Boston to Belgium.

## How the demo server works

`demo/serve.py` starts the real app through `create_app` with three swaps, so the pipeline after the lanes (resolve, rank, save, publish) runs unchanged:

- **Lanes.** It replaces `lionet.search.LANES` with two fake lanes. The first returns a few people right away and the second returns the rest after a few seconds, so the progress screen shows and the list fills in two steps.
- **Model.** It passes a `StructuredLLM` that answers the parse task with the search filters stored in `cast.json` and the fit task with yes for every person it is asked about. Any other task raises, so an unexpected model call shows up as an error and never as a cost.
- **Internet.** It passes `http=None`, so the cities, link and lookup steps skip themselves. Only the map tiles load from the internet, in the browser.

It builds its `Settings` directly, with no keys from the Keychain, and runs on port 8766 with `LIONET_VAR` pointing at `demo/var/`, which `.gitignore` excludes.

## The fake data

`demo/cast.json` holds the searches and the people. Each search has its question, the filters the fake parse returns and its hits in rank order. Each person has a name, a role, an employer, a city with coordinates, a Flemish university and a topic. Every fact quotes a made-up profile page on example.org. The names and employers are invented. The universities are real Flemish ones (KU Leuven, Ghent University, University of Antwerp, UHasselt), because the tie check recognises them. Each person carries an identifier of scheme `import` (`demo:<slug>`), the one scheme no tie, cut or link rule reads.

`demo/seed.py` builds `demo/var/lionet.sqlite3` from scratch:

1. Migrate an empty database.
2. Load the org facts from the recorded responses in `tests/fixtures/http`, the way the tests do, so the tie check knows which universities are Flemish.
3. Write each person, source and claim through the `Store`, dated before any add, so nobody shows "new facts".
4. Add the network people through `network.add`, with dates spread over the past months.
5. Run the two past searches through the worker with their filters given, then backdate them, so the home page lists them with real counts.

The cast has 24 people in the network across US and Belgian cities, and 12 search hits: 3 already in the network and 9 new.

## Recording and editing

`demo/scenes.mjs` reads the question from `cast.json` and plays the shots of `demo/script.md`. The app-demo skill's `record.mjs` runs it in Chromium through Playwright 1.63.0 (Chromium build 1243, already in `~/Library/Caches/ms-playwright`). It captures frames through Chrome DevTools at 2× pixel density and logs every click and pointer move with its time.

The skill's `encode.mjs` turns the frames into `demo/out/lionet-demo.mp4`:

- It draws the pointer and a ripple on each click from the logged moves, using `sharp`.
- It shortens the waits the scene script marked, for example the search to about a second and typing to 2× speed.
- It writes the MP4 with the Homebrew ffmpeg.

The skill's `inspect.mjs` then checks every shot of `demo/script.md` is in the take and writes a contact sheet.

`demo/run.sh` has three commands: `up` (run the demo test, seed and start the server), `record` (check the script, record, encode and inspect) and `down`.

## Motion

The first take moved everything at one speed in straight lines, and its frames were 1× upscaled. The second take follows these rules:

- **Pointer.** Each move speeds up, cruises and slows down (ease-in-out cubic) along a slight arc. Its duration grows with distance, from 0.3s for a short hop to 0.85s across the screen. The recorder logs each path, and the encoder redraws the same curve.
- **Scrolling.** The page scrolls to a target, such as the next section heading, in one eased motion that the recorder animates in the page. No wheel steps.
- **Camera.** The encoder crops and zooms the frame along eased keyframes: in on the search box while the question is typed, out for the results, in on the person's header while they are added, out for the map.
- **Map.** The recorder drives the map itself: an eased zoom from the US into Boston street level, a fly-over to Flanders at city level, and a final fit that shows the whole network. A warm-up pass before recording loads the map tiles, so nothing loads mid-flight.
- **Pacing.** Holds last 0.5s to 1s. The search wait runs at 4×, typing at 1.6×, and the speed eases in and out over 0.25s instead of jumping.
- **Resolution.** Chrome starts with `--force-device-scale-factor=2`, so frames are 2880×1800. The output is 1920×1200, which keeps full detail down to a 1.5× camera zoom.

## Who owns what

| Responsibility | Owner |
|---|---|
| The searches, their filters and hits, the people and their facts | `demo/cast.json` |
| Building the demo database from the cast | `demo/seed.py` |
| Swapping the lanes, the model and the internet for the demo | `demo/serve.py` |
| Checking the fake search still runs on the current pipeline | `tests/test_demo.py` |
| Starting, recording and stopping in order | `demo/run.sh` |
| The shots, their order and lengths | `demo/script.md` |
| What happens on screen, and when | `demo/scenes.mjs` |
| Recording, the pointer, the retiming and the MP4 | the app-demo skill |

## Inputs to handle

- **A second recording.** `up` deletes `demo/var/` and seeds it again, so the person added in the last take is new again.
- **Port 8766 already taken.** `up` fails with a message naming the port, and nothing gets recorded against an old server.
- **A pipeline change on main that breaks the fake search.** `tests/test_demo.py` seeds the demo database, runs the fake search and checks that no step errored, both sections hold the expected counts, and the fit step said yes for every new hit. `up` runs it first, because the branch is not merged and CI never sees it.
- **A model call the demo did not plan for.** The demo model raises, the step records an error, and the test fails on it.
- **A question typed differently from the cast.** The fake lanes return nobody for it, and the parse answer raises. The scene script types the question from `cast.json`, so only a hand-typed search hits this.

## How to tell it is done

`tests/test_demo.py` passes. The recorded MP4 plays all nine shots with a visible pointer, and I open it and watch it to the last frame.

## Not doing

- Title cards and end cards.
- GIF and WebM outputs.
- A fixed clock. Dates on screen ("Added 3 Dec 2026") follow the real date.
- Merging the branch into main.
