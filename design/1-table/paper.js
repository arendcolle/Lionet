// What comes out of the printer: the plan, the place cards of a dinner, and every name with its reason.
import { shape, plan as drawing } from "./room.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const isIndependent = (p) => p.org === "Independent";

export function sheets(S, data, { split, day, count }) {
  const e = data.event;
  const index = (kind) => S.seats.findIndex((s) => s.kind === kind);
  const guest = (place) => (S.answers[place.who] === "invited" ? data.person[place.who] : null);
  const head = `<header><h2>${esc(e.title)}</h2><p>${esc(e.city)}, ${day(e.date)}, ${esc(e.time)}</p></header>`;
  const guests = S.places.map(guest).filter(Boolean);
  const isTable = S.plan === "dinner" && S.places.length <= 16;

  const seat = (place, side = "", row = "") => {
    const p = guest(place);
    const name = p ? `<b>${esc(p.name)}</b><span>${esc(isIndependent(p) ? p.role : p.org)}</span>` : "<span>Empty</span>";
    return `<div class="guest ${side}${p ? "" : " free"}" ${row}>${shape(place.kind, index(place.kind), p ? "standing" : "empty")}<p>${name}</p></div>`;
  };

  let inner;
  if (isTable) {
    const rows = Math.max(S.left, S.places.length - S.left);
    const label = (list, place, r, name) => (r && list[r - 1].kind === place.kind ? "" : `<b class="run ${name}" style="grid-row:${r + 1}">${esc(S.seats[index(place.kind)].label)}</b>`);
    const side = (list, name) => list.map((place, r) => label(list, place, r, name) + seat(place, name, `style="grid-row:${r + 1}"`)).join("");
    inner = `<div class="drawn-table" style="--rows:${rows};--pitch:${Math.min(104, Math.floor(630 / rows))}px"><div class="slab"></div>${side(S.places.slice(0, S.left), "left")}${side(S.places.slice(S.left), "right")}</div>`;
  } else if (guests.length) {
    const up = S.stage?.filter(Boolean) || [];
    const kinds = S.seats.map((s) => [s, S.places.filter((p) => p.kind === s.kind && !up.includes(p.who))]).filter(([, l]) => l.length);
    const row = (place) => { const p = guest(place); return p ? `<li>${shape(place.kind, index(place.kind), "standing")}<b>${esc(p.name)}</b></li>` : ""; };
    const most = [kinds.slice(0, 3), kinds.slice(3)].map((k) => Math.max(0, ...k.map(([, l]) => l.length)));
    const line = Math.min(27, Math.floor((S.stage ? 480 : 600) / (most[0] + most[1] + 2)));
    const free = (list) => { const n = list.filter((p) => !guest(p)).length; return n ? `<li class="free">${n} empty</li>` : ""; };
    inner = `${S.stage ? `<div class="drawn-stage"><h3>The stage</h3>${S.stage.map((id) => (id ? seat(S.places.find((p) => p.who === id)) : `<div class="guest free"><p><span>Free</span></p></div>`)).join("")}</div>` : ""}<div class="drawn-blocks" style="--line:${line}px">${kinds.map(([s, l]) => `<section><h3>${esc(s.label)}</h3><ul>${l.map(row).join("")}${free(l)}</ul></section>`).join("")}</div>`;
  } else {
    const kinds = S.seats.map((s, i) => S.places.filter((p) => p.kind === s.kind).map(() => ({ kind: s.kind, index: i, state: "standing", sure: true })));
    const art = drawing(S.plan, kinds, []);
    inner = `<div class="drawn-plan" style="zoom:${Math.min(900 / art.w, 520 / art.h, 3).toFixed(2)}">${art.svg}</div>`;
  }
  const plan = `<article class="sheet wide">${head}${inner}</article>`;

  const cards = [];
  if (S.plan === "dinner") {
    for (let i = 0; i < guests.length; i += 4) {
      cards.push(`<article class="sheet cards">${guests.slice(i, i + 4).map((p) => {
        const face = `<p><span>${esc(split(p)[0])}</span><b>${esc(split(p)[1])}</b></p>`;
        return `<div class="card"><div class="back">${face}</div><div class="front">${face}</div></div>`;
      }).join("")}</article>`);
    }
  }

  const order = S.stage ? [...S.stage.filter(Boolean).map((id) => data.person[id]), ...guests.filter((p) => !S.stage.includes(p.id))] : guests;
  const row = (p) => {
    const f = p.facts[0];
    const from = f.source ? `${esc(f.source.name)}, ${day(f.source.date)}` : "I could not find a page that says this.";
    const doubt = f.state === "confirmed" ? "" : ` <em>${f.state === "one source" ? "One source" : "Not confirmed"}.</em>`;
    const title = p.role.endsWith(p.title) ? "" : `${p.title} `;
    return `<li><h3>${esc(title + p.name)}<span>, ${esc(p.role)}${isIndependent(p) ? "" : `, ${esc(p.org)}`}${S.stage?.includes(p.id) ? ", on the stage" : ""}.${doubt}</span></h3><p>${esc(p.reason)}${p.link ? ` ${esc(p.link)}` : ""}</p><p class="from">${from}</p></li>`;
  };
  const empty = S.places.length - guests.length;
  const names = guests.length ? `<article class="sheet names">${head}<ol>${order.map(row).join("")}</ol><p class="foot">${empty ? `${count(empty)[0].toUpperCase()}${count(empty).slice(1)} ${empty === 1 ? "place is" : "places are"} still empty. ` : ""}I do not know your order of precedence. Check this order with protocol.</p></article>` : "";
  return plan + cards.join("") + names;
}
