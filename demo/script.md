# Demo script: lionet_demo

## Goal

A researcher or recruiter who has not seen Lionet watches one search from question to result and believes they can find new experts with a verified tie to Flanders and add them to their own network in under a minute.

## Length

49

## Shots

| ID | Seconds | On screen | Action | Proves |
|----|---------|-----------|--------|--------|
| S1 | 1 | Home page with recent searches, the network list and the map | The pointer rests while the page loads | Lionet starts from a network the user already has |
| S2 | 4 | The search box, framed close | The pointer clicks the box, the question is typed, then Search is clicked | A plain-language question is the whole input |
| S3 | 3 | The progress screen while people come in, then the full results | Nothing is clicked; the wait plays at 4x | The search runs by itself and fills in the list |
| S4 | 4 | The results list, "In your network" first, then "New" | The pointer moves in and the list scrolls to the new people | Known people and new people are kept apart |
| S5 | 4 | A new person's page with the reason for this search and their facts, framed close | The person is opened, then Add is clicked | Each person comes with the reason they match, and one click adds them |
| S6 | 2 | The Network page with the new person | The Network link in the top bar is clicked | The added person is now in the network |
| S7 | 12 | The network map over the East Coast, then a person's card | The cluster is clicked twice, the map scrolls in on Boston, the new person's dot is hovered for its label and clicked | The map shows where people are and opens a card from a dot |
| S8 | 8 | The map over Flanders, then a card | The map flies to Flanders, the Leuven dot is hovered and clicked | The network reaches into Belgium |
| S9 | 11 | The whole network on the map and in the list | The map fits all people and the list scrolls down and back up | The network is one map and one list |


## Data

- A demo database built from the invented people in `demo/cast.json`, rebuilt before every take, in `demo/var/` and never the app's real data.
- Two fake search lanes in `demo/serve.py` return the cast's hits in two steps. A canned model answers the parse and fit steps. Any other model call raises an error.
- Calls that cost money or touch a real account: none. The server has no keys and no internet client. Only map tiles load from the internet, in the browser.

## Never on screen

Real people's names or data, API keys, the Keychain, deployment details and the demo server's address beyond 127.0.0.1.

## Output

1920x1200 MP4, no title cards, no music, no voiceover.
