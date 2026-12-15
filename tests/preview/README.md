# People search tests

## Lionet

From the repository root, run the Python tests with the project's Python 3.13 dependencies.

```sh
uv run --frozen python -m unittest -v tests.test_search_regressions
```

These tests create temporary SQLite databases, run the search worker, and check the staff API, rendered cards, contact exports, rankings, and cost records. All contacts are synthetic. The network and model calls use fixtures.

Two expected failures document name-only retrieval in the seed lane. Each person has a display name and a topic claim that omits the name. The first test expects the full name to rank first. The second expects both first-name matches and excludes a longer name. When either starts passing, unittest reports an unexpected success. Remove its decorator after confirming the fix.

## React preview

The cost and scoring checks run independently with Node 24 or newer.

```sh
node --test tests/preview/score.test.mjs
```

Install the React app dependencies in crate/ first. Set LIONET_PREVIEW_DIR only when testing a different checkout.

```sh
npm ci --prefix crate
node --test crate/tests/*.test.mjs tests/preview/*.test.mjs
```

The regression suite covers history, filtering, rank retention, coauthor checks, source attribution, interrupted streams, and profile refreshes. The verification suite enforces identity, exact contact values, and usable citation URLs. Each failed assertion identifies the rejected or incorrectly accepted field.

## Optional paid discovery check

The offline commands above run without credentials. The live runner reads a JSON array of one to three cases from standard input. Supply OPENROUTER_API_KEY through the server environment and keep cases and output files private.

```sh
node tests/preview/live.mjs < "$PRIVATE_CASES"
```

Each case has query, expected (a full name), optional maxRank (default 10), and optional roster (an array of all expected names). Only query is sent to the preview's streaming discovery handler. It runs without a staff session, database writes, or automatic follow-up checks. The runner requests up to two web tool uses per call and leaves output length to the provider. One tool call can generate multiple search phrases.

Each output row includes elapsed seconds, reported dollars, cumulative cost, rank, count, citation presence, and roster coverage. Citation presence checks for a parseable HTTP(S) URL and an excerpt. Assess factual support separately. A missing target, rank miss, missing citation, duplicate name, missing search activity, or roster mismatch fails the run.

The client reserves $1.50 before each call against a $2 per-process budget, stops on missing usage, and never retries. Provider billing arrives after each response. Use a spending-limited key for an enforced account ceiling.
