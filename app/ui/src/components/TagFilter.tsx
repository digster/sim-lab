// The gallery's tag filter: "All" and one chip per tag. A large library has
// far more tags than fit, so the chips fold to their first FOLDED_ROWS rows,
// with a toggle that shows the rest ("Show 142 more") and folds them again.
//
// How the fold works: the chips stay in one flex-wrap list whether folded or
// not, and a max-height clips the folded list. The browser still lays out
// every chip, so each chip's offsetTop says which row it landed on at the
// current width; `chipsInRows` turns those into "how many chips fit". Chips
// past the fold are made invisible and inert (not just clipped) so Tab cannot
// reach them and scroll the clipped box. A ResizeObserver re-measures when
// the width changes, so the count follows the window.

import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronIcon } from "./icons";

/** Rows of chips shown while folded. */
export const FOLDED_ROWS = 2;

/**
 * How many chips sit in the first `rows` rows, given each chip's offsetTop in
 * layout order. Flex-wrap fills rows in order, so a new row starts wherever
 * the top moves down, and the chips that fit are always a prefix.
 */
export function chipsInRows(tops: number[], rows: number): number {
  let row = 0;
  for (let i = 1; i < tops.length; i++) {
    // Chips in one row share a top; allow a pixel for rounding.
    if ((tops[i] ?? 0) - (tops[i - 1] ?? 0) > 1) {
      row++;
      if (row >= rows) return i;
    }
  }
  return tops.length;
}

export function TagFilter({
  tags,
  selected,
  onSelect,
}: {
  tags: string[];
  /** The active tag, or null for "All". */
  selected: string | null;
  onSelect: (tag: string | null) => void;
}) {
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  // How many chips fit in FOLDED_ROWS rows at the current width; all of them
  // until the first measurement (which runs before the first paint).
  const [fits, setFits] = useState(Number.POSITIVE_INFINITY);
  // A selected tag the fold would hide (picked while expanded, or pushed down
  // by a narrower window). While folded it moves up next to "All", so the
  // active filter is never out of sight.
  const [pinned, setPinned] = useState<string | null>(null);

  const pin = !expanded && selected !== null && selected === pinned && tags.includes(selected);
  const chips = useMemo<(string | null)[]>(
    () => (pin ? [null, selected, ...tags.filter((t) => t !== selected)] : [null, ...tags]),
    [pin, selected, tags],
  );

  const measure = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    const tops = Array.from(list.children, (el) => (el as HTMLElement).offsetTop);
    const count = chipsInRows(tops, FOLDED_ROWS);
    setFits(count);
    if (!expanded && selected !== null && chips.indexOf(selected) >= count) setPinned(selected);
  }, [chips, expanded, selected]);

  // Measure after every layout change React makes, and again whenever the
  // list's size changes (window resizes, the fold opening or closing) or a
  // chip's does. Chips can change size while the folded box keeps its own
  // (a web font arriving after the first measurement), so they are watched
  // too; one observer batches them into a single callback per frame.
  useLayoutEffect(() => {
    measure();
    const list = listRef.current;
    if (!list) return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(list);
    for (const chip of list.children) observer.observe(chip);
    return () => observer.disconnect();
  }, [measure]);

  const overflows = fits < chips.length;
  const folded = !expanded && overflows;

  return (
    <fieldset className="m-0 flex min-w-0 items-start gap-2 border-0 p-0">
      <legend className="sr-only">Filter by tag</legend>
      {/* -m-1 p-1 leaves room inside the clipped box for the focus outline
          (2px, offset 2px), so chips on its edges keep a whole ring. The
          folded height is FOLDED_ROWS chips (h-10) with one gap-2 between
          them, plus that padding: 2 × 2.5rem + 0.5rem + 2 × 0.25rem. */}
      <div
        ref={listRef}
        id={listId}
        className={`-m-1 flex min-w-0 flex-1 flex-wrap gap-2 p-1 ${folded ? "max-h-[6rem] overflow-hidden" : ""}`}
      >
        {chips.map((t, i) => {
          const hidden = folded && i >= fits;
          return (
            <button
              key={t ?? "all"}
              type="button"
              aria-pressed={selected === t}
              inert={hidden}
              onClick={() => onSelect(t)}
              className={`h-10 rounded-full border px-4 text-sm font-medium capitalize ${
                selected === t ? "border-accent bg-chip-on text-ink" : "border-line text-muted hover:text-ink"
              } ${hidden ? "invisible" : ""}`}
            >
              {t ?? "All"}
            </button>
          );
        })}
      </div>
      {overflows && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded((e) => !e)}
          className="flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-accent hover:text-accent-strong"
        >
          {expanded ? "Show less" : `Show ${chips.length - fits} more`}
          <ChevronIcon size={16} className={expanded ? "-rotate-90" : "rotate-90"} />
        </button>
      )}
    </fieldset>
  );
}
