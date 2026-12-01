// Messages between the interface and a web sketch's worker.
//
// The worker owns the sketch: it imports the sketch's module, holds the
// OffscreenCanvas the pane's <canvas> handed over, and runs the frame loop.
// The interface sends input and controls; the worker sends logs, errors,
// measurements and captured frames.

import type { KeyInput, ParamValues, PointerInput } from "../core/api";

export type ToWorker =
  | {
      type: "start";
      /** URL of the module the sketch starts from. */
      entry: string;
      canvas: OffscreenCanvas;
      width: number;
      height: number;
      pixelRatio: number;
      params: ParamValues;
    }
  | { type: "params"; values: ParamValues }
  | { type: "pointer"; input: PointerInput }
  | { type: "key"; input: KeyInput }
  | { type: "pause"; paused: boolean }
  | { type: "resize"; width: number; height: number; pixelRatio: number }
  | { type: "capture"; id: number };

export type LogLevel = "info" | "warn" | "error";

export type FromWorker =
  | { type: "ready" }
  | { type: "log"; level: LogLevel; text: string }
  /** The sketch threw or did not load; it has stopped. */
  | { type: "error"; message: string }
  | { type: "stats"; fps: number; frameMs: number; paused: boolean }
  | { type: "captured"; id: number; png?: ArrayBuffer; error?: string };
