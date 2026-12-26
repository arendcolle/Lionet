// Marks drawn by hand: the same seed always gives the same mark.
function hand(seed) {
  let n = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  return (spread) => {
    n = (n * 1664525 + 1013904223) >>> 0;
    return (n / 2 ** 32 - 0.5) * 2 * spread;
  };
}

const svg = (w, h, paths, extra = "") => `<svg class="pencil" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true" ${extra}>${paths}</svg>`;
const path = (d) => `<path d="${d}" pathLength="1"/>`;

export function mark(kind, seed) {
  const r = hand(seed);
  if (kind === "ring") {
    // Goes round the frame, not through the words: a loop with square shoulders that overshoots its start.
    const points = [];
    const corner = (n) => Math.sign(n) * Math.abs(n) ** 0.42;
    for (let i = 0; i <= 26; i++) {
      const angle = -2.6 + (i / 24) * Math.PI * 2;
      const drift = 1 + (i / 26) * 0.035;
      points.push([50 + corner(Math.cos(angle)) * 48.5 * drift + r(0.7), 50 + corner(Math.sin(angle)) * 47 * drift + r(1.3)]);
    }
    return svg(100, 100, path(smooth(points)));
  }
  if (kind === "cross") return svg(100, 100, path(smooth([[8 + r(3), 14 + r(4)], [48 + r(2), 52 + r(4)], [92 + r(3), 88 + r(4)]])) + path(smooth([[90 + r(3), 12 + r(4)], [52 + r(2), 49 + r(4)], [9 + r(3), 90 + r(4)]])));
  if (kind === "dash") return svg(100, 100, path(smooth([[8 + r(2), 93 + r(3)], [28, 91 + r(3)], [48 + r(4), 93 + r(3)]])));
  return svg(100, 100, path(smooth([[2, 53 + r(5)], [35, 49 + r(4)], [66, 52 + r(4)], [99, 46 + r(5)]])));
}

function smooth(points) {
  let d = `M${points[0].map((n) => n.toFixed(1)).join(" ")}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const [nx, ny] = points[i + 1];
    d += `Q${x.toFixed(1)} ${y.toFixed(1)} ${((x + nx) / 2).toFixed(1)} ${((y + ny) / 2).toFixed(1)}`;
  }
  return `${d}L${points.at(-1).map((n) => n.toFixed(1)).join(" ")}`;
}

// Draws a line through every line of text in `el`. Returns when it is drawn.
export function strike(el, { ms = 0, reach = 14 } = {}) {
  el.querySelector(".pencil")?.remove();
  const box = el.getBoundingClientRect();
  const r = hand(el.textContent);
  const lines = [];
  const text = document.createRange();
  text.selectNodeContents(el);
  for (const rect of text.getClientRects()) {
    const last = lines.at(-1);
    if (last && Math.abs(last.top - rect.top) < rect.height / 2) last.right = Math.max(last.right, rect.right);
    else lines.push({ left: rect.left, right: rect.right, top: rect.top, height: rect.height });
  }
  const d = lines.map((l) => {
    const y = l.top - box.top + l.height * 0.56;
    const [a, b] = [l.left - box.left - reach + r(3), l.right - box.left + reach + r(5)];
    const tilt = l.height * 0.07;
    return smooth([[a, y + tilt + r(1)], [a + (b - a) * 0.3, y + r(2)], [a + (b - a) * 0.65, y - tilt / 2 + r(2.5)], [b, y - tilt + r(2)]]);
  });
  const mark = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  mark.setAttribute("class", "pencil strike");
  mark.setAttribute("aria-hidden", "true");
  mark.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
  mark.innerHTML = d.map(path).join("");
  el.append(mark);
  if (!ms) return Promise.resolve();
  const each = ms / d.length;
  return Promise.all([...mark.children].map((p, i) => p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: each, delay: i * each, fill: "backwards", easing: "cubic-bezier(.3,0,.5,1)" }).finished));
}

// The contact sheet in small, for the button: one strip per kind and one frame per place.
export function smallSheet(strips) {
  const w = Math.max(...strips.map((x) => x.length)) > 6 ? 17 : 25;
  return `${frames(strips, w, 16, 3, "strips")}${strips.flat().length > 16 ? frames(rowsOf(strips.flat()), 9, 9, 2, "grid") : frames(rowsOf(strips.flat()), 15, 11, 3, "grid")}`;
}

function rowsOf(places) {
  const columns = places.length <= 12 ? 6 : Math.ceil(places.length / 4);
  return Array.from({ length: Math.ceil(places.length / columns) }, (_, i) => places.slice(i * columns, (i + 1) * columns));
}

function frames(rows, w, h, gap, name) {
  const [width, height] = [Math.max(...rows.map((x) => x.length)) * (w + gap) - gap + 1, rows.length * (h + gap) - gap + 1];
  const drawn = rows.flatMap((row, j) => row.map((state, i) => {
    const [x, y] = [i * (w + gap) + 0.5, j * (h + gap) + 0.5];
    const [cx, cy, rx, ry] = [x + (w - 1) / 2, y + (h - 1) / 2, w * 0.32, h * 0.29];
    const inner = {
      ring: `<ellipse class="on" cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`,
      dot: `<ellipse class="yes" cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`,
      line: `<path class="on" d="M${x + 1} ${cy + 1.5}L${x + w - 2} ${cy - 1.5}"/>`,
      dash: `<path class="gone" d="M${cx - 3} ${cy}h6"/>`,
      none: "",
    }[state];
    return `<rect x="${x}" y="${y}" width="${w - 1}" height="${h - 1}"/>${inner}`;
  }));
  return `<svg class="${name}" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true">${drawn.join("")}</svg>`;
}
