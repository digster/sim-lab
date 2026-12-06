// Noticing when an element moves on screen, whatever moved it: a sibling
// changing size, a transform, a font or picture loading, the window
// resizing. A ResizeObserver only notices size changes, and the output
// pane's native layer has to follow its position too.
//
// Browsers have no position observer, so this uses the trick Floating UI's
// `autoUpdate` uses for layout shifts: an IntersectionObserver whose root
// margin shrinks the viewport to exactly the element's rectangle, with a
// threshold of 1. While the element stays put, it is entirely inside that
// shrunken viewport. Move it by a pixel (or resize the window, which moves
// the shrunken viewport's far edges) and part of it is outside: the visible
// share drops below the threshold and the observer fires. Then measure
// again and set up a new observer around the new rectangle. Nothing runs
// while nothing moves, unlike checking the position every frame.

export interface MoveWatch {
  /** Stops watching. */
  stop(): void;
  /**
   * Watches from where the element is now. Call after its size changes: a
   * smaller element sits inside the old shrunken viewport, where a move
   * would go unnoticed.
   */
  rearm(): void;
}

/**
 * Calls `onMove` after every move of `element` (and, harmlessly, sometimes
 * when nothing moved: the caller should ignore an unchanged rectangle).
 * Moves under a pixel may go unnoticed: the margins are whole pixels.
 */
export function watchMoves(element: Element, onMove: () => void): MoveWatch {
  let observer: IntersectionObserver | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;

  const stop = () => {
    clearTimeout(retry);
    observer?.disconnect();
    observer = null;
  };

  /** Watches the element where it is now, for a visible share other than `threshold`. */
  const arm = (threshold: number) => {
    stop();
    const r = element.getBoundingClientRect();
    // Nothing to watch until it has a size (the owner re-arms when it gets one).
    if (r.width === 0 || r.height === 0) return;
    const viewport = document.documentElement;
    // Insets from each side of the viewport to the element, rounded down
    // so the shrunken viewport is never smaller than the element.
    const top = Math.floor(r.top);
    const left = Math.floor(r.left);
    const right = Math.floor(viewport.clientWidth - r.right);
    const bottom = Math.floor(viewport.clientHeight - r.bottom);
    let first = true;
    observer = new IntersectionObserver(
      (entries) => {
        const ratio = entries[entries.length - 1]?.intersectionRatio ?? 0;
        if (ratio === threshold) {
          first = false;
          return;
        }
        if (first && ratio > 0) {
          // An observer always reports once when it starts. A share other
          // than expected then is either rounding (an element a sliver
          // outside its whole-pixel viewport, or clipped by an ancestor:
          // watch for that share from now on) or a move since this was set
          // up (a move right after the last one). Which, it cannot tell, so
          // it reports and watches from the new place: a move is never lost.
          // (Watching for a share under 1, a move that shows more of a
          // clipped element can go unnoticed; the output pane is never
          // clipped.)
          first = false;
          onMove();
          arm(ratio);
          return;
        }
        if (ratio === 0) {
          // The margins could not apply (off screen, or no size in the
          // layout yet): look again in a moment.
          stop();
          retry = setTimeout(() => {
            onMove();
            arm(1);
          }, 1000);
          return;
        }
        onMove();
        arm(1);
      },
      {
        rootMargin: `${-top}px ${-right}px ${-bottom}px ${-left}px`,
        threshold: Math.min(1, Math.max(threshold, 1e-7)),
      },
    );
    observer.observe(element);
  };

  arm(1);
  return { stop, rearm: () => arm(1) };
}
