// Run with: node design/3-list/check.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse, toHtml, toText } from "./clipboard.js";
import { check, EXTRA, finish, forExcel, needsYou, read } from "./rows.js";
import { sheet } from "./view.js";

const data = JSON.parse(readFileSync(new URL("../shared/event.json", import.meta.url), "utf8"));
data.person = Object.fromEntries(data.people.map((p) => [p.id, p]));
const states = (list) => Object.fromEntries(list.rows.filter((r) => r.check).map((r) => [r.n, r.check.state]));

// Quoted cells with a line break, doubled quotes, a nickname in quotes, an inch mark, a short line and Windows line ends.
const messy = 'Name\tRemark\r\n"Rosalind\nKetteridge"\t"said ""call\nmy office"""\r\n"Kit" Larsen\t6" plaque\r\n"Kit"\r\n';
assert.deepEqual(parse(messy), [["Name", "Remark"], ["Rosalind\nKetteridge", 'said "call\nmy office"'], ['"Kit" Larsen', '6" plaque'], ['"Kit"', ""]]);
assert.deepEqual(parse(toText(parse(messy))), parse(messy));
assert.deepEqual(read(" \n\n").rows, []);
assert.deepEqual(parse('Naam;Stad\n"Maes; Liesbet";Gent\n'), [["Naam", "Stad"], ["Maes; Liesbet", "Gent"]]);
assert.match(toHtml([["+32 475", "a\nb"]]), /mso-number-format.*same-cell/);

const fields = ["name", "title", "organisation", "city", "email", "remark"];
const expected = Object.fromEntries(data.old_list_check.map((c) => [c.row, c.state]));

// With a header and without, the columns in their own order and shuffled.
for (const order of [fields, ["remark", "email", "city", "organisation", "title", "name"], ["organisation", "remark", "name", "city", "title", "email"]]) {
  for (const header of [true, false]) {
    const lines = data.old_list.map((r) => order.map((f) => (f === "organisation" ? r[f].replace(" of ", "\nof ") : r[f])));
    const list = read(toText(header ? [order, ...lines] : lines));
    assert.deepEqual(list.roles, order.map((f) => (f === "email" ? "mail" : f)), `${order} ${header}`);
    check(list, data);
    assert.deepEqual(states(list), expected);
    const back = parse(toText(forExcel(list, finish(list, new Map()), "2026-12-26")));
    assert.deepEqual(back.map((l) => l.slice(0, 6)), header ? [order, ...lines] : lines);
    assert.ok(back.every((l) => l.length === 9));
  }
}

// First and last name apart, Dutch headers, a title line above, an empty row in the middle.
const split = data.old_list.map((r) => [r.name.split(" ").slice(1).join(" "), r.name.split(" ")[0], r.organisation]);
const dutch = read(toText([["Gastenlijst 2025", "", ""], ["Achternaam", "Voornaam", "Bedrijf"], ...split.slice(0, 6), ["", "", ""], ...split.slice(6)]));
check(dutch, data);
assert.deepEqual(dutch.roles, ["last", "first", "organisation"]);
assert.equal(dutch.rows.filter(needsYou).length, 11);
assert.equal(dutch.rows.find((r) => r.check?.state === "duplicate").check.twin, 14);

// Every decision on the example, and the result pasted back in.
const list = read(toText([["Name", "Title", "Organisation", "City", "E-mail", "Remark"], ...data.old_list.map((r) => fields.map((f) => r[f]))]));
check(list, data);
const decided = new Map([["r3", "take"], ["r4", "take"], ["r5", "keep"], ["r8", "take"], ["r9", "take"], ["r13", "take"], ["r17", "job"], ["r18", "off"], ["r19", "else"], ["r20", "keep"], ["r21", "off"]]);
const lines = forExcel(list, finish(list, decided), "2026-12-26");
const find = (name) => lines.find((l) => l[0] === name);
assert.deepEqual(lines[0].slice(6), EXTRA);
assert.equal(lines.length, 1 + 20 - 4 + 1);
assert.equal(find("Ingrid Oyelaran-Shaw")[2], "Greyseal Wind");
assert.equal(find("Tobias Achebe-Fontaine")[2], "South Coast Port Council");
assert.equal(find("Rosalind Ketteridge")[5], "dean's office books diary; from business card");
assert.deepEqual(find("Rowan Vasquez-Lindqvist").slice(1, 6), ["Dr", "Narrows Bay Port Corporation", "Providence", "", "CEO - top table"]);
assert.ok(!lines.some((l) => l.join().includes("gsato@")) && !find("Augustin Fairweather") && find("Amara Delacroix-Hale"));
const again = read(toText(lines));
check(again, data);
assert.equal(again.rows.find((r) => r.cells[0] === "Ingrid Oyelaran-Shaw").check.state, "right");
assert.equal(forExcel(again, finish(again, new Map()), "2026-12-26")[0].length, 9);

// Enter never takes a row off or merges it.
const row = new Map(list.rows.filter((r) => r.check).map((r) => [`r${r.n}`, r]));
const m = { S: { stage: "check" }, list, shown: [0], row, reached: new Set(row.keys()), later: new Set(), lines: finish(list, new Map()) };
const enter = (open, offer) => String(sheet({ ...m, open, offer }).bodies.find((b) => b.key === open).html).match(/data-do="(\w+)"[^>]*data-main/)[1];
assert.deepEqual([...row].filter(([, r]) => needsYou(r)).map(([key]) => enter(key)), ["take", "take", "take", "take", "take", "later", "person", "later", "later", "later", "later"]);
assert.equal(enter("r19", true), "later");

// A guest with a place at the event is marked in Excel, and nobody else is.
const marked = forExcel(list, finish(list, decided, [], new Map([["r2", "invite"], ["r4", "regrets"]])), "2026-12-26").map((l) => l[6].split(".")[0]);
assert.deepEqual([marked[1], marked[3], marked.filter((w) => ["Invited", "Comes", "Sent regrets"].includes(w)).length], ["Invited", "Sent regrets", 2]);
console.log("OK: paste, columns, decisions, Enter and the way back");
