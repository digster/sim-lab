// Screen 1: every experiment as a thumbnail and a title, with search across
// experiments and algorithms, tags, and "New experiment". It follows the
// experiments folder live (the core's watcher reports changes).

import { useEffect, useMemo, useState } from "react";
import { AlgorithmCard, EmptyState, ExperimentCard } from "../components/cards";
import { AppHeader, SearchBox } from "../components/chrome";
import { NewExperimentDialog } from "../components/dialogs";
import { PlusIcon, RefreshIcon } from "../components/icons";
import { useCore } from "../core";
import { allTags, search } from "../lib/search";
import { useAsync } from "../lib/useAsync";
import { useNavigation } from "../state/navigation";

export function GalleryScreen() {
  const core = useCore();
  const nav = useNavigation();
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [rescanning, setRescanning] = useState(false);
  const [creating, setCreating] = useState(false);
  const library = useAsync(() => core.listExperiments(), [core]);
  const reload = library.reload;
  useEffect(() => core.onLibraryChanged(() => reload()), [core, reload]);

  const experiments = library.data?.experiments ?? [];
  const algorithms = library.data?.algorithms ?? [];
  const tags = useMemo(() => allTags(experiments, algorithms), [experiments, algorithms]);
  const results = search(experiments, algorithms, query, tag);
  const shown = results.experiments;
  const titles = new Map(experiments.map((e) => [e.id, e.title]));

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
          <div className="flex gap-2">
            <button
              type="button"
              onClick={rescan}
              disabled={rescanning}
              className="flex h-10 items-center gap-2 rounded-lg border border-line px-3.5 text-sm font-semibold text-ink hover:border-accent/60 disabled:opacity-50"
            >
              <RefreshIcon size={16} className={rescanning ? "animate-spin" : ""} />
              Reload
            </button>
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="flex h-10 items-center gap-2 rounded-lg bg-accent px-3.5 text-sm font-semibold text-ground hover:bg-accent-strong"
            >
              <PlusIcon size={16} />
              New experiment
            </button>
          </div>
        }
      />
      {creating && (
        <NewExperimentDialog
          onClose={() => setCreating(false)}
          onCreated={(id) => {
            setCreating(false);
            nav.go({ screen: "experiment", experimentId: id });
          }}
        />
      )}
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
            <>
              <div className="grid gap-6 [grid-template-columns:repeat(auto-fill,minmax(260px,1fr))]">
                {shown.map((e) => (
                  <ExperimentCard
                    key={e.id}
                    experiment={e}
                    onOpen={() => nav.go({ screen: "experiment", experimentId: e.id })}
                  />
                ))}
              </div>
              {results.algorithms.length > 0 && (
                <section aria-labelledby="matching-algorithms" className="mt-12">
                  <h2 id="matching-algorithms" className="mb-5 font-display text-xl font-semibold">
                    Algorithms
                    <span className="ml-2 text-sm font-normal text-muted">{results.algorithms.length}</span>
                  </h2>
                  <div className="grid gap-6 [grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]">
                    {results.algorithms.map((a) => (
                      <div key={`${a.experimentId}/${a.id}`} className="flex flex-col gap-1.5">
                        <span className="truncate text-xs text-muted">{titles.get(a.experimentId)}</span>
                        <AlgorithmCard
                          algorithm={a}
                          onOpen={() =>
                            nav.go({ screen: "algorithm", experimentId: a.experimentId, algorithmId: a.id })
                          }
                        />
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
