// The geometry of the five plans. Pure functions: a plan and its places in, coordinates out.

const SHAPES = {
  square: "M4 4H60V60H4Z",
  triangle: "M32 5L61 59H3Z",
  circle: "M2.5 32A29.5 29.5 0 1 1 61.5 32A29.5 29.5 0 1 1 2.5 32Z",
  half: "M1 48A31 31 0 0 1 63 48Z",
  diamond: "M32 2L62 32L32 62L2 32Z",
  hexagon: "M17 6H47L62 32L47 58H17L2 32Z",
};

const LOOKS = {
  port_leader: ["square", "#F2B705"],
  wind_developer: ["triangle", "#FFFFFF"],
  researcher: ["circle", "#9CC9E8"],
  public_official: ["half", "#8FCB9B"],
  press: ["diamond", "#F4A9A0"],
  artist_writer: ["hexagon", "#FF8A5C"],
};

const SIZES = [64, 56, 48, 40, 32, 24, 20, 16];

// The space one place takes, in shape sizes: a pair has a partner, a small table has a table and your company.
const UNITS = { mentor: 1.5, trade: 2.25 };

export function look(kind, index = 0) {
  return LOOKS[kind] || Object.values(LOOKS)[index % 6];
}

function mark(kind, index, state, sure = true) {
  const [name, colour] = look(kind, index);
  return `<g class="mark ${state}${sure ? "" : " unsure"}" style="--c:${colour}"><path class="line" d="${SHAPES[name]}"/><path class="fill" d="${SHAPES[name]}"/></g>`;
}

export function shape(kind, index, state, sure = true) {
  return `<svg class="shape" viewBox="0 0 64 64" aria-hidden="true">${mark(kind, index, state, sure)}</svg>`;
}

// Points of a loose group, one step apart, ring after ring round the first.
export function group(n) {
  const h = Math.sqrt(3) / 2;
  const steps = [[1, 0], [0.5, h], [-0.5, h], [-1, 0], [-0.5, -h], [0.5, -h]];
  const points = [[0, 0]];
  for (let ring = 1; points.length < n; ring++) {
    let [x, y] = [-0.5 * ring, -h * ring];
    for (const [dx, dy] of steps) for (let i = 0; i < ring; i++) {
      points.push([x, y]);
      [x, y] = [x + dx, y + dy];
    }
  }
  return points.slice(0, n);
}

// The largest shapes, up to a given size, with which n places fit in this width and number of rows.
export function arrange(plan, n, { width, rows, most = 64 }) {
  for (const s of SIZES.filter((x) => x <= most)) {
    const gap = Math.max(8, s * 0.375);
    if (plan === "reception") {
      const points = group(n).map(([x, y]) => [x * (s + gap), y * (s + gap)]);
      const [left, top] = [0, 1].map((i) => Math.min(0, ...points.map((p) => p[i])));
      const [right, foot] = [0, 1].map((i) => Math.max(0, ...points.map((p) => p[i])));
      const [w, h] = [right - left + s, foot - top + s];
      if ((w <= width && h <= rows * 88) || s === 16) return { s, w, h, at: points.map(([x, y]) => [x - left, y - top]) };
      continue;
    }
    const unit = s * (UNITS[plan] || 1);
    const step = unit + (UNITS[plan] ? gap * 2 : gap);
    const per = Math.floor((width + step - unit) / step);
    if ((per < 1 || Math.ceil(n / per) > rows) && s > 16) continue;
    const across = Math.min(n, Math.max(1, per));
    const at = Array.from({ length: n }, (_, i) => [(i % across) * step, Math.floor(i / across) * (s + gap)]);
    return { s, w: across * step - (step - unit), h: Math.ceil(n / across) * (s + gap) - gap, at };
  }
}

// One place with what stands beside it: your own side is a bar, a table is a dark slab.
function unit(plan, s, inner) {
  const bar = (x) => `<rect class="bar" x="${x}" y="${s * 0.12}" width="${s * 0.22}" height="${s * 0.76}"/>`;
  const at = plan === "trade" ? s * 1.25 : 0;
  const table = `<rect class="slab" x="${s * 0.4}" y="0" width="${s * 0.62}" height="${s}"/>`;
  const extra = plan === "mentor" ? bar(s * 1.2) : plan === "trade" ? bar(0) + table : "";
  return `${extra}<g transform="translate(${at} 0) scale(${s / 64})">${inner}</g>`;
}

// Heavier lines for larger shapes, so that an outline stays open.
const weight = (s) => `--w:${s >= 48 ? 6 : s >= 32 ? 4 : 2.6}px;--thin:${s >= 32 ? 2 : 1.4}px;--dash:${s >= 48 ? "9 6" : s >= 32 ? "6 4" : "4 2.5"}`;

export function block(plan, kind, index, states, size) {
  if (!states.length) return "";
  const a = arrange(plan, states.length, size);
  const marks = states.map((s, i) => `<g transform="translate(${a.at[i][0]} ${a.at[i][1]})">${unit(plan, a.s, mark(kind, index, s.state, s.sure))}</g>`);
  return `<svg class="shapes" width="${a.w}" height="${a.h}" viewBox="0 0 ${a.w} ${a.h}" style="${weight(a.s)}" aria-hidden="true">${marks.join("")}</svg>`;
}

// Which kinds sit on the left of the table: both sides as even as they can be, in places first and in kinds second.
export function sides(counts) {
  const total = counts.reduce((a, b) => a + b, 0);
  let best = null;
  for (let set = 1; set < 2 ** counts.length; set += 2) {
    const left = counts.map((_, i) => i).filter((i) => set & (2 ** i));
    const sum = left.reduce((a, i) => a + counts[i], 0);
    const spread = left.reduce((a, i) => a + (i % 2), 0);
    const cost = Math.abs(sum - total / 2) * 100 + Math.abs(left.length - counts.length / 2) * 10 + spread;
    if (!best || cost < best.cost) best = { cost, left };
  }
  return best.left;
}

// Shares n places over the kinds in the proportions of the example, at least one each.
export function share(counts, n) {
  const total = counts.reduce((a, b) => a + b, 0);
  if (n < counts.length) return counts.map((_, i) => (i < n ? 1 : 0));
  const exact = counts.map((c) => (c / total) * n);
  const out = exact.map((e) => Math.max(1, Math.floor(e)));
  while (out.reduce((a, b) => a + b, 0) !== n) {
    const short = out.reduce((a, b) => a + b, 0) < n;
    const by = exact.map((e, i) => (short ? e - out[i] : out[i] > 1 ? out[i] - e : -Infinity));
    out[by.indexOf(Math.max(...by))] += short ? 1 : -1;
  }
  return out;
}

// A whole plan as one drawing. On the first screen all five are drawn with 16 px places, so to one scale.
// Moves one place so that nobody sits beside a guest they must not sit beside, and keeps the kinds as whole as it can.
export function apart(places, left, clash) {
  const cost = (list) => list.reduce((sum, p, i) => {
    if (i === 0 || i === left) return sum + 1;
    const q = list[i - 1];
    return sum + (clash(p, q) || clash(q, p) ? 100 : 0) + (p.kind === q.kind ? 0 : 1);
  }, 0);
  let [best, low] = [places, cost(places)];
  if (low < 100) return places;
  places.forEach((_, i) => places.forEach((_, j) => {
    const list = [...places];
    if ((i < left) === (j < left)) list.splice(j, 0, ...list.splice(i, 1));
    else [list[i], list[j]] = [list[j], list[i]];
    if (cost(list) < low) [best, low] = [list, cost(list)];
  }));
  return best;
}

export function plan(name, kinds, stage = [], wide = 0) {
  const s = 16;
  const marks = [], slabs = [], bars = [];
  const put = (x, y, m) => marks.push(`<g transform="translate(${x} ${y})">${unit(name, s, mark(m.kind, m.index, m.state, m.sure))}</g>`);
  const all = kinds.flat();
  let w = 0, h = 0;
  if (name === "dinner") {
    const tables = Math.ceil(all.length / 16) || 1;
    const each = Math.ceil(all.length / tables);
    const left = sides(kinds.map((k) => k.length)).flatMap((i) => kinds[i]);
    const order = tables > 1 ? all : [...left, ...all.filter((m) => !left.includes(m))];
    for (let t = 0; t < tables; t++) {
      const here = order.slice(t * each, (t + 1) * each);
      const half = tables > 1 ? Math.ceil(here.length / 2) : Math.max(left.length, here.length - left.length);
      const first = tables > 1 ? half : left.length;
      const x = t * 120;
      here.forEach((m, i) => put(x + (i < first ? 0 : 80), (i < first ? i : i - first) * 24, m));
      slabs.push([x + 24, -8, 48, half * 24 + 8]);
      [w, h] = [x + 96, Math.max(h, half * 24)];
    }
    h -= 8;
  } else if (name === "panel") {
    const seated = all.filter((m) => !m.stage);
    const across = wide || Math.max(6, Math.ceil(Math.sqrt(seated.length * 4)));
    w = across * 24 - 8;
    const width = Math.max(1, stage.length) * 24 + 8;
    slabs.push([(w - width) / 2, 0, width, 32]);
    stage.forEach((m, i) => {
      const x = (w - width) / 2 + 8 + i * 24;
      m ? put(x, 8, m) : bars.push([x, 20, s, 4]);
    });
    seated.forEach((m, i) => put((i % across) * 24, 56 + Math.floor(i / across) * 24, m));
    h = 56 + Math.ceil(seated.length / across) * 24 - 8;
  } else if (name === "reception") {
    const foot = [0, 20];
    kinds.filter((k) => k.length).forEach((k, i) => {
      const a = arrange(name, k.length, { width: 0, rows: 0 });
      const c = foot[0] <= foot[1] ? 0 : 1;
      const x = c * 124 + (112 - a.w) / 2 + (i % 3) * 4;
      k.forEach((m, j) => put(x + a.at[j][0], foot[c] + a.at[j][1], m));
      foot[c] += a.h + 20;
      [w, h] = [Math.max(w, x + a.w), Math.max(h, foot[c] - 20)];
    });
  } else {
    const wide = s * UNITS[name] + 20;
    const across = Math.max(name === "mentor" ? 3 : 2, Math.ceil(all.length / 8));
    all.forEach((m, i) => put((i % across) * wide, Math.floor(i / across) * 32, m));
    [w, h] = [Math.min(across, all.length) * wide - 20, Math.ceil(all.length / across) * 32 - 16];
  }
  const top = slabs.some((b) => b[1] < 0) ? 8 : 0;
  const rects = slabs.map(([x, y, a, b]) => `<rect class="slab" x="${x}" y="${y}" width="${a}" height="${b}"/>`).join("") + bars.map(([x, y, a, b]) => `<rect class="bar" x="${x}" y="${y}" width="${a}" height="${b}"/>`).join("");
  return { w, h: h + top * 2, svg: `<svg class="plan" style="${weight(s)}" width="${w}" height="${h + top * 2}" viewBox="0 ${-top} ${w} ${h + top * 2}" aria-hidden="true">${rects}${marks.join("")}</svg>` };
}
