// Every word and every row on the screen, made from the model that app.js hands over.
import { ANSWERS, day, get, nameOf, needsYou, ROLES, SENT, write } from "./rows.js";

class Safe extends String {}
const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const part = (v) => (v instanceof Safe ? v : Array.isArray(v) ? v.map(part).join("") : v === null || v === undefined || v === false ? "" : escape(v));
export const html = (texts, ...values) => new Safe(texts.reduce((all, t, i) => all + t + (i < values.length ? part(values[i]) : ""), ""));

const NUMBERS = "no one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ");
const num = (n) => NUMBERS[n] || String(n);
const big = (s) => s[0].toUpperCase() + s.slice(1);
const some = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
const list = (items) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
const rowsNamed = (ns) => `${ns.length === 1 ? "Row" : "Rows"} ${list(ns)}`;
const staysOut = (ns) => (!ns.length ? "" : `${ns.length > 8 ? big(some(ns.length, "row")) : rowsNamed(ns)} ${ns.length === 1 ? "stays" : "stay"} out.`);
const clock = (t) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const mac = /Mac|iPhone|iPad/.test(navigator.platform);

const STATES = { right: "Right", fixed: "Fixed", changed: "Changed", left: "Left", died: "Died", duplicate: "Twice", "not found": "Not found", found: "Found", "not checked": "Not checked", new: "New" };
const ACTS = { take: "taken", keep: "yours kept", off: "taken off", person: "the person", job: "the job", both: "both", else: "taken off", later: "later", added: "added" };
const SURE = { confirmed: "Confirmed", "one source": "One source", "not confirmed": "Not confirmed" };

const arrow = (way = "") => html`<svg class="arrow ${way}" viewBox="0 0 64 64" aria-hidden="true"><path d="M4 32H54M31 8L55 32L31 56"/></svg>`;
// Enter always presses the main button, and it says so.
const button = (act, label, { press, main, look = "", value } = {}) =>
  html`<button type="button" class="b ${look}" data-do="${act}"${press && html` data-press="${press}" aria-keyshortcuts="${press}"`}${main && html` data-main aria-describedby="why"`}${value !== undefined && html` data-value="${value}"`}><span>${label}</span><span class="keys">${(main || look === "plate-b") && html`<kbd class="enter">Enter</kbd>`}${press && html`<kbd>${press === "Escape" ? "Esc" : press}</kbd>`}</span></button>`;
const link = (s) => html`<a href="${s.url}" target="_blank" rel="noreferrer">${s.name}</a>, <span class="keep">${day(s.date)}</span>`;
const quoted = (quote, source) => source && html`<p class="source">${quote && html`<q>${quote}</q> `}<cite>${link(source)}</cite></p>`;

// The sign at the top

export function sign(m) {
  const { S } = m;
  const make = (plate, sentence, more, buttons, extra) => ({ sentence, html: html`
    <div class="plate">${plate}</div>
    <div class="say"><h1>${sentence}</h1>${more && html`<p>${more}</p>`}${extra}</div>
    <div class="do"><p class="brand">Lionet</p>${buttons}</div>` });
  const count = (n, of) => html`<b>${n}</b><span>of ${of}</span>`;

  if (S.stage === "paste") {
    if (m.said === "forgot") return make(arrow("down"), "Nothing of your list is left here.", "Paste another one when you have it.");
    if (m.said === "nothing") return make(arrow("down"), "There was no list in that.", "Select the rows in Excel, copy them, and paste here again.");
    if (m.said === "workbook") return make(arrow("down"), "That is an Excel file. I read copied rows.", "Open it, select the rows, copy them, and paste them here.");
    return make(arrow("down"), "Paste your guest list here.", "Select the rows in Excel and copy them first. Gaps and mess are fine.");
  }
  if (S.stage === "jobs") {
    return make(arrow("down"), "Type jobs or companies, one per line.", "I look up who holds the job today, or whom to ask at the company.",
      [button("lookUp", m.typed ? `Look up ${some(m.typed, "line")}` : "Look up", { look: "white" }), !m.typed && button("jobsExample", "Use three examples", { look: "line" }), button("restart", "Back", { look: "line" })]);
  }
  if (S.stage === "read") {
    const leaves = SENT.filter((r) => m.list.roles.includes(r)).map((r) => ROLES[r].toLowerCase());
    const stays = m.list.roles.filter((r) => !SENT.includes(r) && !["ours", "other"].includes(r)).map((r) => `${ROLES[r].toLowerCase()}${r === "mail" ? "es" : "s"}`);
    return make(html`<b>${m.guests.length}</b><span>${m.guests.length === 1 ? "row" : "rows"}</span>`, m.named ? "Did I read the columns right?" : "Which column holds the names?",
      m.named ? `I send ${list(leaves)}. ${stays.length ? `${big(list(stays))} stay in this window.` : "The rest stays in this window."}` : "Choose Name above that column. Then I can check the rows.",
      [m.named && button("check", `Check ${m.guests.length} ${m.guests.length === 1 ? "row" : "rows"}`, { look: "white", main: true }), button("restart", "Start again", { look: "line" })]);
  }
  if (S.stage === "back") {
    const out = m.lines.filter((l) => l.off).map((l) => l.n);
    const width = m.shown.length;
    return make(arrow(), S.copied === "by hand" ? `Press ${mac ? "Cmd" : "Ctrl"}+C now, then paste in Excel.` : "Copied. Now paste it in Excel.",
      `${big(some(m.goes, "row"))}: your ${some(width, "column")} in your order, and three more. ${staysOut(out)}`,
      [button("copy", "Copy again", { look: "white" }), button("rows", "Back to the rows", { look: "line" })]);
  }
  if (m.foreign) return make(arrow(), "This prototype checks only the example list.", `In yours I looked only for people who are on it twice. I found ${m.twins ? some(m.twins, "row") : "nobody"}.`,
    [button("example", "Use the example list", { look: "white" }), button("copy", "Copy for Excel", { look: "line" })]);
  const left = m.needs.filter((r) => !m.decided.has(`r${r.n}`));
  if (S.gaps && (m.running || !left.length)) return gapSign(m, make, count);

  // Sixteen numbers fit on one line, so a longer list shows the ones around the open row.
  const from = Math.max(0, Math.min(m.needs.findIndex((r) => `r${r.n}` === m.open) - 7, m.needs.length - 16));
  const strip = html`<ol class="strip" aria-label="Rows that need you">${m.needs.slice(from, from + 16).map((r) => {
    const key = `r${r.n}`;
    const act = m.decided.get(key) || (m.later.has(key) && "later");
    return html`<li><button type="button" data-do="open" data-key="${key}" class="${act ? act === "later" ? "later" : "done" : ""}"${m.open === key && html` aria-current="true"`} aria-label="Row ${r.n}, ${STATES[r.check.state].toLowerCase()}${act && `, ${ACTS[act]}`}">${r.n}</button></li>`;
  })}</ol>`;
  if (m.stopped) return make(count(m.count, m.guests.length), `${m.rest.length === 1 ? `Row ${m.rest[0]} is` : `Rows ${m.rest[0]} to ${m.rest.at(-1)} are`} not checked.`, "The rest is safe.", button("rest", "Check the rest", { look: "white" }), strip);
  if (m.running) {
    return make(count(m.count, m.guests.length), m.open ? `${big(some(m.needs.length, "row"))} ${m.needs.length === 1 ? "needs" : "need"} you so far.` : m.count ? "Nothing needs you yet." : `Checking ${m.guests.length} rows.`,
      m.open ? "I read the rest while you decide." : "I stop at the first row that needs you.", null, strip);
  }
  if (!m.needs.length) return make(arrow(), "Every row is right.", "Nothing needs you.", finals(m));
  const out = m.lines.filter((l) => l.off).map((l) => l.n);
  if (!left.length) {
    return make(arrow(), m.needs.length === 1 ? "That was the only one." : `All ${num(m.needs.length)} are done.`,
      `${big(some(m.goes, "row"))} ${m.goes === 1 ? "goes" : "go"} back to Excel. ${staysOut(out)}`, finals(m), strip);
  }
  const at = m.needs.findIndex((r) => `r${r.n}` === m.open);
  if (at < 0) return make(count(m.needs.length - left.length, m.needs.length), `${big(some(left.length, "row"))} ${left.length === 1 ? "waits" : "wait"} for you.`, "The others are done.", [button("open", `Go to row ${left[0].n}`, { look: "white", value: `r${left[0].n}` }), button("copy", "Copy for Excel", { look: "line" })], strip);
  const right = m.guests.filter((r) => r.check.state === "right").length;
  return make(count(at + 1, m.needs.length), `${big(some(m.needs.length, "row"))} ${m.needs.length === 1 ? "needs" : "need"} you.`, html`${right ? `${big(some(right, "row"))} ${right === 1 ? "is" : "are"} right.` : "Take what I found, or leave the row as it is."}<span class="only-wide"> Enter never takes anybody off.</span>`, m.fixes > 1 && button("all", `Take all ${m.fixes} fixes`, { press: "A", look: "line" }), strip);
}

const finals = (m) => [button("copy", "Copy for Excel", { look: "white", main: true }), !m.list.asked && !m.S.gaps && button("gaps", "Find people for the gaps", { look: "line" })];

function gapSign(m, make, count) {
  const g = m.S.gaps;
  if (!g.asked) return make(arrow("down"), "What is the event?", "One line is enough. I look only for the places your list leaves empty.", button("noGaps", "Not now", { look: "line" }));
  const empty = m.places - m.filled;
  const plate = count(m.filled, m.places);
  const kinds = html`<p class="kinds">${m.kinds.filter((k) => k.need > 0).map((k) => html`<span>${k.label} <b>${Math.min(k.count, k.have.length) + k.invited} of ${k.count}</b></span>`)}</p>`;
  if (m.running) return make(plate, `${big(some(empty, "place"))} ${empty === 1 ? "is" : "are"} empty.`, null, null, kinds);
  if (!empty) return make(plate, `${big(num(m.places))} places, ${num(m.places)} names.`, `Print has these ${num(m.places)}. Excel gets all ${num(m.goes)} rows, with the ${num(m.places)} marked.`, finals(m));
  if (m.waiting) return make(plate, `${big(some(empty, "place"))} ${empty === 1 ? "is" : "are"} empty.`, `${big(some(m.waiting, "name"))} ${m.waiting === 1 ? "waits" : "wait"} for you.`, null, kinds);
  return make(plate, `${big(some(empty, "place"))} ${empty === 1 ? "stays" : "stay"} empty.`, "I found nobody else I would put there.", finals(m), kinds);
}

// The sheet

const WIDTHS = { name: 218, first: 110, last: 150, title: 108, job: 180, organisation: 265, city: 118, mail: 218, phone: 130, remark: 163, other: 130 };
const letter = (i) => String.fromCharCode(65 + i);

export function sheet(m) {
  if (m.S.stage === "paste") return pasteSheet(m);
  if (m.S.stage === "jobs") return jobsSheet(m);
  if (m.S.stage === "read") return readSheet(m);
  if (m.S.stage === "back") return backSheet(m);
  return checkSheet(m);
}

const cols = (widths) => {
  const sum = widths.reduce((a, b) => a + b, 0);
  return html`<colgroup><col class="c-no"><col class="c-state">${widths.map((w) => html`<col style="width:calc((var(--wide) - var(--no) - var(--state)) * ${(w / sum).toFixed(4)})">`)}</colgroup>`;
};
const letters = (n) => html`<thead class="letters"><tr><th></th><th></th>${Array.from({ length: n }, (_, i) => html`<th>${letter(i)}</th>`)}</tr></thead>`;
const emptyRows = (from, n, columns) => Array.from({ length: n }, (_, i) => ({ key: `e${from + i}`, html: html`<tbody class="empty" data-key="e${from + i}"><tr><th scope="row">${from + i}</th><td></td>${Array.from({ length: columns }, () => html`<td></td>`)}</tr></tbody>` }));

function pasteSheet(m) {
  const row = (n, inside, look = "") => ({ key: `p${n}`, html: html`<tbody class="${look}" data-key="p${n}"><tr><th scope="row">${n}</th><td></td><td colspan="6">${inside}</td></tr></tbody>` });
  return {
    head: html`${cols([1, 1, 1, 1, 1, 1])}${letters(6)}`,
    bodies: [
      row(2, html`<textarea id="cell" rows="1" aria-label="Your guest list" placeholder="${m.touch ? "Tap here and choose Paste" : `Press ${mac ? "Cmd" : "Ctrl"}+V`}" autocomplete="off" spellcheck="false"></textarea>`, "open paste"),
      ...emptyRows(3, 1, 6),
      row(4, html`<button type="button" class="offer" data-do="example">Use the example list</button><span>Twenty rows. Eleven have something wrong.</span>`, "offers"),
      row(5, html`<button type="button" class="offer" data-do="choose">Choose a CSV file</button><span>Or drop it on this sheet.</span>`, "offers"),
      row(6, html`<button type="button" class="offer" data-do="jobs">I have no list</button><span>Type jobs or companies. I look up who is there.</span>`, "offers"),
      ...emptyRows(7, m.fill, 6),
    ],
  };
}

function jobsSheet(m) {
  return { head: html`${cols([1])}${letters(1)}`, bodies: emptyRows(2, m.fill + 5, 1), over: html`<textarea id="jobs" aria-label="Jobs or companies, one per line" spellcheck="false" wrap="off"></textarea>` };
}

function readSheet(m) {
  const { roles, rows } = m.list;
  const pick = (i) => html`<select data-col="${i}" aria-label="Column ${letter(i)}">${Object.entries(ROLES).map(([r, label]) => html`<option value="${r}"${r === roles[i] && html` selected`}>${label}</option>`)}</select><span class="way">${SENT.includes(roles[i]) ? html`${arrow("up")}sent` : "stays here"}</span>`;
  const shown = m.shown;
  const head = rows.find((r) => r.kind === "header");
  const toggle = html`<button type="button" class="toggle" data-do="header"><b>${head ? "Heading" : "Guest"}</b><small>${head ? "No, a guest" : "No, a heading"}</small></button>`;
  const first = rows.find((r) => r.kind === "header" || r.kind === "guest");
  return {
    head: html`${cols(shown.map((i) => WIDTHS[roles[i]]))}<thead class="guess"><tr><th></th><th></th>${shown.map((i) => html`<th class="${SENT.includes(roles[i]) ? "goes" : "stays"}">${pick(i)}</th>`)}</tr></thead>`,
    bodies: rows.map((r) => ({ key: `r${r.n}`, html: html`<tbody class="${r.kind} read" data-key="r${r.n}"><tr><th scope="row">${r.n}</th><td class="state">${r === first ? toggle : r.kind === "above" ? html`<span>Above</span>` : ""}</td>${shown.map((i) => html`<td class="v-${roles[i]}">${cell(r.cells[i], roles[i])}</td>`)}</tr></tbody>` })),
    columns: html`<ol class="columns">${shown.map((i) => html`<li class="${SENT.includes(roles[i]) ? "goes" : "stays"}"><b>${letter(i)}</b><div>${pick(i)}<p>${m.guests.map((r) => r.cells[i].trim()).filter(Boolean).slice(0, 3).join(", ")}</p></div></li>`)}</ol>`,
  };
}

const cell = (text, role) => (role === "mail" ? text.split(/(?<=[@.])/).map((t) => html`${t}<wbr>`) : text);

function cells(m, l) {
  const { roles } = m.list;
  return m.shown.map((i) => {
    const now = l.cells[i];
    const was = l.raw ? l.raw[i] : now;
    const kind = `v-${roles[i]}`;
    if (l.off) return html`<td class="${kind}">${was.trim() && html`<del>${cell(was, roles[i])}</del>`}</td>`;
    if (now === was) return html`<td class="${kind}">${cell(now, roles[i])}</td>`;
    if (was.trim() && now.startsWith(was.trim())) return html`<td class="${kind}">${was.trim()}<ins>${now.slice(was.trim().length)}</ins></td>`;
    return html`<td class="${kind} new">${was.trim() && html`<del>${cell(was, roles[i])}</del>`}${now && html`<ins>${cell(now, roles[i])}</ins>`}</td>`;
  });
}

function checkSheet(m) {
  const { roles } = m.list;
  const head = m.list.rows.find((r) => r.kind === "header");
  const span = m.shown.length + 2;
  const bodies = m.lines.filter((l) => !l.key.startsWith("new-") || l.after).map((l) => ({ key: l.key, html: listRow(m, l, span) }));
  const right = m.lines.filter((l) => l.kind === "guest" && l.state === "right" && !l.place && m.reached.has(l.key));
  if (m.lines[0].n === 2) bodies.unshift({ key: "r1", html: html`<tbody class="header" data-key="r1"><tr><th scope="row">1</th><td class="state"><span>Heading</span></td><td colspan="${span - 2}">You did not copy this row.</td></tr></tbody>` });
  if (right.length) bodies.push({ key: "rights", html: html`<tbody class="rights" data-key="rights"><tr><td colspan="${span}"><button type="button" data-do="rights" aria-expanded="${m.rights}">${big(some(right.length, m.S.gaps?.asked ? "other row" : "row"))} ${right.length === 1 ? "is" : "are"} right.<span>${m.rights ? "Hide" : "Show"} ${right.length === 1 ? "it" : "them"}</span></button></td></tr></tbody>` });
  if (m.S.gaps) bodies.push(...gapRows(m, span));
  return {
    head: html`${cols(m.shown.map((i) => (m.list.asked && roles[i] === "other" ? 250 : WIDTHS[roles[i]])))}<thead class="names"><tr><th></th><th></th>${m.shown.map((i) => html`<th><i>${letter(i)}</i> ${roles[i] === "other" ? head?.cells[i] : ROLES[roles[i]]}</th>`)}</tr></thead>`,
    bodies,
  };
}

function listRow(m, l, span) {
  const row = m.row.get(l.key);
  if (l.kind !== "guest") return html`<tbody class="${l.kind}" data-key="${l.key}"><tr><th scope="row">${l.n}</th><td class="state"><span>${l.kind === "header" ? "Heading" : ""}</span></td>${m.shown.map((i) => html`<td>${l.cells[i]}</td>`)}</tr></tbody>`;
  const reached = l.added || m.reached.has(l.key);
  const open = m.open === l.key;
  const later = !l.act && m.later.has(l.key);
  const needs = reached && !l.added && needsYou(row) && !l.act;
  const word = l.place ? ANSWERS[l.place] : reached ? STATES[l.state] : l.key === m.reading ? "Reading" : m.stopped ? "Not checked" : "";
  const small = l.place ? l.place === "invite" && "no answer yet" : l.act === "take" && l.state === "duplicate" ? `now in row ${row.check.twin}` : l.act ? ACTS[l.act] : later ? "later" : "";
  const look = [needs ? "needs" : l.place ? (l.place === "regrets" ? "sorry" : "done") : reached && l.state === "right" ? "right" : l.act ? (m.S.gaps?.asked ? "sorry" : "done") : "wait", l.off && "off", l.added && "added", open && "open", open && needs && l.state === "died" && "quiet", open && !needs && "plain"].filter(Boolean).join(" ");
  return html`<tbody class="${look}" data-key="${l.key}"${reached && html` data-row`}>
    <tr class="top"><th scope="row">${l.n}</th>
    <td class="state">${reached ? html`<button type="button" data-do="open" data-key="${l.key}" aria-expanded="${open}"><b>${word}</b>${small && html`<small>${small}</small>`}</button>` : html`<span>${word}</span>`}</td>
    ${cells(m, l)}<td class="short">${reached && short(m, l, row)}</td></tr>
    ${open && html`<tr class="more"><td colspan="${span}">${needs ? ask(m, row) : told(m, l)}</td></tr>`}</tbody>`;
}

// What a phone shows of a closed row
function short(m, l, row) {
  const name = l.added ? l.person.name : nameOf(m.list, row) || row.cells[0];
  if (l.added) return html`<strong>${name}</strong><span>${l.person.role}, ${l.person.org}</span>`;
  const c = row.check;
  const plain = ["died", "not found", "right", "not checked", "duplicate", "found"].includes(l.state) || l.act === "keep";
  const now = l.act === "job" ? l.person?.name || c.other.person.name : c.now;
  return html`<strong>${l.off ? html`<del>${name}</del>` : name}</strong><span>${l.state === "found" && !l.act ? "" : plain ? (l.act === "keep" ? "As you had it" : first(c.because)) : html`${(l.act === "job" ? name : c.before) && html`<del>${l.act === "job" ? name : c.before}</del> `}${arrow()} ${now}`}</span>`;
}

const first = (text) => text.split(/(?<=\.)\s/)[0];

function ask(m, row) {
  const c = row.check;
  if (c.state === "died") return death(m, row);
  if (c.state === "changed" && c.other?.sameFirm) return fork(m, row);
  const mail = c.field === "organisation" && c.before && get(m.list, row, "mail");
  const remark = get(m.list, row, "remark");
  const twin = c.twin && m.list.rows.find((r) => r.n === c.twin);
  const say = {
    fixed: [["take", "Take it"], ["keep", "Keep mine", "K"]],
    changed: [["take", "Take it"], ["keep", "Keep mine", "K"]],
    found: [["take", "Take it"], ["keep", "Leave it open", "K"]],
    duplicate: [["take", `Take off row ${row.n}`, "T"], ["keep", "Keep both rows", "K"]],
    left: [["off", "Take off the list", "T"], ["keep", "Keep as it is", "K"]],
    "not found": [["keep", "Keep as it is", "K"], ["off", "Take off the list", "T"]],
  }[c.state];
  // Enter takes what was found. Where that would take somebody off, or nothing was found, it leaves the row for later.
  const takes = !say[0][2];
  const found = c.state !== "not found" && c.before !== c.now;
  const old = c.state !== "found" && (c.before ? html`<del>${c.before}</del>` : html`<span class="gap">empty</span>`);
  return html`<div class="ask">
    <p class="field">${found ? ROLES[c.field] : ""}</p>
    <div class="why" id="why">
      ${found ? html`<p class="words">${old} <span class="to">${arrow()}<span class="hidden"> becomes </span><ins>${c.now}</ins></span></p>` : html`<p class="words"><span class="to">${c.because}</span></p>`}
      ${found && html`<p class="reason">${c.because} ${c.sure && html`<b>${SURE[c.sure]}.</b>`}</p>`}
      ${quoted(c.quote, c.source)}
      ${twin && html`<p class="reason small">Row ${twin.n}: ${[nameOf(m.list, twin), get(m.list, twin, "title"), get(m.list, twin, "organisation")].filter(Boolean).join(", ")}.${remark ? html` The remark <q class="typed">${remark}</q> goes there too.` : ""}</p>`}
      ${!c.source && !twin && html`<p class="reason small">No page confirms this row. Ask a colleague before you write a letter.</p>`}
      ${c.state === "left" && c.other && html`<p class="reason small">For this place I would ask ${c.other.person.name}, ${c.other.person.role}, ${c.other.person.org}. ${c.other.row ? html`<b>Already in row ${c.other.row}.</b>` : ""}</p>`}
      ${mail && c.state !== "left" && html`<p class="reason small">The mail address may be an old one. I never see addresses, so check it.</p>`}
    </div>
    <div class="buttons">${say.map(([act, label, press], i) => button(act, label, { press, main: takes && !i, look: takes && !i ? "solid" : "" }))}${button("later", "Later", { press: "L", main: !takes })}</div>
  </div>`;
}

function fork(m, row) {
  const c = row.check;
  const { person, row: there } = c.other;
  const mail = get(m.list, row, "mail");
  const fact = person.facts[0];
  const way = (act, label, press, main, why) => html`<div class="way" data-way="${act}">${button(act, label, { press, main, look: "plate-b" })}${why}</div>`;
  return html`<div class="fork" data-way="person">
    <svg class="road" aria-hidden="true"></svg>
    <p class="question" id="why">${nameOf(m.list, row)} left ${c.before}. <b>Do you want the person or the job?</b></p>
    ${way("person", `The person, at ${c.now}`, "P", true, html`<div class="proof"><p class="reason">${c.because} <b>${SURE[c.sure]}.</b></p>${quoted(c.quote, c.source)}${mail && html`<p class="reason small">The mail address on the row is still the old one.</p>`}</div>`)}
    ${way("job", `The job, now ${person.name}`, "J", false, html`<div class="proof"><p class="reason">${person.role}. <b>${SURE[fact.state]}.</b> ${there ? html`<b>Already in row ${there}.</b>` : ""}</p>${quoted(fact.quote, fact.source)}${mail && html`<p class="reason small">The old mail address goes off the row.</p>`}</div>`)}
    <div class="way both" data-way="both">${button("both", "Both", { press: "B", look: "plate-b" })}<div class="proof side">${button("keep", "Keep mine", { press: "K" })}${button("later", "Later", { press: "L" })}</div></div>
  </div>`;
}

function death(m, row) {
  const c = row.check;
  const other = c.other;
  const firm = other && other.person.org.split(" ")[0];
  return html`<div class="ask">
    <p class="field"></p>
    <div class="why" id="why">
      <p class="died">${first(c.because)}</p>
      ${quoted(c.quote, c.source)}
      ${m.offer && html`<div class="else"><p class="reason"><b>${other.person.name}</b>, ${other.person.role}. <b>${SURE[other.person.facts[0].state]}.</b></p><p class="reason small">${other.person.reason}</p>${quoted(other.person.facts[0].quote, other.person.facts[0].source)}</div>`}
    </div>
    <div class="buttons">${button("off", "Take off the list", { press: "T" })}
      ${other?.sameFirm && !other.row && (m.offer ? button("else", `Take off, and add ${other.person.name}`, { press: "S" }) : button("offer", `Someone else at ${firm}`, { press: "S" }))}${button("later", "Later", { press: "L", main: true })}</div>
  </div>`;
}

// Every guest with a place gets the same buttons, from the list or new
const replies = (place, back) => (place === "regrets"
  ? [button("undoRow", "Take back"), button("close", "Close", { press: "Escape", main: true })]
  : [place === "invite" && button("comes", "Comes", { press: "C", main: true }), button("regrets", "Sent regrets", { press: "R" }), back && button("undoRow", "Take back"), button("close", "Close", { press: "Escape", main: place === "comes" })]);

// A row that was opened to look at, to answer or to take a decision back
function told(m, l) {
  const c = l.added ? { quote: l.person.facts[0].quote, sure: l.person.facts[0].state } : m.row.get(l.key).check;
  return html`<div class="ask"><p class="field"></p><div class="why" id="why"><p class="reason">${l.state === "right" ? c.because : l.note} ${c.sure && !l.off && html`<b>${SURE[c.sure]}.</b>`}</p>${quoted(l.act === "job" ? null : c.quote, l.source)}</div>
    <div class="buttons">${l.place ? replies(l.place, l.place === "comes" || (l.act && !l.added)) : [l.act && !l.added && button("undoRow", "Take back"), button("close", "Close", { press: "Escape", main: true })]}</div></div>`;
}

// New people for the places the list leaves empty

function gapRows(m, span) {
  const g = m.S.gaps;
  const full = (key, look, inside) => ({ key, html: html`<tbody class="${look}" data-key="${key}"><tr><td colspan="${span}">${inside}</td></tr></tbody>` });
  const out = [full("bar", "bar", html`<h2>New</h2>`)];
  if (!g.asked) return [...out, full("event", "event", html`<form data-form="event"><textarea id="event" rows="2" aria-label="The event, in one line">${m.data.event.question}</textarea><button class="b solid"><span>Find people</span><span class="keys"><kbd>Enter</kbd></span></button></form>`)];
  const { event } = m.data;
  out.push(full("event", "event told", html`<p><b>${event.title}.</b> ${event.understood[1].value}. ${m.places} places. ${g.other ? "This prototype knows only this event." : ""}</p><p>${m.onList ? `${big(num(m.onList))} of the people on your list fit, so I look only for the other places.` : "Nobody on your list fits this event, so I look for every place."}</p>`));
  for (const k of m.kinds) {
    if (k.need < 1) continue;
    out.push(full(`k-${k.kind}`, "kind", html`<h3>${k.label}</h3><p>${k.why}</p><p class="have">${k.have.length ? `${k.have.length} of ${k.count} on your list: ${rowsNamed(k.have.map((h) => h.n)).toLowerCase()}` : `${k.count} ${k.count === 1 ? "place" : "places"}, nobody on your list`}</p>`));
    let empty = 0;
    for (const slot of k.slots) {
      slot.chain.forEach((id, i) => out.push({ key: `p-${id}`, html: personRow(m, m.data.person[id], span, m.data.person[slot.chain[i - 1] || slot.of]) }));
      if (!m.current(slot)) empty += 1;
    }
    if (empty) out.push(full(`none-${k.kind}`, "none", html`<span class="plus">+</span><p>${m.running ? `${big(some(empty, "place"))} still empty. I am looking.` : `${big(some(empty, "place"))} ${empty === 1 ? "stays" : "stay"} empty. ${g.further?.includes(k.kind) ? "I looked again and found nobody else." : "I found nobody else I would put there."}`}</p>${!m.running && !g.further?.includes(k.kind) && button("further", "Look further", { look: "small", value: k.kind })}`));
  }
  const refused = m.data.people.filter((p) => p.verdict === "no" && m.arrived.has(p.id));
  if (refused.length) out.push(full("refused", "refused", html`<h3>Looked at, not proposed</h3><ul>${refused.map((p) => html`<li><b>${p.name}</b>, ${p.org}. ${p.reason}</li>`)}</ul>`));
  return out;
}

function personRow(m, p, span, before) {
  const key = `p-${p.id}`;
  const open = m.open === key;
  const act = m.answer.get(key);
  const fact = p.facts[0];
  const values = write(m.list.roles, Array(m.list.roles.length).fill(""), p);
  const gone = act === "no" || act === "regrets";
  const flags = p.flags.filter((f) => f !== "speaks Dutch");
  const buttons = act === "invite" || act === "comes" || act === "regrets"
    ? replies(act, true)
    : act === "no" ? replies("regrets")
      : [button("invite", "Invite", { press: "I", main: true, look: "solid" }), button("no", "Not this time", { press: "N" }), button("later", "Later", { press: "L" })];
  return html`<tbody class="person ${act ? "done" : "needs"} ${gone ? "off" : ""} ${open ? "open" : ""} ${open && act && act !== "later" ? "plain" : ""}" data-key="${key}" data-row>
    <tr class="top"><th scope="row">+</th><td class="state"><button type="button" data-do="open" data-key="${key}" aria-expanded="${open}"><b>${act ? ANSWERS[act] : "New"}</b>${act === "invite" && html`<small>no answer yet</small>`}</button></td>
    ${m.shown.map((i) => html`<td class="v-${m.list.roles[i]}">${gone ? html`<del>${values[i]}</del>` : values[i]}</td>`)}<td class="short"><strong>${gone ? html`<del>${p.name}</del>` : p.name}</strong><span>${p.role}, ${p.org}</span></td></tr>
    ${(!gone || open) && html`<tr class="more"><td colspan="${span}"><div class="ask">
      <p class="field"></p>
      <div class="why"${open && html` id="why"`}>${before && !act && html`<p class="reason small">For the place of ${before.name}.</p>`}<p class="reason lead">${p.reason}</p><p class="reason small">${p.role}, ${p.org}. <b>${SURE[fact.state]}.</b>${p.verdict === "partly" ? " Fits in part." : ""}${p.link && html` ${p.link}`}${flags.map((f) => html` <b>${big(f)}.</b>`)}</p>${quoted(fact.quote, fact.source)}</div>
      <div class="buttons">${open && buttons}</div></div></td></tr>`}</tbody>`;
}

// What Excel gets, shown after copying

function backSheet(m) {
  const { roles } = m.list;
  const head = m.back[0];
  const heading = m.list.rows.findIndex((r) => r.kind === "header");
  const at = heading < 0 ? 2 : 1;
  const [what, source] = [m.shown.length, m.shown.length + 1];
  const widths = [...m.shown.map((i) => ({ mail: 178, remark: 115, organisation: 168, name: 150, title: 86, city: 98 })[roles[i]] || 110), 222, 132, 104];
  const body = (line, i) => ({ key: `b${i}`, html: html`<tbody class="${i === heading ? "header" : ""}" data-key="b${i}"><tr><th scope="row">${at + i}</th>${line.map((c, j) => html`<td class="${j >= what ? `extra ${["x-what", "x-source", "x-day"][j - what]}` : `v-${roles[m.shown[j]]}`}">${j === source && c.includes("http") ? html`${c.slice(0, c.lastIndexOf(", "))}` : j < what ? cell(c, roles[m.shown[j]]) : c}</td>`)}</tr></tbody>` });
  const sum = widths.reduce((a, b) => a + b, 0);
  return {
    head: html`<colgroup><col class="c-no">${widths.map((w) => html`<col style="width:calc((var(--wide) - var(--no)) * ${(w / sum).toFixed(4)})">`)}</colgroup><thead class="letters"><tr><th></th>${head.map((_, i) => html`<th class="${i >= what ? "extra" : ""}">${letter(i)}</th>`)}</tr></thead>`,
    bodies: m.back.map(body),
    over: m.S.copied === "by hand" && html`<textarea id="byhand" readonly aria-label="The list for Excel">${m.text}</textarea>`,
  };
}

// The line at the bottom

export function foot(m) {
  const { S } = m;
  const tools = html`<div class="tools">${m.list && S.stage === "check" && !m.foreign && (m.open || m.running ? button("copy", "Copy for Excel", { look: "small only-wide" }) : button("print", "Print", { look: "small" }))}
    ${m.list && (m.sure ? html`<span class="sure">${S.copied ? "Forget it?" : "You have not copied it yet."}</span>${button("forgetYes", "Yes, forget it", { look: "small" })}${button("forgetNo", "No", { look: "small" })}` : button("forget", "Forget this list", { look: "small" }))}
    ${button("larger", S.large ? "Smaller rows" : "Larger rows", { look: "small" })}</div>`;
  const last = S.stage === "check" && m.last && html`<p class="last">${m.last} ${button("undo", "Take back", { press: "Z", look: "small" })}</p>`;
  return html`<p class="now">${now(m)}</p>${last}${tools}`;
}

function now(m) {
  const { S } = m;
  const row = m.guests?.[m.count];
  if (S.stage === "paste") return "Your list stays in this browser until you press Check. Then only name, title, job, organisation and city leave it.";
  if (S.stage === "jobs") return "Nothing leaves this window until you press Look up.";
  if (S.stage === "read") return "Nothing has left this window yet.";
  if (S.stage === "back") return "The list is still in this browser. Forget it when you have pasted it.";
  if (m.foreign) return "Nothing of this list has left the window.";
  if (S.gaps?.asked) {
    if (m.running) return `${m.progress} You can close this. I keep going.`;
    return `Finished at ${clock(S.gaps.doneAt)}. I looked at ${m.data.people.length} people, ${m.data.people.filter((p) => p.verdict === "yes").length} fit.`;
  }
  if (m.stopped) return `The check stopped at ${clock(S.stoppedAt)}. What you decided is kept.`;
  if (m.running) return `${row.check.source ? `Reading ${row.check.source.name} for row ${row.n}` : `Looking for row ${row.n}`}. You can close this. I keep going.`;
  return `Checked at ${clock(S.startedAt + m.took)}. The list is only in this browser.`;
}

// The page on paper

export function paper(m) {
  if (!m.lines) return "";
  const { roles } = m.list;
  const shown = m.shown.filter((i) => roles[i] !== "mail" && roles[i] !== "phone");
  const head = m.list.rows.find((r) => r.kind === "header");
  if (m.S.gaps?.asked) return guestList(m, shown, head);
  const guests = m.lines.filter((l) => l.kind === "guest");
  const off = guests.filter((l) => l.off).length;
  const row = (l) => html`<tr class="${l.off ? "off" : ""}"><th>${l.n}</th><td class="state"><b>${STATES[l.state] || ""}</b> ${l.added ? "" : l.act === "take" && l.off ? `now in row ${m.row.get(l.key).check.twin}` : ACTS[l.act] || (l.state && needsYou(m.row.get(l.key)) ? "open" : "")}</td>
    ${shown.map((i) => { const was = l.raw?.[i] ?? l.cells[i]; const now = l.cells[i]; return html`<td>${l.off ? html`<del>${was}</del>` : was === now || !was.trim() ? now : now.startsWith(was) ? now : html`<del>${was}</del> ${now}`}</td>`; })}
    <td class="note">${l.state === "right" ? l.note.replace("No change. ", "") : l.off ? first(l.note) : l.note}${l.source && html` <i>${l.source.name}, ${day(l.source.date)}.</i>`}</td></tr>`;
  return html`<h1>Guest list</h1><p>Checked on ${day(m.today)}. ${big(some(guests.length - off, "name"))} on the list${off ? `, ${num(off)} taken off` : ""}.</p>
    ${paperTable(m, shown, head, guests.map(row))}`;
}

const MM = { name: 40, title: 19, organisation: 48, city: 25, remark: 30 };
const paperTable = ({ list: { roles } }, shown, head, rows) => html`<table><colgroup><col class="p-no"><col class="p-state">${shown.map((i) => html`<col style="width:${MM[roles[i]] || 26}mm">`)}<col class="p-note"></colgroup><thead><tr><th></th><th></th>${shown.map((i) => html`<th>${(head && head.cells[i]) || ROLES[roles[i]]}</th>`)}<th>What changed, and who says so</th></tr></thead><tbody>${rows}</tbody></table>
    <p>Mail addresses are left out on paper.</p>`;

// With an event, paper has only the guests who have a place, counted from 1
function guestList(m, shown, head) {
  const guests = m.lines.filter((l) => l.place && l.place !== "regrets");
  const row = (l, i) => html`<tr><th>${i + 1}</th><td class="state"><b>${ANSWERS[l.place]}</b></td>${shown.map((c) => html`<td>${l.cells[c]}</td>`)}<td class="note">${l.note.replace("No change. ", "")} <i>${l.source.name}, ${day(l.source.date)}.</i></td></tr>`;
  return html`<h1>Guest list for ${m.data.event.title}</h1><p>${big(some(guests.length, "name"))} for ${some(m.places, "place")}. Checked on ${day(m.today)}.</p>
    ${paperTable(m, shown, head, guests.map(row))}`;
}
