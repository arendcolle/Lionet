# 5. One at a time

The screen shows one thing that needs you now: a question, a person, the list for the head, a letter or an answer.
Warnings stand under the name. On a wide screen the others who are ready for the same place stand at the right.
When someone sends regrets, a red line goes through the name and the next checked person is already there with the reason.

## Try this first

Start the server from the repository root with `python3 -m http.server 8795 --directory design`, then open `http://localhost:8795/5-one/`.

1. Take the example occasion, answer the two other questions and invite or pass over a few people. Tap "Everyone" at the top right at any time to see the whole list.
2. Invite until the twelve places are full. Print the list, tap a name the head does not want, and give the reason. The next person for that place comes up. The letters come after the head has approved every name.
3. Tap "a week later" in the prototype line at the foot. The open places are filled, the letters go out and the first answers are due. Tap "Sent regrets".
4. Tap "the day after", say who came and print the guest list.

Keys: I invite, N not this time, L later, Z take back, E everyone.

Other states: `?done` skips the search, `?fast` shortens it, `?data=panel.json` has forty places, and `?show=` takes `empty`, `missing`, `refused` or `error`.

## What comes from the app's data and what is only drawn

- **From the shared files.** The people, reasons, facts, sources, remarks and past events. The order of the people follows the shared data too.
- **Written by hand.** The two personal sentences in each of the thirty letters. `letters.js` lists the stored facts that each one uses, and none uses an unconfirmed fact. In the app a model would have to write them and a check would have to compare them with the facts.
- **Works here.** Every decision is kept in the browser, survives a reload and can be taken back one by one. `node design/5-one/check.mjs` checks the order of the tasks, the head's answer and the warnings.
- **Only drawn.** The head answers on paper or aloud, and you type the answer in. "Open in my mail" opens a draft and sends nothing. "Look further" waits and finds nobody new. The dates move only through the prototype line. The search always answers the dinner on ports, whatever you type.
- **Missing.** You cannot change how many places each kind of guest gets. There is no message for a source that is down.

## What I would not keep

- The numbers 1 to 4 beside the reasons for "Not this time". They help only someone who uses the keyboard all day.
- The pause after every eight people at a large event. Try it with a real list of forty before building it.
- Choosing on a phone one person at a time. Comparing there means opening "Everyone" and scrolling. The design is strongest once the letters are out.
- The replacement after regrets without the head. The screen says that the head has not seen the name, but does not stop the letter.
