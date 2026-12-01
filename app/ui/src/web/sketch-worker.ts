// The web runtime: runs one sketch in a dedicated worker.
//
// A sketch is an ES module exporting any of:
//   setup(lab)          once, before the first frame (may be async)
//   draw(lab)           every frame while running
//   resize(lab)         after the canvas changed size
//   pointer(event, lab) for each pointer event (down/move/up/leave/wheel)
//   key(event, lab)     for each key going down or up while the pane has focus
// `lab` (below) holds the canvas, a lazily made 2D context, time, the
// pointer and the parameter values. See docs/web-runtime.md.
//
// Running in a worker keeps the interface responsive whatever the sketch
// does (stopping it is `terminate()`), and keeps the app's own APIs out of
// its reach. The worker reports logs (budgeted), errors with the location
// in the sketch's files, and its frame rate.

import type { KeyInput, ParamValues, PointerInput } from "../core/api";
import { describeErrorMapped } from "./locate";
import type { FromWorker, LogLevel, ToWorker } from "./protocol";

/** What this file uses of the dedicated worker scope. */
interface WorkerScope {
  postMessage(message: FromWorker, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null;
  addEventListener(type: "error" | "unhandledrejection", listener: (event: Event) => void): void;
  requestAnimationFrame?: (callback: (time: number) => void) => number;
}
const scope = globalThis as unknown as WorkerScope;
const post = (message: FromWorker, transfer?: Transferable[]) => scope.postMessage(message, transfer);

interface Sketch {
  setup?(lab: Lab): void | Promise<void>;
  draw?(lab: Lab): void;
  resize?(lab: Lab): void;
  pointer?(event: PointerInput, lab: Lab): void;
  key?(event: KeyInput, lab: Lab): void;
}

/** The sketch's view of the lab. */
class Lab {
  time = 0;
  delta = 0;
  frame = 0;
  readonly pointer = { x: -1, y: -1, down: false, inside: false };
  /** Physical keys held (`KeyboardEvent.code`: "KeyW", "ArrowLeft", "Space"). */
  readonly keys = new Set<string>();
  private context: OffscreenCanvasRenderingContext2D | null = null;

  constructor(
    readonly canvas: OffscreenCanvas,
    public pixelRatio: number,
    public params: ParamValues,
  ) {}

  get width(): number {
    return this.canvas.width;
  }

  get height(): number {
    return this.canvas.height;
  }

  /** A 2D context, made on first use (use `canvas.getContext` in setup for others). */
  get ctx(): OffscreenCanvasRenderingContext2D {
    if (!this.context) {
      const context = this.canvas.getContext("2d");
      if (!context) throw new Error("this canvas already has another kind of context");
      this.context = context;
    }
    return this.context;
  }
}

// --- logs: console output goes to the app's console, at most 200 lines a second.

const LINES_PER_SECOND = 200;
let budget = { since: 0, used: 0, dropped: 0 };

function format(value: unknown): string {
  if (typeof value === "string") return value;
  if (value instanceof Error) return value.stack ?? value.message;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function log(level: LogLevel, text: string) {
  // Vite's development client runs in the worker too; its lines are not the sketch's.
  if (text.startsWith("[vite]")) return;
  const now = performance.now();
  if (now - budget.since > 1000) {
    if (budget.dropped > 0) post({ type: "log", level: "warn", text: `… ${budget.dropped} lines dropped` });
    budget = { since: now, used: 0, dropped: 0 };
  }
  if (budget.used++ < LINES_PER_SECOND) post({ type: "log", level, text });
  else budget.dropped++;
}

for (const [method, level] of [
  ["log", "info"],
  ["info", "info"],
  ["debug", "info"],
  ["warn", "warn"],
  ["error", "error"],
] as const) {
  console[method] = (...args: unknown[]) => log(level, args.map(format).join(" "));
}

// --- the sketch.

let sketch: Sketch = {};
let lab: Lab | null = null;
let base = "";
let entry = { url: "", name: "" };
let paused = false;
let stopped = false;
let last = 0;
// Frame-rate bookkeeping, reported twice a second.
let stats = { since: 0, frames: 0, busy: 0 };

function fail(error: unknown) {
  if (stopped) return;
  stopped = true;
  // TypeScript positions are mapped back through the served file's source map.
  const load = (url: string) => fetch(url).then((r) => r.text());
  void describeErrorMapped(error, base, entry, load).then((message) => post({ type: "error", message }));
}

scope.addEventListener("error", (event) =>
  fail((event as ErrorEvent).error ?? (event as ErrorEvent).message),
);
scope.addEventListener("unhandledrejection", (event) => fail((event as PromiseRejectionEvent).reason));

const nextFrame = (callback: (time: number) => void) =>
  scope.requestAnimationFrame
    ? scope.requestAnimationFrame(callback)
    : setTimeout(() => callback(performance.now()), 1000 / 60);

function frame(now: number) {
  if (stopped || !lab) return;
  const delta = last ? Math.min((now - last) / 1000, 0.25) : 0;
  last = now;
  if (!paused) {
    lab.delta = delta;
    lab.time += delta;
    const started = performance.now();
    try {
      sketch.draw?.(lab);
    } catch (error) {
      fail(error);
      return;
    }
    lab.frame++;
    stats.frames++;
    stats.busy += performance.now() - started;
  }
  if (now - stats.since >= 500) {
    const elapsed = (now - stats.since) / 1000;
    post({
      type: "stats",
      fps: stats.since ? stats.frames / elapsed : 0,
      frameMs: stats.frames ? stats.busy / stats.frames : 0,
      paused,
    });
    stats = { since: now, frames: 0, busy: 0 };
  }
  nextFrame(frame);
}

async function start(message: Extract<ToWorker, { type: "start" }>) {
  entry = { url: message.entry, name: message.entry.split("/").pop() ?? message.entry };
  base = message.entry.startsWith("blob:") ? "" : message.entry.slice(0, message.entry.lastIndexOf("/") + 1);
  if (entry.url.startsWith("blob:")) entry.name = new URL(entry.url).hash.slice(1) || "sketch.js";
  message.canvas.width = message.width;
  message.canvas.height = message.height;
  lab = new Lab(message.canvas, message.pixelRatio, message.params);
  try {
    sketch = (await import(/* @vite-ignore */ message.entry)) as Sketch;
    if (!sketch.draw && !sketch.setup) {
      throw new Error("the sketch exports neither draw(lab) nor setup(lab)");
    }
    await sketch.setup?.(lab);
  } catch (error) {
    fail(error);
    return;
  }
  post({ type: "ready" });
  nextFrame(frame);
}

async function capture(id: number) {
  try {
    if (!lab) throw new Error("the sketch has not started");
    const blob = await lab.canvas.convertToBlob({ type: "image/png" });
    const png = await blob.arrayBuffer();
    post({ type: "captured", id, png }, [png]);
  } catch (error) {
    post({ type: "captured", id, error: String(error) });
  }
}

scope.onmessage = ({ data }) => {
  switch (data.type) {
    case "start":
      void start(data);
      break;
    case "params":
      if (lab) lab.params = data.values;
      break;
    case "pause":
      paused = data.paused;
      break;
    case "resize":
      if (!lab) break;
      lab.canvas.width = data.width;
      lab.canvas.height = data.height;
      lab.pixelRatio = data.pixelRatio;
      try {
        sketch.resize?.(lab);
      } catch (error) {
        fail(error);
      }
      break;
    case "key": {
      if (!lab) break;
      if (data.input.kind === "down") lab.keys.add(data.input.code);
      else lab.keys.delete(data.input.code);
      try {
        sketch.key?.(data.input, lab);
      } catch (error) {
        fail(error);
      }
      break;
    }
    case "pointer": {
      if (!lab) break;
      const { kind, x, y } = data.input;
      Object.assign(lab.pointer, {
        x,
        y,
        inside: kind !== "leave",
        down: kind === "down" ? true : kind === "up" || kind === "leave" ? false : lab.pointer.down,
      });
      try {
        sketch.pointer?.(data.input, lab);
      } catch (error) {
        fail(error);
      }
      break;
    }
    case "capture":
      void capture(data.id);
      break;
  }
};
