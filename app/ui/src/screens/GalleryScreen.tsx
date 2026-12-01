// Screen 1: every experiment as a thumbnail and a title, with search and tags.

import { useMemo, useState } from "react";
import { EmptyState, ExperimentCard } from "../components/cards";
import { AppHeader, SearchBox } from "../components/chrome";
import { RefreshIcon } from "../components/icons";
import { useCore } from "../core";
import type { ExperimentSummary } from "../core/bindings/ExperimentSummary";
import { useAsync } from "../lib/useAsync";
import { useNavigation } from "../state/navigation";

export function matches(e: ExperimentSummary, query: string, tag: string | null): boolean {
  if (tag && !e.tags.includes(tag)) return false;
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [e.title, e.description, ...e.tags].some((s) => s.toLowerCase().includes(q));
}

export function GalleryScreen() {
  const core = useCore();
  const nav = useNavigation();
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [rescanning, setRescanning] = useState(false);
  const library = useAsync(() => core.listExperiments(), [core]);

  const experiments = library.data?.experiments ?? [];
  const tags = useMemo(() => [...new Set(experiments.flatMap((e) => e.tags))].sort(), [experiments]);
  const shown = experiments.filter((e) => matches(e, query, tag));

  const rescan = async () => {
    setRescanning(true);
    await core.rescan();
    library.reload();
    setRescanning(false);
  };

  return (
    <div className="flex h-full flex-col bg-ground">
      <AppHeader
        center={<SearchBox value={query} onChange={setQuery} />}
        end={
          <button
            type="button"
            onClick={rescan}
            disabled={rescanning}
            className="flex h-10 items-center gap-2 rounded-lg border border-line px-3.5 text-sm font-semibold text-ink hover:border-accent/60 disabled:opacity-50"
          >
            <RefreshIcon size={16} className={rescanning ? "animate-spin" : ""} />
            Reload
          </button>
        }
      />
      <main className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto w-full max-w-[1248px] px-6 pt-10 pb-14">
          <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-3xl font-semibold">Experiments</h1>
              <p className="mt-1.5 text-sm text-muted">
                Each experiment groups the algorithms that tackle the same problem.
              </p>
            </div>
            {tags.length > 0 && (
              <fieldset className="m-0 flex flex-wrap gap-2 border-0 p-0">
                <legend className="sr-only">Filter by tag</legend>
                {[null, ...tags].map((t) => (
                  <button
                    key={t ?? "all"}
                    type="button"
                    aria-pressed={tag === t}
                    onClick={() => setTag(t)}
                    className={`h-10 rounded-full border px-4 text-sm font-medium capitalize ${
                      tag === t
                        ? "border-accent bg-chip-on text-ink"
                        : "border-line text-muted hover:text-ink"
                    }`}
                  >
                    {t ?? "All"}
                  </button>
                ))}
              </fieldset>
            )}
          </div>

          {library.error || library.data?.error ? (
            <EmptyState title="The library could not be read">
              <p>{library.data?.error ?? library.error}</p>
            </EmptyState>
          ) : library.loading && !library.data ? null : experiments.length === 0 ? (
            <EmptyState title="No experiments yet">
              <p>
                Add a folder with an <code className="font-mono text-ink">experiment.toml</code> to{" "}
                <code className="font-mono text-ink">{library.data?.root}</code>.
              </p>
            </EmptyState>
          ) : shown.length === 0 ? (
            <EmptyState title="Nothing matches">
              <p>Try another search or tag.</p>
            </EmptyState>
          ) : (
            <div className="grid gap-6 [grid-template-columns:repeat(auto-fill,minmax(260px,1fr))]">
              {shown.map((e) => (
                <ExperimentCard
                  key={e.id}
                  experiment={e}
                  onOpen={() => nav.go({ screen: "experiment", experimentId: e.id })}
                />
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
