/// <reference path="../../../sdk/web/simlab.d.ts" />
// L-systems: plants from a handful of rewriting rules, growing round by round.

import { C, num, type Params, random, Ui } from "../shared/kit.ts";
import { BARK, daylight, footer, Plants, stand } from "../shared/stage.ts";
import type { V3, View3 } from "../shared/view3.ts";
import { begin, KINDS, type Kind, MOST, rewrite, walk, type Word } from "./grammar.ts";

let view: View3;
const plants = new Plants();
let word: Word = begin("A");
let round = 0;
let age = 0;
let made = "";
let built = "";
let rand = random(1);
let zoomed = 1;
let resting = 0;

export function setup(lab: Lab): void {
  view = daylight(lab, 5);
}
export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const name = String(params.plant);
  const kind: Kind = KINDS[name] ?? KINDS.Tree!;
  const seed = Math.round(num(params, "seed", 1));
  const last = Math.min(kind.rounds + Math.round(num(params, "more", 0)), 14);
  const key = JSON.stringify([name, seed]);
  if (key !== made) {
    made = key;
    word = begin(kind.axiom);
    rand = random(seed * 77 + 5);
    round = 0;
    age = 0;
    resting = 0;
  }
  if (age < last) {
    age = Math.min(last, age + lab.delta * num(params, "speed", 1));
    resting = 0;
  } else if (params.again === true) {
    resting += lab.delta;
    if (resting > 5) made = "";
  }
  while (round < Math.min(last, Math.ceil(age)) && word.text.length < MOST) {
    round++;
    word = rewrite(word, kind.rules, round, rand);
  }
  const reading = {
    ...kind,
    angle: num(params, "angle", 0) + kind.angle,
    droop: kind.droop + num(params, "droop", 0),
    uneven: kind.uneven * num(params, "uneven", 1),
  };
  const shape = JSON.stringify([key, age.toFixed(3), reading.angle, reading.droop, reading.uneven, params.leaves, params.depth, round]);
  if (shape !== built) {
    built = shape;
    const t = walk(word, reading, age, random(seed));
    // The plant's own lengths, brought to a size that suits the floor.
    let high = 1;
    let wide = 1;
    for (let i = 0; i < t.wood.length; i += 8) {
      high = Math.max(high, t.wood[i + 4]!);
      wide = Math.max(wide, Math.abs(t.wood[i + 3]!), Math.abs(t.wood[i + 5]!));
    }
    const s = (0.5 + 2 * Math.min(1, age / kind.rounds)) / Math.max(high, wide * 1.4);
    plants.clear();
    const sunk = name === "Hilbert's curve" ? 0.3 : 0;
    for (let i = 0; i < t.wood.length; i += 8) {
      const [ax, ay, az, bx, by, bz, r, depth] = t.wood.slice(i, i + 8) as [number, number, number, number, number, number, number, number];
      const old = Math.min(1, r / reading.thick);
      const c = params.depth === true ? DEPTHS[depth % DEPTHS.length]! : name === "Hilbert's curve" ? ([0.3 + 0.5 * (i / t.wood.length), 0.55, 0.9 - 0.6 * (i / t.wood.length)] as const) : kind.thinner === 1 || old < 0.35 ? ([0.3 + 0.06 * old, 0.42, 0.17] as const) : BARK;
      plants.rod(ax * s, ay * s + sunk, az * s, bx * s, by * s + sunk, bz * s, Math.max(r * s * 0.5, 0.0022), c);
    }
    if (params.leaves !== false && kind.leaf > 0) {
      for (let i = 0; i < t.leaves.length; i += 11) {
        const v = t.leaves;
        const p: V3 = [v[i]! * s, v[i + 1]! * s, v[i + 2]! * s];
        const h: V3 = [v[i + 3]!, v[i + 4]!, v[i + 5]!];
        const up: V3 = [v[i + 6]!, v[i + 7]! + 0.6, v[i + 8]!];
        const flower = v[i + 10] === 1 && kind.bloom;
        // No two leaves quite the same green.
        const q = 0.82 + 0.36 * (((i * 7919) % 97) / 97);
        const c = (flower ? kind.bloom! : kind.green).map((g) => Math.min(1, g * (flower ? 1 : q))) as [number, number, number];
        if (flower) for (let k = 0; k < 5; k++) {
          const a = (k / 5) * 6.283;
          plants.leaf(p, [h[0] * 0.4 + Math.cos(a), h[1] * 0.4 + 0.35, h[2] * 0.4 + Math.sin(a)], [0, 1, 0], v[i + 9]! * kind.leaf * s * 0.7, c);
        }
        else {
          // Leaves lean off the twig, one to each side in turn.
          const side = i % 22 ? 1 : -1;
          const l: V3 = [h[1] * v[i + 8]! - h[2] * v[i + 7]!, h[2] * v[i + 6]! - h[0] * v[i + 8]!, h[0] * v[i + 7]! - h[1] * v[i + 6]!];
          plants.leaf(p, [h[0] + side * 0.9 * l[0], h[1] + side * 0.9 * l[1] + 0.15, h[2] + side * 0.9 * l[2]], up, v[i + 9]! * kind.leaf * s, c);
        }
      }
    }
  }
  if (params.turn !== false) view.camera.yaw += lab.delta * 9;
  stand(view, plants, 1 - Math.exp(-lab.delta * 3), zoomed);
  view.begin(lab);
  view.floor(0, [0.4, 0.42, 0.34]);
  plants.draw(view);
  view.end(lab);

  view.overlay(lab, (ctx) => {
    const ui = new Ui(ctx, lab);
    const under = ui.panel(10, 10, 262, "L-Systems", `${name.toLowerCase()}, round ${Math.min(age, last).toFixed(1)} of ${last}`, [
      ["letters", word.text.length.toLocaleString("en-GB")],
      ["pieces of wood, leaves", `${plants.rods.toLocaleString("en-GB")}, ${plants.blades.toLocaleString("en-GB")}`],
    ]);
    const lines = [`start: ${kind.axiom}`, ...kind.text];
    ui.box(10, under + 6, 262, 14 + lines.length * 15);
    lines.forEach((line, i) => {
      const cut = line.length > 46 ? `${line.slice(0, 45)}…` : line;
      ui.text(cut.replace("->", "→"), 20, under + 22 + i * 15, { size: 10.5, colour: i ? C.text : C.dim });
    });
    // The start of the word as it is now.
    ui.box(0, ui.h - 40, ui.w, 20, "rgba(16, 19, 27, 0.5)", 0);
    ui.text(word.text.slice(0, Math.floor(ui.w / 6)), 8, ui.h - 26, { size: 10, colour: "#cfe3c0" });
    footer(ui, "drag to look round · scroll to go nearer · R: grow another");
  });
}
const DEPTHS = [[0.85, 0.35, 0.2], [0.9, 0.65, 0.2], [0.35, 0.7, 0.35], [0.2, 0.6, 0.8], [0.5, 0.4, 0.85], [0.85, 0.4, 0.65]] as const;
export function pointer(event: LabPointerEvent): void {
  if (!view) return;
  if (event.kind === "wheel") zoomed = Math.min(3, Math.max(0.2, zoomed * Math.exp((event.delta ?? 0) * 0.0012)));
  else view.pointer(event);
}
let another = 0;
export function key(event: LabKeyEvent, lab: Lab): void {
  if (event.kind !== "down" || event.code !== "KeyR") return;
  another++;
  const kind = KINDS[String(lab.params.plant)] ?? KINDS.Tree!;
  word = begin(kind.axiom);
  rand = random(another * 101 + 9);
  round = age = resting = 0;
}
