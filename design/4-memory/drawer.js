// The drawer: where every card stands, which ones rise, and how they move.
const RISE = 56;
const NAME = 19; // a strip lower than this cannot show a name

const sum = (items, f) => items.reduce((total, item) => total + f(item), 0);

// Slots run from the back of the drawer to the front. Returns the top edge, the width factor and the visible height of each.
export function arrange(slots, up, hand, { height, phone, edge }) {
  const tops = edge ? pushedShut(slots, up, height, phone) : phone ? fromTheFront(slots, up) : fromAbove(slots, up, hand, height);
  const bottom = phone ? tops.height : height;
  let nearest = bottom;
  for (let i = slots.length - 1; i >= 0; i--) {
    tops[i].seen = nearest - tops[i].top;
    nearest = Math.min(nearest, tops[i].top);
  }
  return Object.assign(tops, { height: bottom });
}

// `hand` is where the cards are parted when there are too many to read at once: the card that lies under it, or null for the front.
function fromAbove(slots, up, hand, height) {
  const room = height - 72;
  const tabs = slots.filter((s) => s.tab).length;
  const cards = slots.length - tabs;
  const share = room / (tabs * 34 + cards * 29 + 34);
  const pressed = share <= 0.8;
  let gap;
  if (!pressed) {
    const tab = Math.max(29, 34 * Math.min(1, share));
    const card = Math.min(29, (room - 34 - tabs * tab) / cards);
    gap = (s) => (s.tab ? tab : card);
  } else {
    const left = room - tabs * 28 - 34;
    const edge = Math.max(2, Math.min(5, (left / cards) * 0.4));
    const parted = Math.min(cards, Math.floor((left - cards * edge) / (24 - edge)));
    const wide = edge + (left - cards * edge) / parted;
    const line = slots.filter((s) => !s.tab);
    const at = hand === "even" ? -1 : hand ? line.findIndex((s) => s.id === hand) : cards - 1;
    const start = Math.round((at / Math.max(1, cards - 1)) * (cards - parted));
    const open = new Set(at < 0 || parted < 3 ? [] : line.slice(start, start + parted));
    gap = (s) => (s.tab ? 28 : !open.size ? left / cards : open.has(s) ? wide : edge);
  }
  const width = (y) => 1 - 0.17 * Math.min(1, (height - y) / height);
  const total = sum(slots, gap);
  let y = height - 34;
  const out = slots.map(() => null);
  let tight = 0;
  for (let i = slots.length - 1, done = 0; i >= 0; i--) {
    const g = gap(slots[i]);
    y -= g * (1.06 - 0.12 * ((done + g / 2) / total));
    done += g;
    out[i] = { base: y, top: y, scale: width(y) };
  }
  // A raised card always keeps its name clear of the raised card in front of it.
  for (let step = 74; step >= 24; step -= 2) {
    let front = Infinity;
    for (let i = slots.length - 1; i >= 0; i--) {
      if (!up.has(slots[i].id)) continue;
      out[i].top = Math.min(out[i].base - RISE, front - step);
      front = out[i].top;
    }
    tight = step;
    if (front >= 8) return Object.assign(out, { tight, pressed });
  }
  // Too many stand up for that: the others are pressed to their edges, and the raised ones share the whole drawer.
  const down = slots.filter((s) => !up.has(s.id)).length;
  tight = (height - 42 - down * 3) / (slots.length - down);
  y = height - 34;
  for (let i = slots.length - 1; i >= 0; i--) {
    y -= up.has(slots[i].id) ? tight : 3;
    out[i] = { base: y, top: y, scale: width(y) };
  }
  return Object.assign(out, { tight, pressed });
}

// While something lies on the desk the drawer is pushed shut. Only edges show, and the raised cards are the wide ones.
function pushedShut(slots, up, height, phone) {
  const gap = (s) => (up.has(s.id) ? (phone ? 9 : 14) : s.tab ? 7 : phone ? 4 : 5);
  const total = sum(slots, gap);
  const fit = phone ? 1 : Math.min(1, (height - 60) / total);
  let y = phone ? total : height - 12;
  const out = slots.map(() => null);
  for (let i = slots.length - 1; i >= 0; i--) {
    y -= gap(slots[i]) * fit;
    out[i] = { base: y, top: y, scale: phone ? 1 : 1 - 0.17 * Math.min(1, (height - y) / height) };
  }
  return Object.assign(out, { height: total, tight: 14 });
}

// On a phone you stand in front of the drawer: raised cards above, the edges of the others below.
function fromTheFront(slots, up) {
  const any = slots.some((s) => up.has(s.id));
  const raised = slots.filter((s) => up.has(s.id)).length;
  const step = raised > 8 ? 66 : 84;
  let y = 0;
  const out = slots.map(() => null);
  slots.forEach((s, i) => {
    if (!up.has(s.id)) return;
    out[i] = { base: y, top: y, scale: 1 };
    y += step;
  });
  if (any) y += 14;
  slots.forEach((s, i) => {
    if (out[i]) return;
    out[i] = { base: y, top: y, scale: 1 };
    y += any ? 4 : s.tab ? 62 : 7;
  });
  return Object.assign(out, { height: y + (any ? 4 : 0) });
}

const still = matchMedia("(prefers-reduced-motion: reduce)");
const small = matchMedia("(max-width: 1179px)");

export function drawer(stage, stack, { onCard, onTab, onHand }) {
  const items = new Map();
  let slots = [];
  let up = new Set();
  let places = [];
  let hand = -1; // the slot under the pointer or the focus
  let part = null; // the card at which a full drawer is parted
  let ready = false;
  let edge = false;

  function layout() {
    const phone = small.matches;
    const width = stage.clientWidth;
    places = arrange(slots, up, slots.some((s) => s.id === part) ? part : null, { height: stage.clientHeight, phone, edge });
    stack.style.setProperty("--cast", edge ? "0 0 0 transparent" : up.size > 4 ? `0 ${places.tight < 36 ? -2 : -5}px ${places.tight < 36 ? 3 : 9}px rgb(0 0 0 / .2)` : "");
    stage.style.setProperty("--back", edge && !phone ? `${(places[0]?.top ?? stage.clientHeight - 20) - 34}px` : "");
    stack.style.height = phone ? `${places.height}px` : "";
    const front = phone ? width : width - (edge ? 26 : 40);
    const risers = slots.map((s, i) => i).filter((i) => up.has(slots[i].id)).reverse();
    const step = Math.min(12, 80 / Math.max(1, risers.length - 1));
    slots.forEach((slot, i) => {
      const li = items.get(slot.key);
      const place = places[i];
      const w = front * place.scale;
      const raised = up.has(slot.id) && !slot.tab;
      const lift = !edge && i === hand && !raised && !(places.pressed && !up.size) ? (place.seen < NAME ? 28 : 8) : 0;
      const was = li.dataset.up === "yes";
      li.dataset.up = raised ? "yes" : "no";
      li.style.setProperty("--time", raised && !was ? "220ms" : i === hand || lift ? "90ms" : was && !raised ? "150ms" : "200ms");
      li.style.setProperty("--wait", raised && !was ? `${Math.round(risers.indexOf(i) * step)}ms` : "0ms");
      li.style.width = `${w}px`;
      li.style.zIndex = phone && up.size && !up.has(slot.id) ? slots.length + i + 1 : i + 1;
      li.style.transform = `translate(${(width - w) / 2}px, ${place.top - lift}px)`;
      const seen = place.seen + lift;
      li.style.setProperty("--shade", raised || phone || slot.tab ? 0 : 0.07 + 0.9 * (1 - place.scale));
      if (!phone) li.style.setProperty("--row", `${Math.max(NAME, Math.min(27, seen - 1))}px`); else li.style.removeProperty("--row");
      li.dataset.lines = edge || seen < (slot.tab ? 26 : NAME) ? 0 : seen < 54 ? 1 : seen < 80 ? 2 : 3;
      if (li.isNew) arrive(li, place.top, (width - w) / 2);
    });
    ready = true;
  }

  function arrive(li, top, left) {
    li.isNew = false;
    if (!ready || still.matches) return;
    li.animate([{ transform: `translate(${left}px, ${top - 130}px)`, opacity: 0 }, { opacity: 1, offset: 0.4 }, { transform: `translate(${left}px, ${top}px)`, opacity: 1 }], { duration: 280, easing: "cubic-bezier(.2,1.1,.4,1)" });
  }

  function update(next) {
    ({ slots, up, edge } = next);
    stack.inert = edge;
    const keep = new Set(slots.map((s) => s.key));
    for (const [key, li] of items) if (!keep.has(key)) { li.remove(); items.delete(key); }
    slots.forEach((slot, i) => {
      let li = items.get(slot.key);
      if (!li) {
        li = document.createElement("li");
        li.isNew = true;
        li.innerHTML = `<button type="button" tabindex="-1"></button>`;
        li.firstChild.addEventListener("click", () => (slot.tab ? onTab(slot.id) : onCard(slot.id)));
        items.set(slot.key, li);
      }
      if (stack.children[i] !== li) stack.insertBefore(li, stack.children[i] || null);
      li.className = slot.tab ? "slot tab" : `slot card ${slot.tone}`;
      li.dataset.key = slot.key;
      li.toggleAttribute("data-out", next.out === slot.id && !slot.tab);
      li.toggleAttribute("data-open", slot.tab && !!slot.pressed);
      const html = slot.tab
        ? `<span class="cut"><span class="title">${slot.title}</span><span class="fact">${slot.fact}</span></span>`
        : `<span class="name">${slot.name}</span><span class="fact${slot.stamp ? " stamp" : ""}">${next.out === slot.id ? "on the desk" : slot.fact}</span><span class="role">${slot.role}</span><span class="org">${slot.org}</span>`;
      const button = li.firstChild;
      if (button.innerHTML !== html) button.innerHTML = html;
      if (slot.tab) button.setAttribute("aria-pressed", !!slot.pressed);
      button.setAttribute("aria-label", slot.tab ? `Event: ${slot.title}, ${slot.fact}` : `${slot.name}, ${slot.fact}${up.has(slot.id) ? ", stands up" : ""}`);
    });
    if (hand >= slots.length) hand = -1;
    layout();
    rove();
  }

  // One stop for the Tab key: the first raised card, or the card nearest to you.
  function rove(to) {
    const buttons = [...stack.querySelectorAll("button")];
    const current = to || buttons.find((b) => b === document.activeElement) || first() || buttons.at(-1);
    buttons.forEach((b) => (b.tabIndex = b === current ? 0 : -1));
  }
  const first = () => {
    const raised = slots.filter((s) => !s.tab && up.has(s.id));
    return raised.length ? items.get((small.matches ? raised[0] : raised.at(-1)).key).firstChild : null;
  };

  stack.addEventListener("keydown", (e) => {
    const move = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!move) return;
    e.preventDefault();
    const line = slots.filter((s) => !up.size || up.has(s.id));
    const at = line.findIndex((s) => items.get(s.key).firstChild === document.activeElement);
    const to = line[Math.max(0, Math.min(line.length - 1, at + move))];
    if (to) { const b = items.get(to.key).firstChild; rove(b); b.focus(); }
  });
  const touch = (i) => {
    if (i === hand) return;
    hand = i;
    if (i >= 0 && !up.size && !slots[i].tab) part = slots[i].id;
    layout();
  };
  stack.addEventListener("focusin", (e) => e.target.matches(":focus-visible") && touch(slots.findIndex((s) => items.get(s.key).firstChild === e.target)));
  stack.addEventListener("focusout", () => touch(-1));

  // A finger along the edges lifts the card under it, so a pressed drawer can still be read.
  const under = (e) => {
    const y = e.clientY - stage.getBoundingClientRect().top;
    if (places.pressed && !up.size) {
      const even = arrange(slots, up, "even", { height: stage.clientHeight });
      return even.findLastIndex((p) => p.top <= y);
    }
    if (hand >= 0 && places[hand] && y >= places[hand].top - 28 && y < places[hand].top + 5) return hand;
    for (let i = slots.length - 1; i >= 0; i--) if (places[i].top <= y) return i;
    return -1;
  };
  stage.addEventListener("pointermove", (e) => {
    if (edge || small.matches || e.pointerType === "touch") return;
    const inside = e.target.closest(".slot");
    touch(inside ? under(e) : -1);
    onHand(!!inside);
  });
  stage.addEventListener("pointerleave", () => { touch(-1); onHand(false); });

  new ResizeObserver(() => slots.length && layout()).observe(stage);
  small.addEventListener("change", layout);

  return {
    update,
    first,
    rect: (id) => { const s = slots.find((x) => !x.tab && x.id === id); return s && items.get(s.key).getBoundingClientRect(); },
    focus: (id) => { const s = slots.find((x) => !x.tab && x.id === id); if (s) { const b = items.get(s.key).firstChild; rove(b); b.focus({ preventScroll: true }); } },
  };
}
