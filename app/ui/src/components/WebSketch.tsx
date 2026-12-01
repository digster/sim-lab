// A web sketch filling the output pane: a <canvas> handed to a worker
// (WebRunner) that runs the sketch's module.
//
// The canvas is created inside the effect rather than rendered by React:
// a canvas hands over its drawing only once, and StrictMode (and restarts)
// run the effect again, which needs a fresh one each time. Remount with a
// new `key` to restart the sketch.

import { type RefObject, useEffect, useRef } from "react";
import type { ParamValues } from "../core/api";
import { type RunnerEvents, WebRunner } from "../web/runner";

export function WebSketch({
  entry,
  params,
  paused,
  runner,
  events,
}: {
  /** URL of the sketch's entry module. */
  entry: string;
  /** Current parameter values (sent to the sketch when they change). */
  params: ParamValues;
  paused: boolean;
  /** Receives the running sketch's runner (null when stopped). */
  runner: RefObject<WebRunner | null>;
  events: RunnerEvents;
}) {
  const host = useRef<HTMLDivElement>(null);
  // Read once at start; the effect must not restart when they change.
  const initial = useRef({ params, paused, events });
  initial.current.events = events;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const canvas = document.createElement("canvas");
    canvas.className = "absolute inset-0 h-full w-full";
    canvas.setAttribute("aria-label", "Sketch output");
    el.append(canvas);
    const size = () => {
      const pixelRatio = window.devicePixelRatio;
      return {
        width: Math.max(1, Math.round(el.clientWidth * pixelRatio)),
        height: Math.max(1, Math.round(el.clientHeight * pixelRatio)),
        pixelRatio,
      };
    };
    // Events go through the ref so the latest handlers are used.
    const forward: RunnerEvents = {
      ready: () => initial.current.events.ready(),
      log: (level, text) => initial.current.events.log(level, text),
      error: (message) => initial.current.events.error(message),
      stats: (fps, frameMs, isPaused) => initial.current.events.stats(fps, frameMs, isPaused),
    };
    const run = new WebRunner(canvas, entry, size(), initial.current.params, forward);
    if (initial.current.paused) run.pause(true);
    runner.current = run;

    let last = "";
    const observer = new ResizeObserver(() => {
      const s = size();
      const key = `${s.width}x${s.height}@${s.pixelRatio}`;
      if (key !== last) {
        last = key;
        run.resize(s.width, s.height, s.pixelRatio);
      }
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      run.stop();
      if (runner.current === run) runner.current = null;
      canvas.remove();
    };
  }, [entry, runner]);

  useEffect(() => {
    runner.current?.pause(paused);
  }, [paused, runner]);

  useEffect(() => {
    runner.current?.setParams(params);
  }, [params, runner]);

  return <div ref={host} className="absolute inset-0 bg-black" data-testid="web-sketch" />;
}
