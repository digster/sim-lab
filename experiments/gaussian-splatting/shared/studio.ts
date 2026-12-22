// What the four sketches share: the studio in which the pictures are taken, one
// after the other while you watch; the pictures themselves, small, at the edge
// of the pane; the camera you look through; and the score.

import { C, num, type Params, Ui } from "./kit.ts";
import { BACKGROUND, type Camera, cameraAt, expose, type Photo, psnr, rounds, TARGET, type V3 } from "./scene.ts";
import { confirm, type Depths, sweeping } from "./stereo.ts";
import { View3 } from "./view3.ts";

/** Every photograph's size, in pixels. */
export const WIDE = 96;
export const HIGH = 72;

export class Studio {
  readonly photos: Photo[];
  /** Four pictures from places between the others, which nothing is ever shown: they are for judging. */
  readonly kept: Photo[];
  readonly depths: (Depths | null)[];
  confirmed: Depths[] = [];
  /** Which photographs stereo is to be done for. */
  private readonly wanted: number[];
  private row = 0;
  private shot = 0;
  private work: Generator<void, Depths> | null = null;
  private doing = 0;
  /** Seconds of work so far. */
  spent = 0;
  private readonly small: (OffscreenCanvas | null)[];

  /** `stereo`: do every how-manieth photograph (0: none). */
  constructor(count: number, stereo: number) {
    const { taken, kept } = rounds(count, WIDE, HIGH);
    const blank = (camera: Camera): Photo => ({ camera, rgb: new Float32Array(WIDE * HIGH * 3) });
    this.photos = taken.map(blank);
    this.kept = kept.map(blank);
    this.depths = taken.map(() => null);
    this.wanted = stereo > 0 ? taken.map((_, i) => i).filter((i) => i % stereo === stereo >> 1) : [];
    this.small = [...taken, ...kept].map(() => null);
  }
  get taken(): number {
    return Math.min(this.shot, this.photos.length);
  }
  get swept(): number {
    return this.doing;
  }
  get sweeps(): number {
    return this.wanted.length;
  }
  /** What is being done: photographs, then stereo, then nothing more. */
  get stage(): "photographs" | "stereo" | "ready" {
    return this.shot < this.photos.length + this.kept.length ? "photographs" : this.doing < this.wanted.length ? "stereo" : "ready";
  }
  /** Goes on with the work until a moment (as `performance.now` counts). */
  go(until: number, votes = 2): void {
    const from = performance.now();
    while (performance.now() < until && this.stage !== "ready") {
      if (this.stage === "photographs") {
        const p = this.shot < this.photos.length ? this.photos[this.shot]! : this.kept[this.shot - this.photos.length]!;
        expose(p, this.row++);
        if (this.row === HIGH) {
          this.small[this.shot] = picture(p.rgb, WIDE, HIGH);
          this.row = 0;
          this.shot++;
        }
        continue;
      }
      const i = this.wanted[this.doing]!;
      this.work ??= sweeping(this.photos, i);
      const r = this.work.next();
      if (!r.done) continue;
      this.depths[i] = r.value;
      this.work = null;
      this.doing++;
      if (this.doing === this.wanted.length) {
        // With every photograph's depths known, they can be held against each other.
        const all = this.photos.map((p, k) => this.depths[k] ?? { camera: p.camera, z: new Float32Array(WIDE * HIGH), sure: new Float32Array(WIDE * HIGH) });
        this.confirmed = all.map((_, k) => confirm(all, this.photos, k, this.wanted.length < this.photos.length ? 0 : votes));
      }
    }
    this.spent += (performance.now() - from) / 1000;
  }
  /** The photographs taken so far, small, in rows. */
  sheet(ui: Ui, x: number, y: number, w: number, h: number): void {
    const { ctx, u } = ui;
    const n = this.photos.length;
    let columns = 1;
    while (Math.ceil(n / columns) * ((w / columns) * HIGH) / WIDE > h) columns++;
    const s = w / columns;
    this.photos.forEach((_, i) => {
      const [px, py] = [x + (i % columns) * s, y + (Math.floor(i / columns) * s * HIGH) / WIDE];
      const image = this.small[i];
      if (image) ctx.drawImage(image, px * u, py * u, (s - 1.5) * u, ((s * HIGH) / WIDE - 1.5) * u);
      else ui.box(px, py, s - 1.5, (s * HIGH) / WIDE - 1.5, "rgba(255, 255, 255, 0.05)", 2);
      // Those stereo has been done for get a mark.
      if (this.depths[i]) ui.box(px + 2, py + 2, 4, 4, C.green, 2);
    });
  }
}
/** Numbers as a picture one can draw. */
export function picture(rgb: ArrayLike<number>, w: number, h: number): OffscreenCanvas {
  const canvas = new OffscreenCanvas(w, h);
  const g = canvas.getContext("2d")!;
  const image = g.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    for (let q = 0; q < 3; q++) image.data[4 * i + q] = 255 * rgb[3 * i + q]!;
    image.data[4 * i + 3] = 255;
  }
  g.putImageData(image, 0, 0);
  return canvas;
}
/** How a rebuilt scene stands up to a photograph it never saw: rendered now and then, shown side by side. */
export class Judge {
  score = 0;
  private at = 0;
  private image: OffscreenCanvas | null = null;
  private truth: OffscreenCanvas | null = null;
  private readonly scores: number[] = [];
  history: { x: number[]; y: number[] } = { x: [], y: [] };
  private readonly rgb = new Float32Array(WIDE * HIGH * 3);
  /** Renders the next of the photographs kept back. `x`: where on the curve this belongs. */
  look(studio: Studio, render: (c: Camera, rgb: Float32Array) => void, x: number): void {
    const p = studio.kept[this.at]!;
    render(p.camera, this.rgb);
    this.scores[this.at] = psnr(this.rgb, p.rgb);
    if (this.at === 0) {
      this.image = picture(this.rgb, WIDE, HIGH);
      this.truth ??= picture(p.rgb, WIDE, HIGH);
    }
    this.at = (this.at + 1) % studio.kept.length;
    this.score = this.scores.reduce((a, v) => a + v, 0) / this.scores.length;
    if (this.scores.length === studio.kept.length) {
      this.history.x.push(x);
      this.history.y.push(this.score);
    }
  }
  show(ui: Ui, x: number, y: number, w: number): number {
    const s = (w - 4) / 2;
    const h = (s * HIGH) / WIDE;
    const { ctx, u } = ui;
    ui.box(x, y, w, h + 18);
    ui.text("kept back", x + 6, y + 12, { size: 9.5, colour: C.dim });
    ui.text("rebuilt", x + s + 8, y + 12, { size: 9.5, colour: C.dim });
    if (this.truth) ctx.drawImage(this.truth, (x + 2) * u, (y + 16) * u, (s - 2) * u, (h - 1) * u);
    if (this.image) ctx.drawImage(this.image, (x + s + 4) * u, (y + 16) * u, (s - 2) * u, (h - 1) * u);
    return y + h + 18;
  }
}
/** Milliseconds of work to do in a frame: most of one at 60 a second, more where frames are slow anyway. */
export const budget = (lab: Lab): number => Math.max(13, Math.min(lab.delta * 600, 80));
/** The pane: a camera to steer, a plain backdrop, and the cameras of the photographs, if asked for. */
export function stage(lab: Lab): View3 {
  const view = new View3(lab, { target: [TARGET[0], TARGET[1], TARGET[2]], distance: 3.7, yaw: 20, pitch: 24, fov: 46 });
  view.skyLow = view.skyHigh = [BACKGROUND[0], BACKGROUND[1], BACKGROUND[2]];
  view.reach = 3;
  return view;
}
/** How far the scene is moved to the right in the pane, to stand clear of the left column (in half widths of the pane). */
export const ASIDE = 0.3;
/** Moves the picture aside: to be called once a frame, after `begin`. */
export function aside(view: View3): void {
  const m = view.viewProjection.slice();
  for (let i = 0; i < 4; i++) m[4 * i]! += ASIDE * m[4 * i + 3]!;
  view.viewProjection = m;
}
/** The camera you look through, as the photographs' cameras are given. */
export function eyeOf(view: View3, w: number, h: number): Camera {
  const fov = ((view.camera.fov ?? 42) * Math.PI) / 180;
  return cameraAt(view.eye as V3, view.camera.target as V3, h / 2 / Math.tan(fov / 2), w, h);
}
/** Little pyramids where the photographs were taken from. */
export function cameras(view: View3, studio: Studio): void {
  const positions: number[] = [];
  const colours: number[] = [];
  studio.photos.forEach((p, i) => {
    if (i >= studio.taken) return;
    const c = p.camera;
    const corner = ([a, b]: readonly [number, number]): V3 => [0, 1, 2].map((q) => c.at[q]! + 0.16 * (c.ahead[q]! + ((a * WIDE) / 2 / c.focal) * c.right[q]! + ((b * HIGH) / 2 / c.focal) * c.down[q]!)) as V3;
    const four = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(corner);
    four.forEach((q, k) => positions.push(...c.at, ...q, ...q, ...four[(k + 1) % 4]!));
    for (let k = 0; k < 16; k++) colours.push(0.75, 0.8, 0.95, 0.5);
  });
  view.lines(new Float32Array(positions), new Float32Array(colours), positions.length / 3);
}
/** The left column all four have: title, what is going on, rows of numbers, the judge, and the photographs. */
export function column(ui: Ui, studio: Studio, judge: Judge, title: string, doing: string, rows: [string, string][], params: Params): number {
  const w = Math.min(200, ui.w * 0.32);
  const said = studio.stage === "photographs" ? studio.taken < studio.photos.length ? `taking photograph ${studio.taken + 1} of ${studio.photos.length}` : "and four to be kept back" : studio.stage === "stereo" ? `stereo, ${studio.swept + 1} of ${studio.sweeps}` : doing;
  let y = ui.panel(10, 10, w, title, said, [...rows, ["kept-back photographs", judge.score > 0 ? `${judge.score.toFixed(1)} dB` : "–"]]);
  if (judge.score > 0) y = judge.show(ui, 10, y + 6, w);
  if (ui.h - y > 70 && num(params, "photographs", 1) !== 0) studio.sheet(ui, 10, y + 8, w, ui.h - y - 34);
  return w + 20;
}
/** Three numbers a time, large ones with a letter. */
export const many = (n: number): string => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} million` : n.toLocaleString("en-GB"));
