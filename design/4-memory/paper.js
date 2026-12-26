// Everything that ends on paper: the handover, the guest list, the cards and the story of the drawer.
import { capital, count, day, DID, list, month, number } from "./words.js";

const sheet = (body, wide = "") => `<section class="sheet ${wide}">${body}</section>`;
const care = (w, esc) => (w.length ? `<p class="mind">${w.map((x) => `${esc(x.short)}.`).join(" ")}</p>` : "");
const first = (c) => c.name.split(" ")[0];
const full = (p, esc) => `${esc(p.title)} ${esc(p.name)}`.trim();

export function handoverPaper({ s, data, today, esc, history, note, theirs, ends }, id) {
  const c = data.colleague[id];
  const guests = theirs(id).map((p) => {
    const g = s.given[p.id];
    const to = !g ? "Nobody yet" : g.to === "none" ? "Nobody. Let go." : data.colleague[g.to].name;
    return `<article class="guest"><h2>${full(p, esc)}</h2><p class="job">${esc(p.role)}, ${esc(p.org)}, ${esc(p.city)}</p>
      <dl><div><dt>What happened</dt><dd>${history(p).map((h) => `${capital(DID[h.outcome])}, ${day(h.date)}. ${esc(h.event)}.`).join("<br>")}</dd></div>
      <div><dt>Known since</dt><dd>${p.known.since}. Last contact ${day(p.known.last)}.</dd></div>
      ${note(p) ? `<div><dt>Note</dt><dd class="mono">${esc(note(p))}</dd></div>` : ""}
      <div><dt>Takes over</dt><dd><b>${esc(to)}</b></dd></div></dl>
      <p class="end">The card leaves the drawer in ${ends(p)}, unless the guest is asked again.</p></article>`;
  });
  return sheet(`<header><p>${esc(s.office)}</p><h1>Handover from ${esc(c.name)}</h1><p>${esc(c.role)}, leaves in ${c.until}. ${capital(count(guests.length, "guest knows", "guests know"))} nobody else here.</p></header>${guests.join("") || "<p>No guest depends on this colleague alone.</p>"}<footer>Printed ${day(today)}</footer>`);
}

export function listPaper({ data, s, now, today, esc, holds, decided, contact, cameLine, warnings }) {
  const row = (p) => {
    const c = contact(p);
    return `<li><h3>${full(p, esc)} <span>${cameLine(p)}${c ? ` Knows ${esc(first(c))}.` : ""}${s.answers[p.id] ? ` <b>${capital(DID[s.answers[p.id]])}.</b>` : ""}</span></h3><p>${esc(p.role)}, ${esc(p.org)}. ${esc(p.reason)}</p>${care(warnings(p), esc)}</li>`;
  };
  const kinds = data.seats.map((x) => {
    const people = data.people.filter((p) => p.kind === x.kind && holds(p));
    const empty = x.count - people.length;
    return people.length ? `<section class="kind"><h2>${esc(x.label)}<small>${people.length} of ${x.count}</small></h2><ol>${people.map(row).join("")}${empty > 0 ? `<li class="empty">${capital(count(empty, "place", "places"))} still empty.</li>` : ""}</ol></section>` : `<section class="kind"><h2>${esc(x.label)}<small>0 of ${x.count}</small></h2><ol><li class="empty">Nobody yet.</li></ol></section>`;
  });
  const total = data.people.filter(holds).length;
  const come = data.people.filter((p) => holds(p) && s.answers[p.id] === "comes").length;
  const small = (p, text) => `<li><b>${esc(p.name)}</b>, ${esc(p.role)}, ${esc(p.org)}. ${esc(text)}</li>`;
  const rest = [
    ["Sent regrets", data.people.filter((p) => s.answers[p.id] === "declined").map((p) => small(p, ""))],
    ["Not this time", data.people.filter((p) => decided(p)?.what === "no").map((p) => small(p, decided(p).why ? `${decided(p).why}.` : ""))],
    ["Later", data.people.filter((p) => decided(p)?.what === "later").map((p) => small(p, ""))],
    ["Looked at, not proposed", data.people.filter((p) => p.verdict === "no" && s.event.found.includes(p.id)).map((p) => small(p, p.reason))],
  ].filter(([, x]) => x.length);
  return sheet(`<header><p>${esc(s.office)}</p><h1>${esc(now.title)}</h1><p>${day(now.date)}, ${data.event.time}. ${esc(now.place)}. ${capital(number(total))} of ${number(data.event.places)} places${come ? `, ${count(come, "comes", "come")}` : ""}.</p></header>
    ${kinds.join("")}
    ${rest.length ? `<div class="rest"><h1>What we decided about the others</h1>${rest.map(([h, x]) => `<h2>${h}</h2><ul>${x.join("")}</ul>`).join("")}</div>` : ""}
    <footer>This order is mine. Check it with protocol. Printed ${day(today)}</footer>`);
}

export function cardsPaper({ esc, history, contact, note, warnings, today, state }, people) {
  const card = (p) => {
    const f = p.facts[0];
    return `<article class="small"><h2>${full(p, esc)}</h2><p class="job">${esc(p.role)}<br>${esc(p.org)}, ${esc(p.city)}. <b>${f.source ? state[f.state] : "Not confirmed"}</b></p><p>${esc(p.reason)}</p>
      <blockquote>${f.source ? `${esc(f.quote)} <cite>${esc(f.source.name)}, ${day(f.source.date)}</cite>` : "No page says this."}</blockquote>
      <p class="stamps">${history(p).map((h) => `<b>${capital(DID[h.outcome])}</b> ${month(h.date)}`).join(" &nbsp; ") || "Never asked before."}</p>
      ${care(warnings(p), esc)}
      <p class="mono">${esc(note(p))}</p><footer>${contact(p) ? `Knows ${esc(contact(p).name)}. ` : ""}Checked ${day(today)}</footer></article>`;
  };
  const pages = [];
  for (let i = 0; i < people.length; i += 4) pages.push(sheet(people.slice(i, i + 4).map(card).join(""), "wide"));
  return pages.join("");
}

export function storyPaper({ s, past, today, esc, history, inside }) {
  const rows = past.map((e) => {
    const here = inside().map((p) => ({ p, h: history(p).find((x) => x.event === e.title) })).filter((x) => x.h);
    const by = [["spoke", "Spoke"], ["came", "Came"], ["declined", "Sent regrets"], ["no answer", "Never answered"]].map(([o, label]) => [label, here.filter((x) => x.h.outcome === o)]).filter(([, x]) => x.length);
    return `<article class="guest"><h2>${esc(e.title)}</h2><p class="job">${day(e.date)}. ${esc(e.place)}. ${capital(count(e.guests, "guest", "guests"))}.</p><dl>${by.map(([label, x]) => `<div><dt>${label}</dt><dd>${list(x.map(({ p }) => esc(p.name)))}</dd></div>`).join("")}</dl></article>`;
  });
  return sheet(`<header><p>${esc(s.office)}</p><h1>What happened here</h1><p>${capital(count(past.length, "event", "events"))} since ${past[0].date.slice(0, 4)}.</p></header>${rows.join("")}<footer>Only guests I know by name. Printed ${day(today)}</footer>`);
}
