/// <reference path="../../../sdk/web/simlab.d.ts" />
// Lens Bench: a camera lens in cross-section with light going through it,
// and what the film sees. Drag a glass to slide it, scroll (or ↑ ↓) on a
// face to bend it, A or D to add a converging or diverging glass, X to take
// one out, G to change its glass, F to focus, R to start again.

import { C, css, clamp, num, type Params, Plane, Ui } from "../shared/kit.ts";
import { bundle, ideal, index, irisFor, land, LENSES, LINES, type P3, type Path, sag, sharpest, trace, vertices } from "../shared/lens.ts";
import { Bench, GLASSES } from "./bench.ts";

let bench: Bench;
let named = "";
let film = 0;
let auto = true;
let grab: { i: number; z: number; y: number; onFilm: boolean } | null = null;
const plane = new Plane(-26, -21, 74, 21);
const FIELDS = [C.blue, C.aqua, C.orange];
const RGB: [number, string][] = [[LINES.C, "#ff5b4d"], [LINES.d, "#7ddc5a"], [LINES.F, "#5b9dff"]];

/** Everything worked out from the lens; done again only when something changes. */
interface Seen {
  key: string;
  works: boolean;
  focal: number;
  iris: number;
  fNumber: number;
  spots: { points: [number, number, number][]; rms: number; degrees: number; image: number; got: number }[];
  bend: { height: number[]; shift: number[][] };
  distortion: number;
}
let seen: Seen | null = null;

function reset(name: string): void {
  named = name;
  bench = new Bench(LENSES[name] ?? LENSES.Triplet!);
  auto = true;
}

function work(params: Params): Seen {
  const lens = bench.lens;
  const want = num(params, "fNumber", 5.6);
  const edge = num(params, "field", 18);
  const key = JSON.stringify([lens, want, edge, auto ? 0 : film]);
  if (seen?.key === key) return seen;
  const works = bench.works(want);
  const p = ideal(lens);
  const iris = works ? irisFor(lens, want) : 1;
  if (auto && works) film = sharpest(lens, iris);
  const spots = works
    ? [0, edge * 0.6, edge].map((degrees) => {
        const points: [number, number, number][] = [];
        let got = 0;
        RGB.forEach(([wave], c) => {
          const rays = bundle(lens, degrees, wave, iris, 9);
          got += rays.length;
          for (const r of rays) points.push([...land(lens, r, film), c]);
        });
        const image = points.reduce((a, q) => a + q[1], 0) / (points.length || 1);
        const rms = Math.sqrt(points.reduce((a, q) => a + q[0] ** 2 + (q[1] - image) ** 2, 0) / (points.length || 1));
        return { points: points.map(([x, y, c]) => [x, y - image, c] as [number, number, number]), rms, degrees, image, got };
      })
    : [];
  // Where rays at each height of the pupil cross the axis, against the yellow light's ideal focus.
  const height: number[] = [];
  const shift: number[][] = [[], [], []];
  if (works) {
    for (let k = 1; k <= 24; k++) {
      const y = (k / 24) * Math.abs(iris * p.scale);
      height.push((k / 24) * 100);
      RGB.forEach(([wave], c) => {
        const r = trace(lens, [0, y, -60], [0, 0, 1], wave, iris * 1.05);
        const last = r.points[r.points.length - 1];
        const z = r.through && last ? last[2] - (last[1] * r.dir[2]) / r.dir[1] : Number.NaN;
        shift[c]!.push(z - vertices(lens)[lens.length - 1]! - film);
      });
    }
  }
  // Barrel or pincushion: how far the edge of the picture is from where tan θ puts it.
  const chief = trace(lens, [0, -Math.tan((edge * Math.PI) / 180) * (p.entrance + 60), -60], [0, Math.sin((edge * Math.PI) / 180), Math.cos((edge * Math.PI) / 180)], LINES.d, 1e9);
  const at = chief.points.length === lens.length ? land(lens, chief, film)[1] : Number.NaN;
  seen = { key, works, focal: p.focal, iris, fNumber: Math.abs(p.focal / (2 * iris * p.scale)), spots, bend: { height, shift }, distortion: (at / (p.focal * Math.tan((edge * Math.PI) / 180)) - 1) * 100 };
  return seen;
}

export function setup(lab: Lab): void {
  reset(String(lab.params.lens));
}

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  if (String(params.lens) !== named) reset(String(params.lens));
  const s = work(params);
  const lens = bench.lens;
  const at = vertices(lens);
  const end = at[at.length - 1]!;
  const ui = Ui.begin(lab);
  const ctx = lab.ctx;
  const u = ui.u;
  const tall = Math.max(...lens.map((f) => f.d)) / 2;
  const shown = s.works ? film : 30;
  plane.box = [-0.32 * (end + shown), -Math.max(tall, 13) * 1.12, (end + shown) * 1.05, Math.max(tall, 13) * 1.12];
  const low = Math.min(170, ui.h * 0.42);
  plane.fit(lab, [10, 30, 10, low + 20]);
  const X = (z: number): number => plane.x(z);
  const Y = (y: number): number => plane.y(y);

  // The axis.
  ctx.strokeStyle = C.grid;
  ctx.lineWidth = u;
  ctx.setLineDash([8 * u, 4 * u, 2 * u, 4 * u]);
  ctx.beginPath();
  ctx.moveTo(X(plane.box[0]), Y(0));
  ctx.lineTo(X(plane.box[2]), Y(0));
  ctx.stroke();
  ctx.setLineDash([]);

  // Glasses: outlines filled more deeply the denser they are.
  for (let i = 0; i + 1 < lens.length; i++) {
    const f = lens[i]!;
    const g = lens[i + 1]!;
    if (f.n <= 1) continue;
    const h1 = f.d / 2;
    const h2 = g.d / 2;
    ctx.beginPath();
    for (let k = -20; k <= 20; k++) {
      const y = (k / 20) * h1;
      const x = X(at[i]! + sag(f.r, y));
      if (k === -20) ctx.moveTo(x, Y(y));
      else ctx.lineTo(x, Y(y));
    }
    for (let k = 20; k >= -20; k--) ctx.lineTo(X(at[i + 1]! + sag(g.r, (k / 20) * h2)), Y((k / 20) * h2));
    ctx.closePath();
    const flint = f.V < 45;
    ctx.fillStyle = flint ? "rgba(210, 170, 90, 0.28)" : `rgba(110, 175, 235, ${0.16 + (f.n - 1.5) * 0.7})`;
    ctx.fill();
    ctx.strokeStyle = flint ? "rgba(230, 195, 120, 0.8)" : "rgba(150, 200, 245, 0.8)";
    ctx.lineWidth = 1.2 * u;
    ctx.stroke();
  }
  const iris = lens.findIndex((f) => f.stop);
  if (iris >= 0) {
    ctx.strokeStyle = "#c9cfdb";
    ctx.lineWidth = 3 * u;
    for (const sign of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(X(at[iris]!), Y(sign * s.iris));
      ctx.lineTo(X(at[iris]!), Y(sign * Math.max(lens[iris]!.d / 2 + 1.5, s.iris + 0.5)));
      ctx.stroke();
    }
  }

  // Light: a flat fan of rays from each of three directions.
  if (s.works) {
    const p = ideal(lens);
    const byColour = String(params.rays) === "Colour";
    const fan = (degrees: number, colour: string, wave: number, count: number): void => {
      const a = (degrees * Math.PI) / 180;
      ctx.strokeStyle = colour;
      ctx.lineWidth = u;
      ctx.beginPath();
      for (let k = 0; k < count; k++) {
        const y = ((2 * k) / (count - 1) - 1) * Math.abs(s.iris * p.scale) * 1.15;
        const start = plane.box[0] - 5;
        const from: P3 = [0, y - Math.tan(a) * (p.entrance - start), start];
        const r: Path = trace(lens, from, [0, Math.sin(a), Math.cos(a)], wave, s.iris);
        if (!r.through) continue;
        ctx.moveTo(X(start), Y(from[1]));
        for (const q of r.points) ctx.lineTo(X(q[2]), Y(q[1]));
        ctx.lineTo(X(end + film), Y(land(lens, r, film)[1]));
      }
      ctx.stroke();
    };
    ctx.globalAlpha = 0.75;
    if (byColour) for (const [wave, colour] of RGB) fan(0, colour, wave, 9);
    if (byColour) for (const [wave, colour] of RGB) fan(s.spots[2]!.degrees, colour, wave, 7);
    if (!byColour) s.spots.forEach((q, i) => fan(q.degrees, FIELDS[i]!, LINES.d, 11));
    ctx.globalAlpha = 1;
    // The film, at its real half-height for the field shown.
    ctx.strokeStyle = C.text;
    ctx.lineWidth = 3 * u;
    ctx.beginPath();
    ctx.moveTo(X(end + film), Y(-Math.abs(s.spots[2]!.image) - 1));
    ctx.lineTo(X(end + film), Y(Math.abs(s.spots[2]!.image) + 1));
    ctx.stroke();
    ui.text("film", X(end + film) / u, Y(-Math.abs(s.spots[2]!.image) - 1) / u + 13, { size: 10, colour: C.dim, align: "center" });
  }

  // The picked face.
  const picked = lens[bench.picked];
  if (picked) {
    ctx.strokeStyle = C.warning;
    ctx.lineWidth = 2.5 * u;
    ctx.beginPath();
    const h = picked.d / 2;
    for (let k = -20; k <= 20; k++) ctx.lineTo(X(at[bench.picked]! + sag(picked.r, (k / 20) * h)), Y((k / 20) * h));
    ctx.stroke();
  }

  // What it does, in numbers.
  const glass = picked && (picked.n > 1 ? picked : lens[bench.picked - 1]);
  const name = glass && glass.n > 1 ? (GLASSES.find(([, n, V]) => Math.abs(n - glass.n) < 0.012 && Math.abs(V - glass.V) < 4)?.[0] ?? `index ${glass.n}`) : "";
  ui.text(`${named}${s.works ? `, ${s.focal.toFixed(1)} mm f/${s.fNumber.toFixed(1)}` : ""}`, 12, 20, { size: 13, bold: true });
  const facts = s.works
    ? `picture at the edge ${s.distortion >= 0 ? "stretched" : "squeezed"} ${Math.abs(s.distortion).toFixed(1)}%  ·  ${Math.round((100 * s.spots[2]!.got) / (s.spots[0]!.got || 1))}% of the light reaches it${auto ? "" : "  ·  focused by hand (F: automatic)"}`
    : "no picture: this lens does not bring light together behind it";
  ui.text(facts, 12, 34, { size: 10.5, colour: C.dim });
  if (picked) ui.text(picked.stop ? "iris picked" : `face picked: ${picked.r === 0 ? "flat" : `radius ${picked.r.toFixed(1)} mm`}${name ? `, ${name} (${index(glass!.n, glass!.V, LINES.F).toFixed(3)} for blue)` : ""}`, ui.w - 12, 20, { size: 10.5, align: "right", colour: C.warning });

  // The spots, and why.
  const top = ui.h - low - 20;
  if (s.works) {
    const side = Math.min((ui.w * 0.58 - 20) / 3, low - 34);
    const reach = Math.max(0.01, ...s.spots.map((q) => q.rms * 2.4));
    const scale = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2].find((v) => v >= reach * 0.45) ?? 2;
    s.spots.forEach((q, i) => {
      const x = 10 + i * (side + 8);
      ui.box(x, top, side, low);
      ui.box(x + 8, top + 9, 8, 8, FIELDS[i]!, 2);
      ui.text(i === 0 ? "middle" : `${q.degrees.toFixed(0)}° off`, x + 20, top + 17, { size: 10.5, bold: true });
      ui.text(`${(q.rms * 1000).toFixed(q.rms < 0.01 ? 1 : 0)} µm`, x + side - 8, top + 17, { size: 10.5, align: "right" });
      const cx = x + side / 2;
      const cy = top + 20 + (low - 34) / 2;
      const k = (Math.min(side, low - 34) / 2 - 6) / (scale * 2);
      ctx.save();
      ctx.beginPath();
      ctx.rect((x + 2) * u, (top + 22) * u, (side - 4) * u, (low - 40) * u);
      ctx.clip();
      ctx.globalCompositeOperation = "lighter";
      for (const [px, py, c] of q.points) {
        ctx.fillStyle = css([[255, 60, 50], [60, 200, 50], [60, 90, 255]][c]!, 0.75);
        ctx.fillRect((cx + px * k - 0.9) * u, (cy - py * k - 0.9) * u, 1.8 * u, 1.8 * u);
      }
      ctx.restore();
      const bar = scale * k;
      ctx.strokeStyle = C.dim;
      ctx.lineWidth = u;
      ctx.beginPath();
      ctx.moveTo((x + 8) * u, (top + low - 9) * u);
      ctx.lineTo((x + 8 + bar) * u, (top + low - 9) * u);
      ctx.stroke();
      ui.text(`${scale * 1000} µm`, x + 14 + bar, top + low - 6, { size: 9.5, colour: C.dim });
    });
    const left = 10 + 3 * (side + 8);
    const all = s.bend.shift.flat().filter(Number.isFinite);
    const lo = Math.min(-0.05, ...all);
    const hi = Math.max(0.05, ...all);
    ui.chart(left, top, ui.w - left - 10, low, {
      title: "Focus, by height in the lens (mm)",
      series: RGB.map(([, colour], c) => ({ name: ["red", "yellow", "blue"][c]!, colour, x: s.bend.height, y: s.bend.shift[c]! })),
      x: { min: 0, max: 100 },
      y: { min: lo * 1.1, max: hi * 1.1 },
      unit: "%",
      limits: [{ y: 0, name: "film" }],
    });
  }
  ui.hint("drag a glass · scroll or ↑↓ bends a face · A/D adds · X removes · G changes glass · F focuses · R resets");
}

export function pointer(event: LabPointerEvent): void {
  const [z, y] = plane.at(event.x, event.y);
  const end = vertices(bench.lens).at(-1)!;
  if (event.kind === "down") {
    const i = bench.near(z, y, 14 / (plane.scale / 2));
    if (i >= 0) bench.picked = i;
    const onFilm = i < 0 && Math.abs(z - end - film) < 3 && y > plane.box[1] && y < plane.box[3];
    if (i < 0 && !onFilm) bench.picked = -1;
    grab = i >= 0 || onFilm ? { i, z, y, onFilm } : null;
  } else if (event.kind === "move" && grab) {
    if (grab.onFilm) {
      auto = false;
      film = clamp(film + z - grab.z, 0.5, 400);
      grab.z = z;
    } else {
      bench.slide(grab.i, z - grab.z);
      grab.z = z;
    }
  } else if (event.kind === "up" || event.kind === "leave") grab = null;
  else if (event.kind === "wheel") {
    const i = bench.near(z, y, 14 / (plane.scale / 2));
    if (i >= 0) bench.picked = i;
    bench.bend(bench.picked, -(event.delta ?? 0) * 2e-5);
  }
}

export function key(event: LabKeyEvent): void {
  if (event.kind !== "down") return;
  if (event.code === "ArrowUp") bench.bend(bench.picked, 0.0006);
  if (event.code === "ArrowDown") bench.bend(bench.picked, -0.0006);
  if (event.code === "KeyA") bench.add(true);
  if (event.code === "KeyD") bench.add(false);
  if (event.code === "KeyX") bench.remove();
  if (event.code === "KeyG") bench.reglass();
  if (event.code === "KeyF") auto = true;
  if (event.code === "KeyR") reset(named);
}
