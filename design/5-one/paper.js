import { cautions, history } from "./record.js";
import { because, empty, invited, places, unseen } from "./state.js";
import { capital, formal, longDate, longWeekday, number, plural, safe, surname } from "./words.js";

// Fills the page that only the printer sees: the guest list with reasons, or the contact sheet.
export function fillPaper(paper, what, { data, brief, s, strips, frameHtml }) {
  const { event } = data;
  const head = `<header><h1>${safe(event.title)}</h1><p>${safe(event.city)}, ${longWeekday(brief.date)}, ${brief.time}</p></header>`;
  if (what === "sheet") {
    paper.innerHTML = `${head}${strips.rows.map(({ seat, n, left, people }) => `<section class="strip"><h2>${safe(seat.label)}<span>${n} of ${seat.count - left}</span></h2><ul>${people.map((p) => `<li>${frameHtml(p, s, strips.word(p))}</li>`).join("")}</ul></section>`).join("")}
      ${strips.not.length ? `<section class="strip not"><h2>Looked at, not proposed</h2><ul>${strips.not.map((p) => `<li><span class="shot"><span class="who">${safe(p.name)}</span><span class="job">${safe(p.reason)}</span></span></li>`).join("")}</ul></section>` : ""}`;
    return;
  }
  const answer = (id) => {
    const p = s.people[id];
    if (p.came === true) return "Came";
    if (p.came === false) return "Did not come";
    return p.answer === "comes" ? "Comes" : p.sent ? "No answer yet" : "";
  };
  const record = (p) => [p.known && `Known to ${data.colleague[p.known.by].name}`, history(p), ...cautions(data, s, p), p.flags.includes("speaks Dutch") && "Speaks Dutch"].filter(Boolean).map((x) => `${safe(x)}.`).join(" ");
  const ids = invited(s);
  const regrets = Object.keys(s.people).filter((id) => s.people[id].mark === "regrets");
  const passed = Object.keys(s.people).filter((id) => s.people[id].mark === "no" && !s.people[id].by && because(s.people[id]));
  const crossed = Object.keys(s.people).filter((id) => s.people[id].mark === "no" && s.people[id].by);
  const host = event.host_title.split(" ")[0].toLowerCase();
  const fresh = unseen(s).length < ids.length ? unseen(s) : [];
  const blank = places(s) - ids.length;
  paper.innerHTML = `${head}
    <p class="to">For the ${safe(event.host_title.toLowerCase())}. ${capital(plural(ids.length, "guest", "guests"))}${blank > 0 ? `, ${plural(blank, "place", "places")} ${empty(s) === blank ? "left empty" : "open"}` : ""}. ${longDate(s.today)}.${s.writing ? "" : " Cross out a name and write why beside it."}</p>
    <div class="guests">${s.seats.flatMap((seat) => invited(s, seat.kind).map((id) => data.person[id]).sort((a, b) => surname(a).localeCompare(surname(b))).map((p) => {
      const [f] = p.facts;
      return `<article><div><h3>${safe(formal(p))}</h3><p>${safe(p.role)}<br>${safe(p.org === "Independent" ? "Works independently" : p.org)}, ${safe(p.city)}</p></div>
        <div><p class="reason">${safe(p.reason)}${p.link ? ` ${safe(p.link)}` : ""}</p><p class="small">${capital(f.state)}${f.source ? `: ${safe(f.source.name)}, ${longDate(f.source.date)}` : ": I could not find a page that says this"}. ${record(p)}</p></div>
        <div class="place"><p>${safe(seat.label)}</p>${fresh.includes(p.id) ? '<p class="answer">New on the list</p>' : ""}${s.stage?.includes(p.id) ? "<p>On stage</p>" : ""}${answer(p.id) ? `<p class="answer">${answer(p.id)}</p>` : ""}</div></article>`;
    })).join("")}</div>
    ${regrets.length ? `<p class="also"><b>Sent regrets:</b> ${regrets.map((id) => safe(formal(data.person[id]))).join(", ")}.</p>` : ""}
    ${passed.length ? `<p class="also"><b>Not this time:</b> ${passed.map((id) => `${safe(data.person[id].name)} (${because(s.people[id]).toLowerCase()})`).join(", ")}.</p>` : ""}
    ${crossed.length ? `<p class="also"><b>Crossed out by the ${host}:</b> ${crossed.map((id) => `${safe(data.person[id].name)}${because(s.people[id]) ? ` (${safe(because(s.people[id]))})` : ""}`).join(", ")}.</p>` : ""}`;
}
