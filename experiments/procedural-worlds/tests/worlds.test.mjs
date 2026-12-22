// Procedural worlds: pictures with no patch the sample lacks, flats one could
// live in, houses whose pieces cover their walls exactly, and cities whose
// plots do not overlap.
import { agree, clearings, design, overlap, shared, Solver, squarify } from "../interiors/flat.ts";
import { area, City, half, inset, lengthways, middle } from "../city/lots.ts";
import { derive, place, repeat, RULES, split, STYLES } from "../shape-grammar/grammar.ts";
import { random } from "../shared/kit.ts";
import { learn, PATCH, SAMPLES, Wave } from "../wave-function-collapse/wfc.ts";

let failures = 0;
const check = (ok, what) => {
  if (!ok) {
    failures++;
    console.log("FAIL:", what);
  }
};
const near = (a, b, tolerance, what) => check(Math.abs(a - b) <= tolerance, `${what}: ${a} against ${b}`);

// ---- Wave function collapse
for (const [name, { sample }] of Object.entries(SAMPLES)) {
  const p = learn(sample);
  // If b may lie to the right of a, a may lie to the left of b.
  let both = true;
  p.fits.forEach((f, d) => f.forEach((l, a) => l.forEach((b) => (both &&= p.fits[(d + 2) % 4][b].includes(a)))));
  check(both, `${name}: fitting goes both ways`);
  let done = 0;
  for (let seed = 1; seed <= 4; seed++) {
    const w = new Wave(p, 26, 20, false, seed);
    while (w.state === "going") w.step();
    if (w.state !== "done") continue;
    done++;
    const known = new Set(p.list.map((q) => q.join()));
    for (let y = 0; y + PATCH <= 20; y++) {
      for (let x = 0; x + PATCH <= 26; x++) {
        const q = Array.from({ length: PATCH * PATCH }, (_, i) => w.colour((y + Math.floor(i / PATCH)) * 26 + x + (i % PATCH)));
        check(known.has(q.join()), `${name}: every patch is one of the sample's`);
      }
    }
  }
  check(done > 0, `${name} can be settled`);
}
{
  const p = learn(SAMPLES.Islands.sample);
  const w = new Wave(p, 20, 20, true, 3);
  check(w.insist(210, 1), "one may ask for a wood");
  while (w.state === "going") w.step();
  check(w.state !== "done" || w.colour(210) === 1, "and gets it");
  const flat = learn({ w: 4, h: 4, at: new Array(16).fill(0), loops: true, turns: 8 });
  check(flat.list.length === 1 && flat.often[0] === 128, "a plain sample has one patch, seen everywhere");
}
// ---- Flats
{
  const cut = squarify([6, 6, 4, 3, 2, 2, 1], { x: 0, y: 0, w: 6, h: 4 });
  [6, 6, 4, 3, 2, 2, 1].forEach((a, i) => near(cut[i].w * cut[i].h, a, 1e-9, "each part has its area"));
  for (let i = 0; i < cut.length; i++) for (let j = 0; j < i; j++) check(!overlap(cut[i], cut[j]), "parts do not overlap");
  near(shared({ x: 0, y: 0, w: 2, h: 3 }, { x: 2, y: 1, w: 2, h: 5 }).long, 2, 1e-9, "shared wall");
  for (let seed = 1; seed <= 12; seed++) {
    const plan = design(1 + (seed % 3), seed % 2 === 0, seed);
    check(plan.rooms.length >= 5, "a plan is found");
    // From the front door one can walk to every room without going through a bedroom.
    const seen = new Set([plan.doors.find((d) => d.b < 0).a]);
    for (let k = 0; k < 8; k++) for (const d of plan.doors) if (d.b >= 0) for (const [a, b] of [[d.a, d.b], [d.b, d.a]]) if (seen.has(a) && plan.rooms[a].use !== "bedroom" && plan.rooms[a].use !== "bath") seen.add(b);
    check(seen.size === plan.rooms.length, "every room can be reached");
    check(plan.rooms.every((r, i) => r.use === "bath" || r.use === "hall" || plan.windows.some((w) => w.room === i)), "and has a window");
    plan.rooms.forEach((r, i) => {
      const c = clearings(plan, i);
      const s = new Solver(r, c.doors, c.windows, random(seed * 10 + i));
      for (let k = 0; k < 20000 && s.state === "going"; k++) s.step();
      check(s.state !== "going", "the search ends");
      const at = s.pieces.map((_, k) => s.options[k][s.chosen[k]]);
      at.forEach((a, k) => {
        check(a.x >= r.x && a.y >= r.y && a.x + a.w <= r.x + r.w + 1e-6 && a.y + a.h <= r.y + r.h + 1e-6, "furniture is in its room");
        check(!c.doors.some((d) => overlap(a, d)), "and clear of the doors");
        for (let q = 0; q < k; q++) check(agree(s.pieces[k], a, s.pieces[q], at[q]), `${s.pieces[k].name} and ${s.pieces[q].name} agree`);
      });
    });
  }
}
// ---- Houses
{
  check(split(10, [2, -1, -3, 1]).map((v) => v[1].toFixed(2)).join() === "2.00,1.75,5.25,1.00", "fixed parts and shares");
  near(repeat(10, 3).reduce((a, v) => a + v[1], 0), 10, 1e-12, "repeats fill the length");
  const shape = { name: "Bay", at: [0, 0, 0], size: [2.3, 3.2, 0.4], turn: 0, level: 0, floor: 1, no: 0, last: false };
  const bay = RULES.Bay(shape, { style: STYLES["Brick tenement"], floors: 4, seed: 1 }, () => 0.9).filter((s) => s.name === "Wall" || s.name === "Window");
  near(bay.reduce((a, s) => a + s.size[0] * s.size[1], 0), 2.3 * 3.2, 1e-9, "wall and window cover the bay");
  for (const [name, style] of Object.entries(STYLES)) {
    const plot = { name: "Plot", at: [-8, 0, 6], size: [16, 1, 12], turn: 0, level: 0, floor: 0, no: 0, last: true };
    const brief = { style, floors: name === "Glass tower" ? 14 : 3, seed: 2 };
    const whole = derive(plot, brief, 9);
    check(whole.parts.every((p) => !(p.name in RULES)), `${name}: every rule is worked out`);
    check(whole.parts.every((p) => p.size.every((v) => v > 0)), "no part is nothing");
    // The four fronts look outwards, one each way.
    const fronts = derive(plot, brief, 2).parts.filter((p) => p.name === "Front");
    const mid = derive(plot, brief, 1).parts[0];
    for (const f of fronts.slice(-4)) {
      const c = place(f, f.size[0] / 2, 0, 0);
      const out = place(f, f.size[0] / 2, 0, -1);
      const m = fronts.slice(-4).reduce((a, q) => { const v = place(q, q.size[0] / 2, 0, 0); return [a[0] + v[0] / 4, a[1] + v[2] / 4]; }, [0, 0]);
      check(Math.hypot(out[0] - m[0], out[2] - m[1]) > Math.hypot(c[0] - m[0], c[2] - m[1]), `${name}: fronts face outwards`);
    }
    check(mid !== undefined && new Set(fronts.map((f) => f.turn)).size === 4, "fronts on all sides");
    check(JSON.stringify(derive(plot, brief, 9).parts) === JSON.stringify(whole.parts), "the same house again");
  }
}
// ---- Cities
{
  const square = [[0, 0], [4, 0], [4, 2], [0, 2]];
  near(area(half(square, [1, 0], [0, 1])), 2, 1e-12, "half of a shape");
  near(area(inset(square, 0.5)), 3, 1e-12, "drawn in");
  near(area(inset([...square].reverse(), 0.5)), 3, 1e-12, "whichever way round it goes");
  check(Math.abs(lengthways(square).d[0]) === 1 && lengthways(square).long === 4, "the longer way");
  near(middle([[0, 0], [1, 0], [2, 0], [4, 0], [4, 2], [0, 2]])[0], 2, 1e-12, "the middle by area");
  for (const layout of ["Grid", "Rings and rays", "Old town"]) {
    const c = new City(600, { block: 7000, stray: 0.5, layout, tall: 40, falloff: 130, parks: 0.06 }, 2);
    for (let k = 0; k < 20000 && !c.done; k++) c.step();
    check(c.done && c.lots.length > 300, `${layout}: all is cut`);
    // No point of the land lies on two plots.
    const rand = random(8);
    const holds = (p, x, y) => {
      const s = p.map((a, i) => { const b = p[(i + 1) % p.length]; return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]); });
      return s.every((v) => v > 0) || s.every((v) => v < 0);
    };
    let twice = 0;
    let on = 0;
    for (let k = 0; k < 1500; k++) {
      const [x, y] = [(rand() - 0.5) * 600, (rand() - 0.5) * 600];
      const n = c.lots.filter((l) => holds(l.shape, x, y)).length;
      if (n > 1) twice++;
      if (n > 0) on++;
    }
    check(twice === 0, `${layout}: plots do not overlap (${twice})`);
    check(on > 450, "and there are plots nearly everywhere");
    const near_ = c.lots.filter((l) => l.floors && Math.hypot(...middle(l.shape)) < 90).reduce((a, l, _, q) => a + l.floors / q.length, 0);
    const far = c.lots.filter((l) => l.floors && Math.hypot(...middle(l.shape)) > 220).reduce((a, l, _, q) => a + l.floors / q.length, 0);
    check(near_ > 2 * far, "it is higher in the middle");
  }
}

console.log(`procedural-worlds: ${failures} failures`);
if (failures > 0) process.exit(1);
