import { day, esc, full, post } from "./words.js";

const face = (name, more = "") => `style="font-family:${name};font-size:10.5pt;${more}"`;

// The note as a plain table, which Word, Outlook and Google Docs all keep.
export async function copyForWord({ data, state, person, text, sum, approval }) {
  const rows = state.lines.filter((l) => l.own || (l.id && !l.struck)).map((l) => {
    const p = person(l);
    if (!p) return `<tr><td valign="top" ${face("Georgia")}>${l.n}</td><td valign="top" ${face("Georgia")}>${esc(l.own)}</td><td></td></tr>`;
    const f = p.facts[0];
    return `<tr><td valign="top" ${face("Georgia")}>${l.n}</td><td valign="top" ${face("Georgia")}><b>${esc(full(p))}</b>, ${esc(post(p))}. ${esc(l.reason ?? p.reason)}</td>
      <td valign="top" ${face("Calibri", "color:#444")}>${f.source ? `“${esc(f.quote)}” ${esc(f.source.name)}, ${day(f.source.date)}.` : "No page says this."}</td></tr>`;
  }).join("");
  const html = `<p ${face("Georgia")}>To: ${esc(data.event.host_title)}<br>${day(Date.now())}</p><h1 style="font-family:Georgia;font-size:17pt">${esc(data.event.title)}</h1>
    <p ${face("Georgia")}>${esc(text)}</p><p ${face("Georgia")}>${esc(sum)}</p><table cellpadding="4">${rows}</table>${state.signed ? `<p ${face("Georgia")}>${esc(approval)} ${esc(state.signed.name)}</p>` : ""}`;
  const plain = new DOMParser().parseFromString(html.replace(/<\/(p|tr|h1)>/g, "$&\n"), "text/html").body.textContent;
  await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([plain], { type: "text/plain" }) })]);
}
