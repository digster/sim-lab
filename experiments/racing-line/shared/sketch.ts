/// <reference path="../../../sdk/web/simlab.d.ts" />
// The loop every Racing Line sketch shares: the track (track.ts) drawn
// from above with its corner points (drag them to reshape it), the
// algorithm's line (model.ts) coloured by the speed the shared solver
// (profile.ts) gives it and found a few milliseconds a frame, a car lapping
// it at that speed, the speed along the lap against the centre line's, and
// the lap times.

import type { Finder } from "./finder.ts";
import { carFor, type CarModel, profile, type Profile } from "./profile.ts";
import { circle, linePoints, type Point, type Stations, stations, TRACKS } from "./track.ts";

const C = {
  bg: "#172019",
  road: "#2b3039",
  edge: "rgba(255,255,255,0.55)",
  panel: "rgba(16, 19, 26, 0.88)",
  text: "rgba(215, 220, 230, 0.92)",
  dim: "rgba(160, 168, 184, 0.8)",
  handle: "#ffd166",
};

/** A colour for a speed between the lap's slowest and fastest: blue, green, yellow, red. */
function speedColour(v: number, lo: number, hi: number): string {
  const t = Math.max(0, Math.min(1, (v - lo) / Math.max(hi - lo, 1e-6)));
  const stops: [number, number, number][] = [
    [70, 110, 240],
    [70, 200, 140],
    [240, 210, 80],
    [240, 80, 70],
  ];
  const f = t * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(f));
  const u = f - i;
  const a = stops[i]!;
  const b = stops[i + 1]!;
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * u)}, ${Math.round(a[1] + (b[1] - a[1]) * u)}, ${Math.round(a[2] + (b[2] - a[2]) * u)})`;
}

export function sketch(make: () => Finder, label: string) {
  let finder: Finder;
  let control: Point[] = [];
  let width = 12;
  let car: CarModel = carFor("None");
  let st: Stations;
  let centre: Profile;
  let current: Profile;
  let built = "";
  let dragging = -1;
  let view = { scale: 1, x: 0, y: 0 };
  let lapClock = 0;
  let trackName = "";

  function rebuild(): void {
    st = stations(control, width);
    centre = profile(st.centre, car);
    finder.reset(st, car);
    current = profile(linePoints(st, finder.alpha), car);
    lapClock = 0;
  }

  function build(lab: Lab): void {
    built = JSON.stringify(lab.params);
    finder = make();
    trackName = String(lab.params.track ?? "Hairpin and esses");
    control = trackName === "Circle" ? circle(60) : (TRACKS[trackName] ?? TRACKS["Hairpin and esses"]!).map((p): Point => [p[0], p[1]]);
    width = typeof lab.params.width === "number" ? lab.params.width : 12;
    car = carFor(lab.params.downforce);
    rebuild();
  }

  /** Fits the track into the area left of the panels. */
  function fit(lab: Lab): void {
    const pr = lab.pixelRatio;
    const xs = control.map((p) => p[0]);
    const ys = control.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs) - 30, Math.max(...xs) + 30, Math.min(...ys) - 30, Math.max(...ys) + 30];
    // Right of the panel (290 px), above the speed trace (160 px).
    const left = 314 * pr;
    const w = lab.width - left - 12 * pr;
    const h = lab.height - 190 * pr;
    view.scale = Math.min(w / (x1 - x0), h / (y1 - y0));
    view.x = left + (w - (x1 - x0) * view.scale) / 2 - x0 * view.scale;
    view.y = 12 * pr + (h - (y1 - y0) * view.scale) / 2 + y1 * view.scale;
  }

  const toS = (p: Point): Point => [view.x + p[0] * view.scale, view.y - p[1] * view.scale];
  const fromS = (x: number, y: number): Point => [(x - view.x) / view.scale, (view.y - y) / view.scale];

  return {
    setup(lab: Lab): void {
      build(lab);
    },
    draw(lab: Lab): void {
      if (JSON.stringify(lab.params) !== built) build(lab);
      if (dragging < 0) finder.iterate(6);
      current = profile(linePoints(st, finder.alpha), car);
      lapClock = (lapClock + Math.min(lab.delta, 0.05)) % current.time;
      if (dragging < 0) fit(lab);
      const ctx = lab.ctx;
      const pr = lab.pixelRatio;
      const W = lab.width;
      const H = lab.height;
      ctx.fillStyle = C.bg;
      ctx.fillRect(0, 0, W, H);
      // The track: a band the track's width, its edges.
      const path = (pts: Point[]): void => {
        ctx.beginPath();
        pts.forEach((p, i) => (i === 0 ? ctx.moveTo(...toS(p)) : ctx.lineTo(...toS(p))));
        ctx.closePath();
      };
      ctx.lineJoin = "round";
      ctx.strokeStyle = C.road;
      ctx.lineWidth = width * view.scale;
      path(st.centre);
      ctx.stroke();
      ctx.strokeStyle = C.edge;
      ctx.lineWidth = 1.2 * pr;
      for (const side of [-1, 1]) path(st.centre.map((c, i) => [c[0] + st.normal[i]![0] * side * (width / 2), c[1] + st.normal[i]![1] * side * (width / 2)]));
      for (const side of [-1, 1]) {
        path(st.centre.map((c, i) => [c[0] + st.normal[i]![0] * side * (width / 2), c[1] + st.normal[i]![1] * side * (width / 2)]));
        ctx.stroke();
      }
      ctx.setLineDash([4 * pr, 6 * pr]);
      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      path(st.centre);
      ctx.stroke();
      ctx.setLineDash([]);
      // The line, coloured by speed.
      const pts = linePoints(st, finder.alpha);
      const lo = Math.min(...current.speed);
      const hi = Math.max(...current.speed);
      ctx.lineWidth = 3 * pr;
      ctx.lineCap = "round";
      for (let i = 0; i < pts.length; i++) {
        ctx.strokeStyle = speedColour(current.speed[i]!, lo, hi);
        ctx.beginPath();
        ctx.moveTo(...toS(pts[i]!));
        ctx.lineTo(...toS(pts[(i + 1) % pts.length]!));
        ctx.stroke();
      }
      // The start line, the corner points, the car.
      const s0 = st.centre[0]!;
      const n0 = st.normal[0]!;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2 * pr;
      ctx.beginPath();
      ctx.moveTo(...toS([s0[0] + n0[0] * (width / 2), s0[1] + n0[1] * (width / 2)]));
      ctx.lineTo(...toS([s0[0] - n0[0] * (width / 2), s0[1] - n0[1] * (width / 2)]));
      ctx.stroke();
      ctx.fillStyle = C.handle;
      for (const p of control) {
        const [x, y] = toS(p);
        ctx.beginPath();
        ctx.arc(x, y, 4 * pr, 0, 2 * Math.PI);
        ctx.fill();
      }
      let t = lapClock;
      let k = 0;
      while (k < pts.length) {
        const dt = current.step[k]! / ((current.speed[k]! + current.speed[(k + 1) % pts.length]!) / 2);
        if (t < dt) break;
        t -= dt;
        k++;
      }
      const a = pts[k % pts.length]!;
      const b = pts[(k + 1) % pts.length]!;
      const u = Math.min(1, t / (current.step[k % pts.length]! / ((current.speed[k % pts.length]! + current.speed[(k + 1) % pts.length]!) / 2)));
      const [cx, cy] = toS([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(cx, cy, 5 * pr, 0, 2 * Math.PI);
      ctx.fill();
      // The panel.
      const m = 12 * pr;
      const pw = 290 * pr;
      ctx.fillStyle = C.panel;
      ctx.fillRect(m, m, pw, 86 * pr);
      ctx.fillStyle = C.text;
      ctx.font = `600 ${Math.round(12 * pr)}px -apple-system, system-ui, sans-serif`;
      ctx.fillText(`${label}: ${current.time.toFixed(2)} s`, m + 10 * pr, m + 18 * pr);
      ctx.font = `${Math.round(10 * pr)}px -apple-system, system-ui, sans-serif`;
      ctx.fillStyle = C.dim;
      const wings = car.downforce === 0 ? "no downforce" : car.downforce < 1 ? "a road car's spoilers" : "a race car's wings";
      ctx.fillText(`${trackName}, ${width} m wide; ${wings}`, m + 10 * pr, m + 34 * pr, pw - 20 * pr);
      ctx.fillText(`the centre line: ${centre.time.toFixed(2)} s; ${(centre.time - current.time).toFixed(2)} s quicker`, m + 10 * pr, m + 50 * pr, pw - 20 * pr);
      ctx.fillText(finder.note(), m + 10 * pr, m + 66 * pr, pw - 20 * pr);
      ctx.fillText(`${Math.round(lo * 3.6)} to ${Math.round(hi * 3.6)} km/h; drag the yellow points`, m + 10 * pr, m + 80 * pr, pw - 20 * pr);
      // The speed along the lap: this line against the centre line's.
      const gy = H - 160 * pr;
      const gh = 148 * pr;
      const gx = m;
      const gw = W - 2 * m;
      ctx.fillStyle = C.panel;
      ctx.fillRect(gx, gy, gw, gh);
      ctx.fillStyle = C.text;
      ctx.font = `600 ${Math.round(11 * pr)}px -apple-system, system-ui, sans-serif`;
      ctx.fillText("Speed round the lap (km/h): this line, and the centre line in grey", gx + 10 * pr, gy + 17 * pr);
      const vmax = Math.max(hi, ...centre.speed) * 1.05;
      const trace = (p: Profile, colour: string): void => {
        const total = p.step.reduce((s, v) => s + v, 0);
        let d = 0;
        ctx.strokeStyle = colour;
        ctx.lineWidth = 1.6 * pr;
        ctx.beginPath();
        p.speed.forEach((v, i) => {
          const x = gx + 10 * pr + (d / total) * (gw - 20 * pr);
          const y = gy + gh - 10 * pr - (v / vmax) * (gh - 34 * pr);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
          d += p.step[i]!;
        });
        ctx.stroke();
      };
      trace(centre, "rgba(160, 168, 184, 0.6)");
      trace(current, "#ffd166");
      ctx.fillStyle = C.dim;
      ctx.font = `${Math.round(9 * pr)}px -apple-system, system-ui, sans-serif`;
      ctx.fillText(`${Math.round(vmax * 3.6)}`, gx + 4 * pr, gy + 30 * pr);
    },
    pointer(event: LabPointerEvent, lab: Lab): void {
      const pr = lab.pixelRatio;
      if (event.kind === "down") {
        dragging = control.findIndex((p) => {
          const [x, y] = toS(p);
          return Math.hypot(x - event.x, y - event.y) < 12 * pr;
        });
      } else if (event.kind === "move" && dragging >= 0) {
        control[dragging] = fromS(event.x, event.y);
        st = stations(control, width);
        centre = profile(st.centre, car);
        finder.reset(st, car);
      } else if (event.kind === "up" && dragging >= 0) {
        dragging = -1;
        rebuild();
      }
    },
    key(event: LabKeyEvent, lab: Lab): void {
      if (event.kind === "down" && event.code === "KeyR") build(lab);
    },
  };
}
