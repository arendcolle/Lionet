import { day, doubts, esc, full, low, past, post } from "./words.js";

const words = { confirmed: "Confirmed.", "one source": "One source.", "not confirmed": "Not confirmed." };
const state = (f) => `<b class="${f.state === "not confirmed" ? "doubt" : ""}">${words[f.state]}</b>`;
const from = (f) => `<a href="${esc(f.source.url)}" target="_blank" rel="noopener">${esc(f.source.name)}, ${day(f.source.date)}</a>.`;

export const quote = (f) => `<span class="said">“${esc(f.quote)}”</span> ${from(f)} ${state(f)}`;
export const nothing = `<span class="doubt lionet">No page says this. Ask before you write it in a letter.</span>`;

const proofs = (p) => p.facts.filter((f, i) => f.source && (i === 0 || f.state === "confirmed"));

export function unknown(p, others) {
  const open = doubts(p, others).filter((d) => !d.sure).map((d) => d.long).filter(Boolean);
  const thin = p.facts.map((f, i) => {
    if (!f.source) return `${esc(f.says)} No page says this.`;
    if (f.state === "confirmed" || (i === 0 && f.state === "one source")) return "";
    return `${esc(f.says)} ${f.state === "one source" ? "One source" : "Not confirmed"}: ${esc(f.source.name)}, ${day(f.source.date)}.`;
  });
  return [...open.map((t) => `<span class="doubt">${esc(t)}</span>`), ...thin.filter(Boolean)].slice(0, 4);
}

export const knower = (p, data) => (p.known ? data.colleague[p.known.by] : null);

function knows(p, data) {
  const c = knower(p, data);
  const was = past(p);
  if (!c) return `<p>Nobody, as far as our records go.${was ? ` ${was}` : ""}</p>`;
  return `<p>${esc(c.name)}, ${esc(low(c.role))}. Last spoke on ${day(p.known.last)}. ${was}</p><p class="hand">${esc(p.known.note)}</p>`;
}

const why = (p, seat, side) => [side === 2 ? p.reason : seat.why, p.link].filter(Boolean).map(esc).join(" ") + doubts(p, []).filter((d) => d.sure).map((d) => ` <span class="doubt">${esc(d.long)}</span>`).join("");
const cannot = (p, data) => {
  const c = knower(p, data);
  return `I cannot answer that from what I read. ${c ? `${esc(c.name)} knows this guest.` : "Nobody in the office knows this guest."}`;
};

const field = (id, label, button) =>
  `<form data-form="${id}"><label>${label}<input class="hand" data-f="${id}" autocomplete="off" enterkeyhint="done"></label><button class="small">${button}</button></form>`;

// The answer to a question mark, always in the same order.
export function answer({ p, line, seat, others, second, asked, data, maker }) {
  const open = unknown(p, others);
  const own = asked.own.map((o, i) => `<div class="own"><p class="hand">${esc(o.q)}</p>${o.a
    ? `<p class="hand">${esc(o.a)}</p>`
    : `<p>${cannot(p, data)}</p>${maker ? field(`reply-${i}`, "Your answer", "Write it in") : ""}`}</div>`).join("");
  return `<dl>
    <dt>Why</dt><dd>${why(p, seat, line.side)}</dd>
    <dt>Who says so</dt><dd class="source">${proofs(p).map((f) => `<p>${quote(f)}</p>`).join("") || nothing}</dd>
    <dt>What I do not know</dt><dd>${open.length ? open.map((t) => `<p>${t}</p>`).join("") : "Nothing that is open. Each fact has a page behind it."}</dd>
    <dt>Who here knows this guest</dt><dd>${knows(p, data)}</dd>
    <dt>Who else</dt><dd>${second
      ? `<p><b>${esc(full(second))}</b>, ${esc(post(second))}. ${esc(second.reason)}</p><button class="small" data-do="swap" data-id="${second.id}" data-f="swap">Put on the line instead</button>`
      : "Nobody else I would put on this line."}</dd>
  </dl>${own}
  ${maker ? "" : field("own", "Another question", "Ask")}
  <p class="foot"><button class="plain" data-do="close" data-f="close">Close</button> <button class="plain" data-do="unask" data-f="unask">Take the question back</button></p>`;
}

const reasons = ["Too far away", "Always the same faces", "Too close to someone we have"];

// After our no or theirs: the reason, and the next person for the same line.
export function after({ line, second, regrets, looked }) {
  const reason = line.why
    ? `<p class="hand">${esc(line.why)}</p>`
    : `${reasons.map((r) => `<button class="small" data-do="why" data-why="${r}" data-f="why-${r}">${r}</button>`).join("")}${field("why", "In your own words", "Write it in")}`;
  const nobody = looked
    ? "<p>I looked further and found nobody I would put here.</p>"
    : `<p>I have nobody else I would put on this line.</p><button class="small" data-do="further" data-f="further">Look further</button>`;
  return `<dl>${regrets ? "" : `<dt>Why?</dt><dd class="reasons">${reason}</dd>`}
    <dt>Next for this line</dt><dd>${second
      ? `<p><b>${esc(full(second))}</b>, ${esc(post(second))}. ${esc(second.reason)}</p><p class="source">${second.facts[0].source ? quote(second.facts[0]) : nothing}</p><button class="small strong" data-do="put" data-id="${second.id}" data-f="put">Put on the line</button>`
      : nobody}</dd></dl>
  <p class="foot"><button class="plain" data-do="close" data-f="close">${second ? "Leave the line empty" : "Close"}</button></p>`;
}

// The same answer as a numbered note on the other side, in running text.
export function note({ p, line, seat, others, second, asked, data }) {
  const open = unknown(p, others);
  const c = knower(p, data);
  const own = asked.own.map((o) => `<p><span class="hand">${esc(o.q)}</span> ${o.a ? `<span class="hand">${esc(o.a)}</span>` : cannot(p, data)}</p>`).join("");
  return {
    text: `<p><b>${esc(p.name)}.</b> ${why(p, seat, line.side)} <i>What I do not know.</i> ${open.length ? open.join(" ") : "Nothing that is open."}
      <span class="more"><i>Who here knows this guest.</i> ${c ? `${esc(c.name)}, last on ${day(p.known.last)}.` : "Nobody."} ${past(p)}
      ${second ? `<i>Who else.</i> ${esc(full(second))}, ${esc(post(second))}.` : ""}</span></p>${own}`,
    source: `${proofs(p).map((f, i) => `<p class="source${i ? " more" : ""}">${quote(f)}</p>`).join("") || nothing}${p.known ? `<p class="hand more">${esc(p.known.note)}</p>` : ""}`,
  };
}
