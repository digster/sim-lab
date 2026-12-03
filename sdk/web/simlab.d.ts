// Types for Sim Lab web sketches (docs/web-runtime.md), for editors: reference
// this file from a TypeScript sketch to get completion and type errors there.
//
//   /// <reference path="../../../sdk/web/simlab.d.ts" />
//
// Sim Lab itself only strips types when it runs a sketch; it does not check them.

/** The sketch's view of the lab, passed to setup, draw, resize, pointer and key. */
interface Lab {
  /** The canvas, sized to the output pane in device pixels. */
  readonly canvas: OffscreenCanvas;
  /** A 2D context, made on first use (use `canvas.getContext` in setup for others). */
  readonly ctx: OffscreenCanvasRenderingContext2D;
  /** The canvas size in pixels. */
  readonly width: number;
  readonly height: number;
  /** Device pixels per CSS pixel (2 on a Retina display). */
  readonly pixelRatio: number;
  /** Seconds since start (stops while paused), seconds since the last frame, frames drawn. */
  readonly time: number;
  readonly delta: number;
  readonly frame: number;
  /** The parameters' current values, by name from the manifest: numbers, booleans, `"#rrggbb"` colours, a choice's option text. */
  readonly params: Record<string, number | boolean | string>;
  /** The pointer in canvas pixels. */
  readonly pointer: { x: number; y: number; down: boolean; inside: boolean };
  /** Physical keys held while the output has focus: "KeyW", "ArrowLeft", "Space". */
  readonly keys: ReadonlySet<string>;
}

/** A pointer event over the output, in canvas pixels. */
interface LabPointerEvent {
  kind: "down" | "move" | "up" | "leave" | "wheel";
  x: number;
  y: number;
  buttons: number;
  /** Wheel delta, for `wheel`. */
  delta?: number;
}

/** A key going down or up while the output has focus. */
interface LabKeyEvent {
  kind: "down" | "up";
  /** The character or key name: "a", "A", "ArrowLeft". */
  key: string;
  /** The physical key whatever the layout: "KeyA", "ArrowLeft", "Space". */
  code: string;
  repeat: boolean;
  shift: boolean;
  ctrl: boolean;
  alt: boolean;
  meta: boolean;
}
