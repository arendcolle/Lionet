const draw = (box, path, name, fresh) =>
  `<svg class="pen ${name}${fresh ? " fresh" : ""}" viewBox="${box}" aria-hidden="true"><path pathLength="1" d="${path}"/></svg>`;

export const question = (fresh) =>
  draw("0 0 24 32", "M4.6 9.6C3.8 4 11.8 1.6 16.2 4.4C20.6 7.4 18.2 12.8 14 15.6C11.4 17.4 10.6 19.4 11 22.6M10.7 27.9L11.5 29.2", "asked", fresh);

export const tick = (fresh) => draw("0 0 24 24", "M3.4 13.6C6 15.4 7.8 18 9 20.8C11.4 13.6 15.6 7.2 21.6 2.8", "tick", fresh);

export const strike = (fresh) =>
  `<svg class="pen stroke${fresh ? " fresh" : ""}" viewBox="0 0 300 20" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M0 11.5C38 8.6 82 12.8 132 9.8S232 8.2 300 11.8"/></svg>`;

// A brace as tall as the answer, with its point at the line that was asked about.
export function brace(height, at) {
  const y = Math.max(14, Math.min(height - 14, at));
  const d = `M13 1C6.4 1.4 8.4 9 8 ${y - 12}C7.8 ${y - 5} 6 ${y - 1.5} 1 ${y}C6.2 ${y + 1.5} 8.4 ${y + 5} 8.2 ${y + 12}C7.6 ${height - 9} 6.6 ${height - 1.2} 13.4 ${height - 1}`;
  return `<svg class="pen brace fresh" viewBox="0 0 14 ${height}" width="14" height="${height}" aria-hidden="true"><path pathLength="1" d="${d}"/></svg>`;
}

// Marks the words that are not in the printed text, by their longest common run.
function changed(before, after) {
  const a = before.split(/(\s+)/), b = after.split(/(\s+)/);
  const t = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const out = [];
  for (let i = 0, j = 0; j < b.length; ) {
    if (i < a.length && a[i] === b[j] && t[i][j] === t[i + 1][j + 1] + 1) { out.push([b[j++], false]); i++; }
    else if (i < a.length && t[i + 1][j] >= t[i][j + 1]) i++;
    else out.push([b[j++], true]);
  }
  return out;
}

function write(el, print) {
  const parts = changed(print, el.textContent);
  el.replaceChildren(...parts.reduce((nodes, [text, hand]) => {
    const last = nodes.at(-1);
    if (last && (last.nodeType === 1) === hand) last.textContent += text;
    else nodes.push(hand ? Object.assign(document.createElement("span"), { className: "hand", textContent: text }) : document.createTextNode(text));
    return nodes;
  }, []));
}

function caret(el, to) {
  const s = getSelection();
  if (to === undefined) {
    if (!s.rangeCount) return 0;
    const r = s.getRangeAt(0).cloneRange();
    r.setStart(el, 0);
    return r.toString().length;
  }
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let node, left = to;
  while ((node = walk.nextNode())) {
    if (left <= node.length) return s.collapse(node, left);
    left -= node.length;
  }
}

// Lets a person type in printed text. Their words take the handwritten face while they type.
export function editable(el, print, { limit, done }) {
  write(el, print);
  if (!el.isContentEditable) return;
  let good = el.textContent, start = good;
  el.onfocus = () => { start = good = el.textContent; };
  el.oninput = () => {
    const at = caret(el);
    if (el.textContent.length > Math.max(limit, print.length)) el.textContent = good;
    good = el.textContent;
    write(el, print);
    caret(el, Math.min(at, good.length));
  };
  el.onkeydown = (e) => {
    if (e.key === "Escape") el.textContent = start;
    if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); e.stopPropagation(); el.blur(); }
  };
  el.onblur = () => done(el.textContent.trim());
}
