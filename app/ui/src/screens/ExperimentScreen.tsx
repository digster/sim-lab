// Screen 2: one experiment's algorithms, each a thumbnail and a title, and
// "New algorithm", then the experiment's README. Follows the experiments
// folder live.

import { useEffect, useState } from "react";
import { AlgorithmCard, EmptyState, IssueList } from "../components/cards";
import { AppHeader, folderCrumb } from "../components/chrome";
import { NewAlgorithmDialog } from "../components/dialogs";
import { PlusIcon } from "../components/icons";
import { Readme } from "../components/Readme";
import { useCore } from "../core";
import type { ReadmeLink } from "../lib/readmeLinks";
import { useAsync } from "../lib/useAsync";
import { useNavigation } from "../state/navigation";

export function ExperimentScreen({ experimentId }: { experimentId: string }) {
  const core = useCore();
  const nav = useNavigation();
  const experiment = useAsync(() => core.getExperiment(experimentId), [core, experimentId]);
  const reload = experiment.reload;
  useEffect(() => core.onLibraryChanged(() => reload()), [core, reload]);
  const [creating, setCreating] = useState(false);
  const summary = experiment.data?.summary;
  const readme = experiment.data?.readme;

  // README links: an algorithm opens (at a file, for a link to one), another
  // experiment opens its page. A folder that is not one of this
  // experiment's algorithms is not a link.
  const follow = (link: ReadmeLink) => {
    if (link.kind === "experiment") {
      if (link.experimentId !== experimentId)
        nav.go({ screen: "experiment", experimentId: link.experimentId });
      return;
    }
    if (link.kind !== "algorithm") return;
    const known =
      link.experimentId !== experimentId ||
      experiment.data?.algorithms.some((a) => a.id === link.algorithmId);
    if (known)
      nav.go({
        screen: "algorithm",
        experimentId: link.experimentId,
        algorithmId: link.algorithmId,
        file: link.file,
      });
  };

  return (
    <div className="flex h-full flex-col bg-ground">
      <AppHeader
        crumbs={[
          { label: "Experiments", onClick: () => nav.go({ screen: "gallery" }) },
          ...folderCrumb(summary?.folder, nav),
          { label: summary?.title ?? experimentId },
        ]}
        end={
          summary && (
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="flex h-10 items-center gap-2 rounded-lg bg-accent px-3.5 text-sm font-semibold text-ground hover:bg-accent-strong"
            >
              <PlusIcon size={16} />
              New algorithm
            </button>
          )
        }
      />
      {creating && (
        <NewAlgorithmDialog
          experimentId={experimentId}
          onClose={() => setCreating(false)}
          onCreated={(id) => {
            setCreating(false);
            nav.go({ screen: "algorithm", experimentId, algorithmId: id });
          }}
        />
      )}
      <main className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto w-full max-w-[1248px] px-6 pt-8 pb-14">
          {experiment.error ? (
            <EmptyState title="This experiment could not be opened">
              <p>{experiment.error}</p>
            </EmptyState>
          ) : (
            summary && (
              <>
                <div className="mb-7 flex flex-col gap-2">
                  <h1 className="font-display text-3xl font-semibold">{summary.title}</h1>
                  {summary.description && (
                    <p className="max-w-2xl text-sm text-muted">{summary.description}</p>
                  )}
                  <IssueList issues={summary.issues} />
                </div>
                {experiment.data?.algorithms.length ? (
                  <div className="grid gap-6 [grid-template-columns:repeat(auto-fill,minmax(260px,1fr))]">
                    {experiment.data.algorithms.map((a) => (
                      <AlgorithmCard
                        key={a.id}
                        algorithm={a}
                        onOpen={() => nav.go({ screen: "algorithm", experimentId, algorithmId: a.id })}
                      />
                    ))}
                  </div>
                ) : (
                  <EmptyState title="No algorithms yet">
                    <p>
                      Use <span className="font-semibold text-ink">New algorithm</span> to start from a
                      template, or add a subfolder with an{" "}
                      <code className="font-mono text-ink">algorithm.toml</code>.
                    </p>
                  </EmptyState>
                )}
                {readme && (
                  <section aria-label="About this experiment" className="mt-12 border-t border-line pt-8">
                    <h2 className="mb-4 text-xs font-semibold tracking-wider text-muted uppercase">
                      About this experiment
                    </h2>
                    <Readme
                      html={readme}
                      base={[experimentId]}
                      onLink={follow}
                      className="readme-untitled max-w-[88ch]"
                    />
                  </section>
                )}
              </>
            )
          )}
        </div>
      </main>
    </div>
  );
}
