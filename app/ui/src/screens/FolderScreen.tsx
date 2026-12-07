// A gallery folder: the experiments it groups, in its order, with "Edit
// folder" (title, description, which experiments; delete) and "New
// experiment" (filed here). Folders live in folders.toml, so this screen
// reads the library overview and follows it live like the gallery.

import { useEffect, useState } from "react";
import { EmptyState, ExperimentCard, FolderMosaic, folderCount, IssueList } from "../components/cards";
import { AppHeader } from "../components/chrome";
import { FolderDialog, NewExperimentDialog } from "../components/dialogs";
import { PencilIcon, PlusIcon } from "../components/icons";
import { useCore } from "../core";
import type { ExperimentSummary } from "../core/bindings/ExperimentSummary";
import { useAsync } from "../lib/useAsync";
import { useNavigation } from "../state/navigation";

export function FolderScreen({ folderId }: { folderId: string }) {
  const core = useCore();
  const nav = useNavigation();
  const library = useAsync(() => core.listExperiments(), [core]);
  const reload = library.reload;
  useEffect(() => core.onLibraryChanged(() => reload()), [core, reload]);
  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState(false);

  const experiments = library.data?.experiments ?? [];
  const folders = library.data?.folders ?? [];
  const folder = folders.find((f) => f.id === folderId);
  const byId = new Map(experiments.map((e) => [e.id, e]));
  const members: ExperimentSummary[] = (folder?.experiments ?? []).flatMap((id) => byId.get(id) ?? []);
  const algorithmCount = members.reduce((n, e) => n + e.algorithmCount, 0);

  return (
    <div className="flex h-full flex-col bg-ground">
      <AppHeader
        crumbs={[
          { label: "Experiments", onClick: () => nav.go({ screen: "gallery" }) },
          { label: folder?.title ?? folderId },
        ]}
        end={
          folder && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="flex h-10 items-center gap-2 rounded-lg border border-line px-3.5 text-sm font-semibold text-ink hover:border-accent/60"
              >
                <PencilIcon size={16} />
                Edit folder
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
          )
        }
      />
      {editing && folder && (
        <FolderDialog
          folder={folder}
          experiments={experiments}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            library.reload();
          }}
          // The folder is gone; its experiments are back on the first page.
          onDeleted={() => nav.replace({ screen: "gallery" })}
        />
      )}
      {creating && folder && (
        <NewExperimentDialog
          folders={folders}
          folder={folder.id}
          onClose={() => setCreating(false)}
          onCreated={(id) => {
            setCreating(false);
            nav.go({ screen: "experiment", experimentId: id });
          }}
        />
      )}
      <main className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto w-full max-w-[1248px] px-6 pt-8 pb-14">
          {library.error || library.data?.error ? (
            <EmptyState title="The library could not be read">
              <p>{library.data?.error ?? library.error}</p>
            </EmptyState>
          ) : library.loading && !library.data ? null : !folder ? (
            <EmptyState title="This folder is gone">
              <p>
                It may have been renamed or deleted in{" "}
                <code className="font-mono text-ink">folders.toml</code>. Its experiments are still in the
                library.
              </p>
            </EmptyState>
          ) : (
            <>
              <div className="mb-7 flex items-center gap-5">
                <FolderMosaic
                  covers={folder.covers}
                  className="w-40 shrink-0 rounded-lg border border-line"
                />
                <div className="flex min-w-0 flex-col gap-2">
                  <h1 className="font-display text-3xl font-semibold">{folder.title}</h1>
                  {folder.description && <p className="max-w-2xl text-sm text-muted">{folder.description}</p>}
                  <p className="text-xs text-faint">{folderCount(members.length, algorithmCount)}</p>
                  <IssueList issues={folder.issues} />
                </div>
              </div>
              {members.length ? (
                <div className="grid gap-6 [grid-template-columns:repeat(auto-fill,minmax(260px,1fr))]">
                  {members.map((e) => (
                    <ExperimentCard
                      key={e.id}
                      experiment={e}
                      onOpen={() => nav.go({ screen: "experiment", experimentId: e.id })}
                    />
                  ))}
                </div>
              ) : (
                <EmptyState title="This folder is empty">
                  <p>
                    Use <span className="font-semibold text-ink">Edit folder</span> to choose its experiments,
                    or <span className="font-semibold text-ink">New experiment</span> to start one here.
                  </p>
                </EmptyState>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
