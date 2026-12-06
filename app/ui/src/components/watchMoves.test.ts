// The logic of watchMoves against a fake IntersectionObserver (jsdom has
// neither layout nor IntersectionObserver): the root margin it computes,
// re-arming after a move, adopting a first share just under 1, and
// stopping. The real browser behaviour is covered by the end-to-end test
// "reports the pane rectangle when the pane moves without resizing".

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { watchMoves } from "./watchMoves";

type Rect = { left: number; top: number; width: number; height: number };

class FakeObserver {
  static made: FakeObserver[] = [];
  disconnected = false;
  observed: Element[] = [];
  constructor(
    public callback: IntersectionObserverCallback,
    public options: IntersectionObserverInit,
  ) {
    FakeObserver.made.push(this);
  }
  observe(el: Element) {
    this.observed.push(el);
  }
  disconnect() {
    this.disconnected = true;
  }
  /** Delivers one entry with this visible share. */
  report(ratio: number) {
    this.callback(
      [{ intersectionRatio: ratio } as IntersectionObserverEntry],
      this as unknown as IntersectionObserver,
    );
  }
}

function element(rect: Rect): Element & { rect: Rect } {
  const el = document.createElement("div") as unknown as Element & { rect: Rect };
  el.rect = rect;
  el.getBoundingClientRect = () => {
    const r = el.rect;
    return {
      ...r,
      x: r.left,
      y: r.top,
      right: r.left + r.width,
      bottom: r.top + r.height,
      toJSON: () => r,
    } as DOMRect;
  };
  return el;
}

function latest(): FakeObserver {
  const last = FakeObserver.made[FakeObserver.made.length - 1];
  if (!last) throw new Error("no observer was made");
  return last;
}

beforeEach(() => {
  FakeObserver.made = [];
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  Object.defineProperty(document.documentElement, "clientWidth", { configurable: true, value: 1000 });
  Object.defineProperty(document.documentElement, "clientHeight", { configurable: true, value: 800 });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("watchMoves", () => {
  it("shrinks the viewport to the element's rectangle", () => {
    const el = element({ left: 100, top: 50, width: 300, height: 200 });
    watchMoves(el, () => {});
    expect(FakeObserver.made).toHaveLength(1);
    // Insets: top 50, right 1000 − 400, bottom 800 − 250, left 100.
    expect(latest().options.rootMargin).toBe("-50px -600px -550px -100px");
    expect(latest().options.threshold).toBe(1);
    expect(latest().observed).toEqual([el]);
  });

  it("reports a move once and watches the new place", () => {
    const el = element({ left: 100, top: 50, width: 300, height: 200 });
    const onMove = vi.fn();
    watchMoves(el, onMove);
    const first = latest();
    first.report(1); // where things stand: nothing moved
    expect(onMove).not.toHaveBeenCalled();
    el.rect = { left: 137, top: 73, width: 300, height: 200 };
    first.report(0.8);
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(first.disconnected).toBe(true);
    expect(latest()).not.toBe(first);
    expect(latest().options.rootMargin).toBe("-73px -563px -527px -137px");
  });

  it("adopts a first share just under 1, reporting it in case it was a move", () => {
    const el = element({ left: 10.5, top: 20.25, width: 300, height: 200 });
    const onMove = vi.fn();
    watchMoves(el, onMove);
    latest().report(0.995);
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(latest().options.threshold).toBe(0.995);
    latest().report(0.995); // the re-armed observer's own first report
    expect(onMove).toHaveBeenCalledTimes(1);
  });

  it("does not lose a move made before the observer's first report", () => {
    // The bug the end-to-end test found: the pane moved back right after
    // the watcher re-armed, the first report showed it, and it was taken
    // for rounding.
    const el = element({ left: 100, top: 50, width: 300, height: 200 });
    const onMove = vi.fn();
    watchMoves(el, onMove);
    el.rect = { left: 63, top: 27, width: 300, height: 200 };
    latest().report(0.85);
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(latest().options.rootMargin).toBe("-27px -637px -573px -63px");
  });

  it("re-arms on request from where the element is now", () => {
    const el = element({ left: 100, top: 50, width: 300, height: 200 });
    const watch = watchMoves(el, () => {});
    const before = latest();
    el.rect = { left: 100, top: 50, width: 200, height: 100 };
    watch.rearm();
    expect(before.disconnected).toBe(true);
    expect(latest().options.rootMargin).toBe("-50px -700px -650px -100px");
  });

  it("does not watch an element without a size, and stops when asked", () => {
    const empty = element({ left: 0, top: 0, width: 0, height: 0 });
    watchMoves(empty, () => {});
    expect(FakeObserver.made).toHaveLength(0);
    const el = element({ left: 1, top: 1, width: 10, height: 10 });
    watchMoves(el, () => {}).stop();
    expect(latest().disconnected).toBe(true);
  });
});
