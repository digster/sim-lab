// Screen 1: the library's first page. Folders (folders.toml) come first,
// each a mosaic of its first experiments' covers, then the experiments in no
// folder. Search and tags look through every experiment wherever it is filed
// and list results flat (see lib/search.ts). "New folder" and "New
// experiment" add to it. It follows the experiments folder live (the core's
// watcher reports changes).

import { type ReactNode, useEffect, useMemo, useState } from "react";
import { AlgorithmCard, EmptyState, ExperimentCard, FolderCard, IssueList } from "../components/cards";
import { AppHeader, SearchBox } from "../components/chrome";
import { FolderDialog, NewExperimentDialog } from "../components/dialogs";
import { FolderIcon, PlusIcon, RefreshIcon } from "../components/icons";
import { TagFilter } from "../components/TagFilter";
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
  const [creatingFolder, setCreatingFolder] = useState(false);
  const library = useAsync(() => core.listExperiments(), [core]);
  const reload = library.reload;
  useEffect(() => core.onLibraryChanged(() => reload()), [core, reload]);

  const experiments = library.data?.experiments ?? [];
  const algorithms = library.data?.algorithms ?? [];
  const folders = library.data?.folders ?? [];
  const tags = useMemo(() => allTags(experiments, algorithms), [experiments, algorithms]);
  const results = search(experiments, algorithms, query, tag, folders);
  const shown = results.experiments;
  const titles = new Map(experiments.map((e) => [e.id, e.title]));
  const algorithmCounts = new Map(experiments.map((e) => [e.id, e.algorithmCount]));
  const folderAlgorithms = (ids: string[]) => ids.reduce((n, id) => n + (algorithmCounts.get(id) ?? 0), 0);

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
              onClick={() => setCreatingFolder(true)}
              className="flex h-10 items-center gap-2 rounded-lg border border-line px-3.5 text-sm font-semibold text-ink hover:border-accent/60"
            >
              <FolderIcon size={16} />
              New folder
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
      {creatingFolder && (
        <FolderDialog
          experiments={experiments}
          onClose={() => setCreatingFolder(false)}
          onSaved={(id) => {
            setCreatingFolder(false);
            nav.go({ screen: "folder", folderId: id });
          }}
        />
      )}
      {creating && (
        <NewExperimentDialog
          folders={folders}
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
                Folders gather related experiments; each experiment groups the algorithms that tackle the same
                problem.
              </p>
              {/* folders.toml as a whole (it does not parse): every experiment shows on its own. */}
              {library.data?.folderIssues.length ? (
                <div className="mt-2">
                  <IssueList issues={library.data.folderIssues} />
                </div>
              ) : null}
            </div>
            {/* A few tags sit beside the heading; many take their own line
                and fold to two rows (see TagFilter). */}
            {tags.length > 0 && <TagFilter tags={tags} selected={tag} onSelect={setTag} />}
          </div>

          {library.error || library.data?.error ? (
            <EmptyState title="The library could not be read">
              <p>{library.data?.error ?? library.error}</p>
            </EmptyState>
          ) : library.loading && !library.data ? null : experiments.length === 0 && folders.length === 0 ? (
            <EmptyState title="No experiments yet">
              <p>
                Add a folder with an <code className="font-mono text-ink">experiment.toml</code> to{" "}
                <code className="font-mono text-ink">{library.data?.root}</code>.
              </p>
            </EmptyState>
          ) : shown.length === 0 && results.folders.length === 0 ? (
            <EmptyState title="Nothing matches">
              <p>Try another search or tag.</p>
            </EmptyState>
          ) : (
            <>
              <div className="grid gap-6 [grid-template-columns:repeat(auto-fill,minmax(260px,1fr))]">
                {/* While searching, results are flat and every card says where it is
                    filed (a label above each, so rows line up). */}
                {results.folders.map((f) => (
                  <Labelled key={`folder:${f.id}`} label={results.active ? "Folder" : undefined}>
                    <FolderCard
                      folder={f}
                      algorithmCount={folderAlgorithms(f.experiments)}
                      onOpen={() => nav.go({ screen: "folder", folderId: f.id })}
                    />
                  </Labelled>
                ))}
                {shown.map((e) => (
                  <Labelled key={e.id} label={results.active ? (e.folder?.title ?? "First page") : undefined}>
                    <ExperimentCard
                      experiment={e}
                      onOpen={() => nav.go({ screen: "experiment", experimentId: e.id })}
                    />
                  </Labelled>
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

/** A card with a small label above it, or the card alone. */
function Labelled({ label, children }: { label?: string; children: ReactNode }) {
  return label === undefined ? (
    children
  ) : (
    <div className="flex flex-col gap-1.5">
      <span className="truncate text-xs text-muted">{label}</span>
      {children}
    </div>
  );
}
