/// <reference path="../../../sdk/web/simlab.d.ts" />
// Evolving World: plants, grazers and hunters with energy to earn and spend,
// and children not quite like their parents. The charts follow how many there
// are, and what they are becoming.

import { C, clamp, num, type Params, ramp, Ui } from "../shared/kit.ts";
import { type Climate, H, type Herd, RANGE, type Trait, W, World } from "./world.ts";

let world: World;
let made = "";
let ground: OffscreenCanvas;
let image: ImageData;
let place = { x: 0, y: 0, s: 1 };
let brush: { x: number; y: number } | null = null;
let budget = 0;
/** One entry every 40 ticks. */
const past = { t: [] as number[], green: [] as number[], grazers: [] as number[], hunters: [] as number[], trait: {} as Record<Trait, { g: number[]; p: number[] }> };
const EVERY = 40;
const KEEP = 900;
const NAMES: Record<string, Trait> = { Size: "size", Speed: "speed", Sight: "sight", Thrift: "thrift" };

function climate(params: Params): Climate {
  return {
    growth: num(params, "growth", 0.6) / 100,
    patchy: num(params, "patchy", 0.5),
    mutation: num(params, "mutation", 6) / 100,
    seasons: num(params, "seasons", 0),
    use: num(params, "use", 60) / 100,
    wanderers: params.wanderers !== false,
  };
}
export function setup(): void {
  ground = new OffscreenCanvas(W, H);
  image = ground.getContext("2d")!.createImageData(W, H);
}
function note(): void {
  past.t.push(world.tick);
  past.green.push(world.green());
  past.grazers.push(world.grazers.count);
  past.hunters.push(world.hunters.count);
  for (const t of Object.values(NAMES)) {
    past.trait[t].g.push(world.grazers.count > 5 ? world.grazers.mean(t) : Number.NaN);
    past.trait[t].p.push(world.hunters.count > 5 ? world.hunters.mean(t) : Number.NaN);
  }
  if (past.t.length > KEEP) {
    // Old notes thin out rather than drop off, so that the whole story stays in view.
    const thin = (a: number[]): number[] => a.filter((_, i) => i % 2 === 0 || i > KEEP / 2);
    for (const k of ["t", "green", "grazers", "hunters"] as const) past[k] = thin(past[k]);
    for (const t of Object.values(NAMES)) past.trait[t] = { g: thin(past.trait[t].g), p: thin(past.trait[t].p) };
  }
}
export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const seed = Math.round(num(params, "seed", 2));
  if (String(seed) !== made) {
    made = String(seed);
    world = new World(climate(params), seed);
    for (const k of ["t", "green", "grazers", "hunters"] as const) past[k] = [];
    for (const t of Object.values(NAMES)) past.trait[t] = { g: [], p: [] };
  }
  world.climate = climate(params);
  if (lab.delta > 0) {
    if (brush) {
      const what = String(params.brush);
      if (what === "Rain" || what === "Fire") world.touch(brush.x, brush.y, 7, what === "Rain" ? "feed" : "scorch");
      else world.touch(brush.x, brush.y, 5, what === "Hunters" ? "hunters" : "grazers");
    }
    budget += Math.min(lab.delta, 0.05) * 60 * num(params, "ticks", 4);
    const until = performance.now() + 24;
    while (budget >= 1 && performance.now() < until) {
      budget -= 1;
      world.step();
      if (world.tick % EVERY === 0) note();
    }
    budget = Math.min(budget, 8);
  }

  const ui = Ui.begin(lab);
  const { ctx, u } = ui;
  const low = 136;
  const s = Math.min((ui.w - 16) / W, (ui.h - low - 36) / H);
  place = { x: (ui.w - s * W) / 2, y: 8, s };
  // Plants, from bare earth to thick growth.
  const px = image.data;
  for (let i = 0; i < world.plants.length; i++) {
    const g = clamp(world.plants[i]! / 1.1, 0, 1);
    const o = i * 4;
    px[o] = 44 - 22 * g;
    px[o + 1] = 36 + 56 * g;
    px[o + 2] = 30 + 8 * g;
    px[o + 3] = 255;
  }
  ground.getContext("2d")!.putImageData(image, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(ground, place.x * u, place.y * u, s * W * u, s * H * u);

  const by = String(params.colour);
  const trait = NAMES[by];
  const herd = (h: Herd, own: string, hunter: boolean): void => {
    for (let i = 0; i < h.count; i++) {
      const x = (place.x + h.x[i]! * s) * u;
      const y = (place.y + h.y[i]! * s) * u;
      const r = Math.sqrt(h.gene.size[i]!) * s * u * (hunter ? 0.62 : 0.42);
      ctx.fillStyle = by === "Family" ? `hsl(${h.hue[i]! * 360} 75% ${hunter ? 62 : 70}%)` : trait ? shade(trait, h.gene[trait][i]!) : own;
      if (!hunter) {
        ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
        continue;
      }
      // Hunters are arrowheads.
      const c = Math.cos(h.dir[i]!);
      const q = Math.sin(h.dir[i]!);
      ctx.beginPath();
      ctx.moveTo(x + 2.4 * r * c, y + 2.4 * r * q);
      ctx.lineTo(x - r * c - 1.2 * r * q, y - r * q + 1.2 * r * c);
      ctx.lineTo(x - r * c + 1.2 * r * q, y - r * q - 1.2 * r * c);
      ctx.fill();
      if (h.mood[i] === 1) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 0.7 * u;
        ctx.stroke();
      }
    }
  };
  ctx.save();
  ctx.beginPath();
  ctx.rect(place.x * u, place.y * u, s * W * u, s * H * u);
  ctx.clip();
  herd(world.grazers, "#f1e3b0", false);
  herd(world.hunters, C.red, true);
  ctx.restore();

  const y = ui.h - low - 20;
  const wide = (ui.w - 40) / 3;
  const season = world.climate.seasons > 0 ? (world.season() > 1.02 ? ", summer" : world.season() < 0.98 ? ", winter" : ", on the turn") : "";
  const gen = world.grazers.count ? world.grazers.line.subarray(0, world.grazers.count).reduce((a, b) => a + b, 0) / world.grazers.count : 0;
  ui.panel(10, y, wide, "Evolving World", `tick ${world.tick.toLocaleString("en-GB")}${season}`, [
    ["plants", `${(world.green() * 100).toFixed(0)}% of full`],
    ["grazers", `${world.grazers.count}`],
    ["hunters", `${world.hunters.count}`],
    ["grazers' generation", gen.toFixed(0)],
    [world.grazers.count === 0 ? "the grazers have died out" : world.hunters.count === 0 ? "the hunters have died out" : "", ""],
  ]);
  const span = { min: past.t[0] ?? 0, max: Math.max(2000, past.t[past.t.length - 1] ?? 0) };
  const most = Math.max(200, ...past.grazers);
  const more = Math.max(1, Math.round(most / Math.max(50, ...past.hunters) / 2) * 2);
  ui.chart(20 + wide, y, wide, low, {
    title: more > 1 ? `How many (hunters × ${more})` : "How many",
    series: [
      { name: "grazers", colour: C.yellow, x: past.t, y: past.grazers, width: 1.4 },
      { name: "hunters", colour: C.red, x: past.t, y: past.hunters.map((v) => v * more), width: 1.4 },
      { name: "plants", colour: C.green, x: past.t, y: past.green.map((v) => v * most), width: 1 },
    ],
    x: span,
    y: { min: 0, max: most * 1.08 },
  });
  const t = trait ?? "speed";
  const all = [...past.trait[t].g, ...past.trait[t].p].filter(Number.isFinite);
  ui.chart(30 + 2 * wide, y, wide, low, {
    title: `Average ${t}`,
    series: [
      { name: "grazers", colour: C.yellow, x: past.t, y: past.trait[t].g, width: 1.4 },
      { name: "hunters", colour: C.red, x: past.t, y: past.trait[t].p, width: 1.4 },
    ],
    x: span,
    y: { min: 0, max: Math.max(...all, RANGE[t][0] * 2) * 1.15 },
  });
  ui.hint("drag on the world to use the brush · R: a new world");
}
const SHADES: Record<string, string[]> = {};
/** A trait as a colour, over the range it can have. */
function shade(t: Trait, v: number): string {
  SHADES[t] ??= Array.from({ length: 33 }, (_, i) => {
    const [r, g, b] = ramp(0.15 + (0.85 * i) / 32);
    return `rgb(${r | 0}, ${g | 0}, ${b | 0})`;
  });
  const [lo, hi] = RANGE[t];
  return SHADES[t]![Math.round(clamp(((v - lo) / (hi - lo)) * 1.4, 0, 1) * 32)]!;
}
export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (event.kind === "wheel") return;
  const u = lab.pixelRatio;
  const x = (event.x / u - place.x) / place.s;
  const y = (event.y / u - place.y) / place.s;
  const inside = x >= 0 && y >= 0 && x < W && y < H;
  if (event.kind === "down") brush = inside ? { x, y } : null;
  else if (event.kind === "up" || event.kind === "leave") brush = null;
  else if (brush && inside) brush = { x, y };
}
let again = 0;
export function key(event: LabKeyEvent, lab: Lab): void {
  if (event.kind !== "down" || event.code !== "KeyR") return;
  again++;
  world = new World(climate(lab.params as Params), Math.round(num(lab.params as Params, "seed", 2)) + again * 101);
  made = String(Math.round(num(lab.params as Params, "seed", 2)));
  for (const k of ["t", "green", "grazers", "hunters"] as const) past[k] = [];
  for (const t of Object.values(NAMES)) past.trait[t] = { g: [], p: [] };
}
