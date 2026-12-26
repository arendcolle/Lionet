// node design/1-table/check.mjs: the rules of the sentence and the geometry of the plans.
import assert from "node:assert/strict";
import { arrange, share, sides } from "./room.js";
import { lack, count } from "./sentence.js";

const seats = [{ kind: "port_leader", label: "Port leaders", count: 2, why: "Ports." }, { kind: "press", label: "Press", count: 1, why: "News." }];
const p = (id, kind, org, more = {}) => ({ id, name: id, kind, org, link: null, known: null, history: [], ...more });
const [a, b, c] = [p("a", "port_leader", "X", { link: "Ghent", known: {} }), p("b", "port_leader", "X"), p("c", "press", "Y")];
const say = (invited, waiting = [], more = {}) => {
  const l = lack({ seats, invited, waiting, places: 3, open: 3 - invited.length, finished: true, stage: null, fine: [], ...more });
  return l.before + (l.key || "") + (l.after || "");
};
assert.equal(say([], [], { finished: false }), "Three places, and nobody in the room yet.");
assert.equal(say([a], [c]), "Nobody from the press yet.");
assert.equal(say([a, b], []), "Nobody from the press.");
assert.equal(say([a, b, c]), "Two people from X.");
assert.equal(say([a, b, c], [], { fine: ["org X"] }), "Three places, three people.");
assert.equal(say([p("d", "port_leader", "Z"), c]), "Nobody here has a tie with Flanders.");
assert.equal(say([a, c], [b]), "One port leader is still missing.");
assert.equal(say([a, c]), "One place stays empty.");
assert.equal(say([a, c], [b], { stage: [null] }), "Nobody on the stage yet.");
assert.equal(count(84), "eighty-four");
assert.deepEqual(lack({ seats, invited: [a, p("e", "press", "V", { known: {} })], waiting: [b, c], places: 3, open: 1, finished: true, stage: null, fine: [] }).wanted, ["b", "c"]);

assert.deepEqual(sides([3, 3, 2, 2, 1, 1]), [0, 2, 4]);
for (const n of [2, 6, 12, 16, 41, 84]) assert.equal(share([3, 3, 2, 2, 1, 1], n).reduce((x, y) => x + y), n);
for (const plan of ["panel", "reception", "mentor", "trade"]) for (let n = 1; n <= 40; n++) for (const width of [124, 224, 344]) {
  const { s, at, w } = arrange(plan, n, { width, rows: 2 });
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
    const far = Math.max(Math.abs(at[i][0] - at[j][0]), Math.abs(at[i][1] - at[j][1]));
    assert.ok(far >= s, `${plan} ${n}: two places overlap`);
  }
  assert.ok(w <= width || s === 16, `${plan} ${n} is wider than ${width}`);
}
console.log("OK: the sentence follows its rules and no two places overlap");
