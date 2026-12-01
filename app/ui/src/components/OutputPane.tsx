// The output pane: a transparent cut-out over the native GPU layer.
//
// It reports its rectangle to the core whenever layout changes, so the core
// can place the native layer exactly under it, and forwards pointer input
// in drawable pixels. Everything around the pane is painted opaque by the
// pane's own box-shadow, clipped by the wrapper: the page must paint
// nothing behind the pane itself (see `html.native` in styles.css).

import { type ReactNode, useEffect, useRef } from "react";
import { useCore } from "../core";
import type { PaneRect, PointerInput, Slot } from "../core/api";

export function OutputPane({
  slot = 0,
  label = "Output",
  overlay,
  banner,
  notice,
  onPointer,
  children,
}: {
  /** Which output pane this is (1: a comparison's second pane). */
  slot?: Slot;
  /** Accessible name (two panes need different ones). */
  label?: string;
  /** Centred over the pane: why nothing is running. */
  overlay?: ReactNode;
  /** Along the bottom: a problem while the output keeps running. */
  banner?: ReactNode;
  /** Top right, briefly: a snapshot or recording was saved. */
  notice?: ReactNode;
  /** Pointer input goes here instead of the core (web sketches). */
  onPointer?: (input: PointerInput) => void;
  /** Drawn by the web view inside the pane (a web sketch's canvas). */
  children?: ReactNode;
}) {
  const pointerTarget = useRef(onPointer);
  pointerTarget.current = onPointer;
  const core = useCore();
  const pane = useRef<HTMLElement>(null);

  // Rectangle reporting: on size changes, window resizes and display
  // changes; null when the pane goes away.
  useEffect(() => {
    const el = pane.current;
    if (!el) return;
    let last = "";
    const report = () => {
      const r = el.getBoundingClientRect();
      const rect: PaneRect = {
        x: r.left,
        y: r.top,
        width: r.width,
        height: r.height,
        scale: window.devicePixelRatio,
      };
      const key = JSON.stringify(rect);
      if (key !== last) {
        last = key;
        core.setPaneRect(rect, slot);
      }
    };
    const observer = new ResizeObserver(report);
    observer.observe(el);
    observer.observe(document.body);
    window.addEventListener("resize", report);
    const dpr = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    dpr.addEventListener("change", report);
    report();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", report);
      dpr.removeEventListener("change", report);
      core.setPaneRect(null, slot);
    };
  }, [core, slot]);

  // Pointer input, in drawable pixels relative to the pane.
  useEffect(() => {
    const el = pane.current;
    if (!el) return;
    const send = (kind: PointerInput["kind"], e: PointerEvent | WheelEvent, delta?: number) => {
      const r = el.getBoundingClientRect();
      const s = window.devicePixelRatio;
      const input: PointerInput = {
        kind,
        x: (e.clientX - r.left) * s,
        y: (e.clientY - r.top) * s,
        buttons: e.buttons,
        delta,
      };
      if (pointerTarget.current) pointerTarget.current(input);
      else core.sendPointer(input, slot);
    };
    const down = (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId);
      send("down", e);
    };
    const move = (e: PointerEvent) => send("move", e);
    const up = (e: PointerEvent) => send("up", e);
    const leave = (e: PointerEvent) => send("leave", e);
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      send("wheel", e, e.deltaY);
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("wheel", wheel);
    };
  }, [core, slot]);

  return (
    <div className="relative min-h-0 flex-1 overflow-hidden p-3">
      <section
        ref={pane}
        data-testid={slot === 0 ? "output-pane" : `output-pane-${slot}`}
        aria-label={label}
        className="relative h-full w-full cursor-crosshair touch-none"
        style={{ boxShadow: "0 0 0 1px #3b4352, 0 0 0 200vmax var(--color-ground)" }}
      >
        {children || (!core.native && <BrowserPlaceholder />)}
        {overlay && (
          <div className="absolute inset-0 flex items-center justify-center p-6">
            <div className="max-w-lg rounded-xl border border-line bg-card p-5 text-sm leading-6 shadow-xl">
              {overlay}
            </div>
          </div>
        )}
        {banner && (
          <div className="absolute inset-x-3 bottom-3 rounded-lg border border-danger/50 bg-card/95 px-4 py-3 text-sm shadow-xl">
            {banner}
          </div>
        )}
        {notice && (
          <div className="absolute top-3 right-3 rounded-lg border border-line bg-card/95 px-3.5 py-2 text-[13px] shadow-xl">
            {notice}
          </div>
        )}
      </section>
    </div>
  );
}

/** In a plain browser there is no native layer; show where it would be. */
function BrowserPlaceholder() {
  return (
    <div className="absolute inset-0 flex items-end justify-start bg-[radial-gradient(ellipse_at_30%_20%,#1f4e7d,#0b1220_70%)] p-4">
      <span className="rounded-md bg-ground/80 px-2.5 py-1 text-xs text-muted">
        Native output appears here in the desktop app
      </span>
    </div>
  );
}
