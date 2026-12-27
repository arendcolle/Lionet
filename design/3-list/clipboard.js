// Text in and out of Excel. Excel copies cells with tabs between them and puts quotes only around a cell with a line break or a tab in it.

export function parse(text) {
  const src = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const mark = separator(src);
  const lines = [[]];
  let at = 0;
  for (;;) {
    const cell = quoted(src, at, mark) || plain(src, at, mark);
    lines.at(-1).push(cell.text);
    at = cell.end;
    if (at >= src.length) break;
    if (src[at] === "\n") lines.push([]);
    at += 1;
  }
  while (lines.length && lines.at(-1).every((c) => !c.trim())) lines.pop();
  const width = Math.max(0, ...lines.map((l) => l.length));
  return lines.map((l) => [...l, ...Array(width - l.length).fill("")]);
}

function separator(src) {
  const outside = src.replace(/"[^"]*"/g, "");
  if (outside.includes("\t")) return "\t";
  const lines = outside.split("\n").filter((l) => l.trim());
  return [";", ","].find((m) => lines.filter((l) => l.includes(m)).length > lines.length / 2) || "\t";
}

function plain(src, at, mark) {
  let end = at;
  while (end < src.length && src[end] !== mark && src[end] !== "\n") end += 1;
  return { text: src.slice(at, end), end };
}

function quoted(src, at, mark) {
  if (src[at] !== '"') return null;
  let close = src.indexOf('"', at + 1);
  while (close > -1 && src[close + 1] === '"') close = src.indexOf('"', close + 2);
  if (close < 0 || ![undefined, mark, "\n"].includes(src[close + 1])) return null;
  const inside = src.slice(at + 1, close);
  // In a copied range "Kit" is a nickname in quotes, because Excel would not have added them.
  if (mark === "\t" && !/[\t\n"]/.test(inside)) return null;
  return { text: inside.replaceAll('""', '"'), end: close + 1 };
}

export function toText(lines) {
  const cell = (c) => (/[\t\n]|^"/.test(c) ? `"${c.replaceAll('"', '""')}"` : c);
  return lines.map((l) => l.map(cell).join("\t")).join("\r\n");
}

// Excel prefers this form. It keeps line breaks inside a cell, and +32 or 0475 stays text.
export function toHtml(lines) {
  const safe = (c) => c.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\n", '<br style="mso-data-placement:same-cell">');
  const cell = (c) => `<td${/^[=+\-@]|^0\d|^\d{12,}$/.test(c) ? " style=\"mso-number-format:'\\@'\"" : ""}>${safe(c)}</td>`;
  return `<meta charset="utf-8"><table>${lines.map((l) => `<tr>${l.map(cell).join("")}</tr>`).join("")}</table>`;
}
