// The console under the output: build messages, compile errors, logs.

import { useEffect, useRef } from "react";
import type { ConsoleLine } from "../core/api";
import { TrashIcon } from "./icons";

const LEVEL_CLASS: Record<ConsoleLine["level"], string> = {
  info: "text-muted",
  warn: "text-warm",
  error: "text-danger",
};

function time(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour12: false });
}

/** A console line plus a stable id for rendering. */
export type ConsoleEntry = ConsoleLine & { id: number };

export function ConsolePanel({
  lines,
  tags,
  onClear,
}: {
  lines: ConsoleEntry[];
  /** In a comparison: a name per output slot, shown on its lines. */
  tags?: string[];
  onClear: () => void;
}) {
  const end = useRef<HTMLDivElement>(null);
  // Keep the newest line in view. Block body: scroll methods return a
  // Promise in newer browsers, and an effect may only return a cleanup.
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll when lines change.
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [lines]);
  return (
    <section aria-label="Console" className="flex h-44 shrink-0 flex-col border-t border-line bg-ground">
      <div className="flex items-center justify-between px-4 pt-1.5">
        <h3 className="text-xs font-semibold tracking-wider text-muted uppercase">Console</h3>
        <button
          type="button"
          aria-label="Clear console"
          onClick={onClear}
          className="flex size-8 items-center justify-center rounded-lg text-muted hover:text-ink"
        >
          <TrashIcon size={15} />
        </button>
      </div>
      <div
        className="min-h-0 flex-1 overflow-auto px-4 pb-3 font-mono text-xs leading-5 select-text"
        data-testid="console-lines"
      >
        {lines.length === 0 && <p className="text-faint">Nothing yet.</p>}
        {lines.map((line) => (
          <div key={line.id} className={`whitespace-pre-wrap ${LEVEL_CLASS[line.level]}`}>
            <span className="text-faint">{time(line.time)} </span>
            {tags?.[line.slot] && <span className="text-accent">{tags[line.slot]} </span>}
            <span className="text-faint">[{line.source}]</span> {line.text}
          </div>
        ))}
        <div ref={end} />
      </div>
    </section>
  );
}
