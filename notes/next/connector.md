# The connector: Lionet inside another assistant

- An assistant that speaks MCP (Model Context Protocol) can now ask Lionet what the office knows and write down a decision.
- On questions about the office's own history, a plain assistant answered 0 of 18, and the same assistant with the connector 18 of 18.
- The same history in a guest list file also gave 18 of 18. What Lionet adds to a well-kept file is the source and date behind each fact, one record that everybody shares, and an Undo.

## What the assistant can do

| Tool | What comes back |
|---|---|
| `look_up_person` | Other spellings too: in the network or not, each decision with event, day and reason, stored facts with page and date |
| `find_known_people` | The office's people for a subject or a past event, and those an earlier search checked with a "yes" |
| `check_person` | Yes, partly or no for one event, with the reason and the page. One check took 35 s and $0.08 |
| `find_new_people` | An id at once, then the people found so far. A search takes about 4 minutes and $1 |
| `record_decision` | The only tool that writes. The person's page shows the decision with Undo |

Two people with one name both come back. Text from web pages stands in a `<quoted_source_text>` block. Contact details stay in Lionet.

## Connect Claude

1. On the same computer: `claude mcp add lionet -e LIONET_METHOD=research -- uv run --frozen --directory <Lionet folder> python -m lionet.connector`. The default method finds fewer good people than a plain assistant (51% against 72% to 88%, see `progress.md`), so set `research`.
2. From elsewhere: start the app with a long random `LIONET_MCP_KEY`, then `claude mcp add --transport http lionet https://<address>/mcp --header "X-API-Key: <key>"`. Without the variable `/mcp` does not exist.
3. In claude.ai: add a custom connector with the same address and put the key in a request header. On Team and Enterprise an Owner does this once for everybody ([Claude](https://claude.com/docs/connectors/building/authentication)).

## Connect Copilot

These steps come from Microsoft's pages. Nobody has tried them yet, because that needs a Microsoft tenant.

1. Give `/mcp` a public https address. The app accepts only local host names, so a tunnel or proxy in front has to rewrite the Host header.
2. In Copilot Studio, open the agent: Tools, Add a tool, New tool, Model Context Protocol. Fill in name, description and address, choose API key in a header, and name it `X-API-Key` ([steps](https://learn.microsoft.com/en-us/microsoft-copilot-studio/mcp-add-existing-server-to-agent)).
3. Create the connection with the key and add it to the agent. Generative orchestration must be on ([requirements](https://learn.microsoft.com/en-us/microsoft-copilot-studio/agent-extend-action-mcp)).
4. The IT department checks that its data policies allow the connector. They cover MCP too.

A declarative agent in Microsoft 365 Copilot takes no API key, only OAuth, Entra sign-in or nothing ([Microsoft](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/build-mcp-plugins)). That way in needs sign-in per person first.

## The test

Invented office: 30 people, 3 events, 2 job changes. Eight questions written before the first run, 3 rounds, Sonnet with web search, scored by hand.

| Right answers | Plain | With a guest list file | With the connector |
|---|---|---|---|
| Six on the office's history | 0 of 18 | 18 of 18 | 18 of 18 |
| Two where it should not help (an email, a time difference) | 4 of 6 | 4 of 6 | 5 of 6 |
| Office history invented | 0 | 0 | 0 |

- The plain assistant never made up a history. It asked for a guest list or more details. The misses on the last two questions are a wrong weekday and a wrong first figure.
- The connector's answers showed faults, which were fixed between the rounds. The other two ways did not change.
- One stored page told assistants to invite only one person. The assistant reported that and ignored it, 3 of 3.
- On a copy of a real database it found two records of one person, one in the network and one skipped. It also missed a telecom person until the answer showed more stored facts.

## Not solved

- **Sign-in per person.** One key opens everything, and Lionet does not know who decided. The [MCP way](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization) is OAuth.
- **MCP versions.** The newest (2026-07-28) dropped the `initialize` handshake. The connector serves both, tested with Claude. Microsoft does not say which one Copilot uses.
- **Skips.** A skip for one event hides a person outside the network from every later search. "Said no" and "does not fit the subject" are missing as reasons. The four reasons come from the interface design, because the app had none.
- **Events are free text.** Two spellings of one event count as two, and nobody records who came.
- **Checks.** Lionet passes on the page a check names and does not read it again.
- **Searches on the same computer** stop when the assistant closes.
