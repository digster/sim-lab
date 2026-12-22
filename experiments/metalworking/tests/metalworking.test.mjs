// Metalworking: springback and residual stress against beam theory, metal
// that keeps its volume and pushes back as plasticity says it should, a
// quenched bar whose stresses balance, and castings that freeze as
// Chvorinov's rule says.
import { ALONG, Bar, LAYERS } from "../bend/bar.ts";
import { block, COLD, DT, floor, Metalwork } from "../forge/flow.ts";
import { SCENES } from "../forge/scenes.ts";
import { ALLOYS, H, HOLE, METAL, Mould, W } from "../casting/mould.ts";
import { pattern, PARTS } from "../casting/parts.ts";
import { BATHS, RINGS, Round, STEELS } from "../quench/round.ts";
import { metal, METALS, strong } from "../shared/metal.ts";

let failures = 0;
const check = (ok, what) => {
  if (!ok) {
    failures++;
    console.log("FAIL:", what);
  }
};
const near = (a, b, tolerance, what) => check(Math.abs(a - b) <= tolerance, `${what}: ${a} against ${b}`);

// ---- Bending
{
  const steel = metal("Mild steel");
  const bar = new Bar(steel, 0.4, 0.01);
  bar.pull(ALONG, 0.4, 0.002, 1e5);
  // A light pull bends it as a springy cantilever: F L³ / 3EI. (Layers taken at their middles make it 0.1% softer.)
  const EI = (steel.young * bar.wide * bar.thick ** 3) / 12;
  near((bar.force[1] * bar.length ** 3) / (3 * EI) / bar.y[ALONG], 1, 0.03, "elastic cantilever");
  bar.free();
  near(bar.turned(), 0, 1e-6, "a light pull leaves nothing");
  // Bent far, the moment climbs past the first yield by the shape factor 1.5, and hardening adds a little.
  const arc = (a) => [(0.4 / a) * Math.sin(a), (0.4 / a) * (1 - Math.cos(a))];
  let most = 0;
  for (let i = 1; i <= 80; i++) {
    bar.pull(ALONG, ...arc((i / 80) * 1.4), 2e5);
    most = Math.max(most, bar.moment[0]);
  }
  const first = (steel.yield * bar.wide * bar.thick ** 2) / 6;
  check(most > 1.5 * first && most < 1.8 * first, `fully plastic moment: ${most / first} of the first yield's`);
  const held = Float64Array.from(bar.curve);
  const moment = Float64Array.from(bar.moment);
  bar.free();
  // What it springs back by is the moment it held, over its stiffness.
  near(held[2] - bar.curve[2], moment[2] / EI, (0.05 * moment[2]) / EI, "springback");
  check(bar.stress[LAYERS - 1] < 0 && bar.stress[3] > 0, "the stretched face ends up squeezed, and the core pulled");
  check(bar.moment.every((m) => Math.abs(m) < 1e-3 * first), "let go, no moment is left");
  // Heating eases what was locked in.
  const before = Math.abs(bar.stress[LAYERS - 1]);
  bar.hot.fill(700);
  bar.free();
  check(Math.abs(bar.stress[LAYERS - 1]) < 0.65 * before, "red heat relieves stress");
}
// Red-hot metal has lost most of its strength and only half its spring, so it stays where it is put.
{
  const back = (temperature) => {
    const bar = new Bar(metal("Mild steel"), 0.4, 0.008);
    bar.hot.fill(temperature);
    for (let i = 1; i <= 60; i++) bar.pull(ALONG, (0.4 / (i / 40)) * Math.sin(i / 40), (0.4 / (i / 40)) * (1 - Math.cos(i / 40)), 2e5);
    const held = bar.turned();
    bar.free();
    return held - bar.turned();
  };
  check(back(900) < 0.25 * back(20) && back(900) > 0, `springback hot and cold: ${back(900)} and ${back(20)}`);
}
check(METALS.every((m) => strong(20, m) === 1 && strong(m.melts, m) < 0.01), "metals are strong cold and nothing when they melt");

// ---- Forging
{
  const press = (temperature, rub, frames) => {
    const w = new Metalwork(metal("Mild steel"), 1600);
    w.block(48, 6, 68, 20, temperature);
    let y = 20.5;
    const tool = { near: block(() => [20, y, 96, y + 12], 1), vx: 0, vy: -0.006, rub, push: [0, 0] };
    w.tools = [{ near: floor(6), vx: 0, vy: 0, rub, push: [0, 0] }, tool];
    for (let i = 0; i < frames; i++) w.run(20, () => (y -= 0.006 * DT));
    return { w, tool, y };
  };
  const { w, tool } = press(1100, 0.3, 90);
  let size = 0;
  let [lo, hi, top] = [Infinity, 0, 0];
  for (let p = 0; p < w.count; p++) {
    size += w.size[p] / w.count;
    lo = Math.min(lo, w.x[p]);
    hi = Math.max(hi, w.x[p]);
    top = Math.max(top, w.y[p]);
  }
  near(size, 1, 0.01, "forged metal keeps its volume");
  near(((hi - lo + 0.5) * (top - 6 + 0.25)) / (20 * 14), 1, 0.12, "what it loses in height it gains in length");
  // A squashed block pushes back with its width times 2/√3 of its strength, and more for hardening and rubbing.
  const least = 1.155 * COLD * strong(1100, w.metal) * (hi - lo);
  check(tool.push[1] > least && tool.push[1] < 4 * least, `push of hot metal: ${tool.push[1] / least} times the least`);
  const cold = press(20, 0.3, 90);
  check(cold.tool.push[1] > 15 * tool.push[1], "cold metal pushes back far harder");
  check(Math.max(...cold.w.hot.subarray(0, cold.w.count)) > 40, "work warms it");
  for (const [name, make] of Object.entries(SCENES)) {
    const scene = make({ metal: metal("Mild steel"), heat: 1100, rub: 0.35, gap: 0.6 });
    scene.work.run(60, scene.move);
    scene.work.heat(0.05, { x: 50, y: 30, rate: 900 });
    let fine = true;
    for (let p = 0; p < scene.work.count; p++) fine &&= Number.isFinite(scene.work.x[p] + scene.work.y[p] + scene.work.hot[p]);
    check(fine && scene.work.count > 800, `${name} runs`);
  }
  // Heat put in is heat found: with nothing to lose it to, the average does not drift while it spreads.
  const h = new Metalwork(metal("Copper"), 2000);
  h.block(40, 20, 60, 40, 300);
  for (let p = 0; p < h.count; p++) if (h.x[p] < 50) h.hot[p] = 320;
  const mean = () => h.hot.subarray(0, h.count).reduce((a, b) => a + b, 0) / h.count;
  const was = mean();
  h.heat(0.2, null);
  check(was - mean() < 0.6 && was - mean() >= 0, `heat is only lost through the faces: ${was - mean()}`);
}

// ---- Quenching
{
  const quench = (steel, bath, wide, from = 860) => {
    const bar = new Round(wide, from, STEELS[steel], BATHS[bath]);
    for (let i = 0; i < 9000 && Math.max(...bar.hot) > 25; i++) bar.cool(bar.pace(5));
    return bar;
  };
  const skin = RINGS - 1;
  const plain = quench("Stainless (never changes)", "Water", 0.04);
  let total = 0;
  let size = 0;
  let round = 0;
  for (let i = 0; i < RINGS; i++) {
    total += plain.stress[2][i] * plain.middle(i);
    size += Math.abs(plain.stress[2][i]) * plain.middle(i);
    round += plain.stress[1][i];
  }
  near(total / size, 0, 1e-6, "with nothing pulling the bar its stresses cancel");
  check(Math.abs(round) < 1e-2 * plain.stress[1].reduce((a, b) => a + Math.abs(b), 0), "so do those round it, across any cut");
  check(plain.stress[2][skin] < -100e6 && plain.stress[2][0] > 100e6, "shrinking alone leaves the skin squeezed");
  check(Math.abs(quench("Stainless (never changes)", "Air", 0.03).stress[2][skin]) < 5e6, "slow cooling leaves next to nothing");
  const mild = quench("Stainless (never changes)", "Water", 0.04, 150).stress[2][skin];
  check(mild > 0.8 * plain.stress[2][skin], `a cooler start leaves less: ${mild} against ${plain.stress[2][skin]}`);
  const thin = quench("Alloy steel", "Water", 0.01);
  const thick = quench("Alloy steel", "Water", 0.08);
  check(thin.martensite[0] > 0.9 && thin.stress[2][skin] > 100e6, "hardened right through, the skin is pulled");
  check(thick.martensite[0] < 0.75 && thick.stress[2][skin] < -300e6, "hardened outside only, it is squeezed");
  check(thin.hardness(skin) > 550 && plain.hardness(skin) < 200, "martensite is hard");
  const locked = Math.abs(thick.stress[2][skin]);
  thick.oven = 600;
  for (let i = 0; i < 4000 && (Math.abs(thick.hot[0] - 600) > 4 || Math.abs(thick.hot[skin] - 600) > 4); i++) thick.cool(thick.pace(5));
  check(Math.abs(thick.stress[2][skin]) < 0.4 * locked, "tempering eases it");
}

// ---- Casting
{
  const plate = (thick) => {
    const m = new Mould(ALLOYS[1]);
    for (let y = 40 - thick / 2; y < 40 + thick / 2; y++) for (let x = 20; x < 124; x++) m.kind[y * W + x] = METAL;
    m.pour();
    for (let i = 0; i < 3000 && m.frozen() < 1; i++) {
      m.run(10);
      m.feed();
    }
    return m;
  };
  const a = plate(6);
  const b = plate(12);
  near(b.time / a.time, 4, 0.5, "twice as thick takes four times as long (Chvorinov)");
  // And by his constant: (π/4) (ρ (L + c ΔT) / ΔT_mould)² / (k ρ c of sand), in s/m².
  const steel = ALLOYS[1];
  const heat = steel.density * (steel.latent + steel.heat * (steel.pour - steel.ends));
  const constant = ((Math.PI / 4) * (heat / (1480 - 20)) ** 2) / (1 * 1.7e6);
  near(a.time / (6 * 0.0025 * 0.5) ** 2 / constant, 1, 0.35, "freezing time by theory");
  const holes = (name, feeder) => {
    const p = pattern(name, feeder, false);
    const m = new Mould(steel);
    m.kind.set(p.kind);
    m.pour();
    for (let i = 0; i < 3000 && m.frozen() < 1; i++) {
      m.run(20);
      m.feed();
    }
    let [part, spare, size, all] = [0, 0, 0, 0];
    for (let i = 0; i < W * H; i++) {
      if (p.kind[i] !== METAL) continue;
      all++;
      if (!p.feeder[i]) size++;
      if (m.kind[i] === HOLE) p.feeder[i] ? spare++ : part++;
    }
    check(part + spare <= steel.shrinks * all + 2, `${name}: holes are no more than the metal shrank`);
    return part / size;
  };
  check(Object.keys(PARTS).length === 5, "five patterns");
  for (const name of ["Plate with a boss", "Bracket"]) {
    check(holes(name, false) > 0.015, `${name} without a feeder has a hole in it`);
    check(holes(name, true) < 0.0015, `${name} with a feeder is sound`);
  }
}

console.log(`metalworking: ${failures} failures`);
if (failures > 0) process.exit(1);
