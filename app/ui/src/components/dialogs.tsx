// "New experiment" and "New algorithm": the scaffold, from the interface;
// "New folder" and "Edit folder": the gallery's folders (folders.toml).
//
// All are native <dialog>s opened as modals (focus is trapped, Escape
// closes, the page behind is inert). The core creates the folders and
// files; the dialogs only collect a title and, for algorithms, a template,
// or for gallery folders the experiments they hold.

import { type FormEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { useCore } from "../core";
import type { FolderSummary, Template, TemplateInfo } from "../core/api";
import type { ExperimentSummary } from "../core/bindings/ExperimentSummary";
import { languageName, slugify } from "../lib/format";
import { useAsync } from "../lib/useAsync";
import { FlaskIcon, TrashIcon } from "./icons";

function Modal({
  title,
  description,
  onClose,
  onSubmit,
  submitLabel,
  busyLabel = "Creating…",
  busy,
  error,
  footerStart,
  children,
}: {
  title: string;
  description: string;
  onClose: () => void;
  onSubmit: () => void;
  submitLabel: string;
  /** Shown on the submit button while the core works. */
  busyLabel?: string;
  busy: boolean;
  error: string | null;
  /** Shown at the start of the button row (a destructive action, say). */
  footerStart?: ReactNode;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    // jsdom has no showModal; tests still see an open dialog.
    if (typeof el.showModal === "function") el.showModal();
    else el.setAttribute("open", "");
    return () => {
      if (typeof el.close === "function") el.close();
    };
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!busy) onSubmit();
  };

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the backdrop click's keyboard twin is Escape (onCancel).
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      // Escape: the browser's cancel; ours closes through React state.
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // A click on the backdrop lands on the dialog element itself.
      onClick={(e) => e.target === dialog.current && onClose()}
      className="m-auto w-[min(560px,calc(100vw-48px))] rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-black/60"
    >
      <form onSubmit={submit} className="flex flex-col gap-5 p-6">
        <div className="flex flex-col gap-1.5">
          <h2 id={titleId} className="font-display text-xl font-semibold">
            {title}
          </h2>
          <p className="text-sm text-muted">{description}</p>
        </div>
        {children}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex items-center justify-end gap-2">
          {footerStart && <div className="mr-auto flex items-center gap-2">{footerStart}</div>}
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-lg border border-line px-4 text-sm font-semibold text-ink hover:border-accent/60"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="h-10 rounded-lg bg-accent px-4 text-sm font-semibold text-ground hover:bg-accent-strong disabled:opacity-50"
          >
            {busy ? busyLabel : submitLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}

/** A labelled control; `control` receives the ids that tie it to them. */
function Field({
  label,
  hint,
  control,
}: {
  label: string;
  hint?: ReactNode;
  control: (ids: { id: string; "aria-describedby"?: string }) => ReactNode;
}) {
  const id = useId();
  const hintId = useId();
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      {control({ id, "aria-describedby": hint ? hintId : undefined })}
      {hint && (
        <span id={hintId} className="text-xs text-muted">
          {hint}
        </span>
      )}
    </div>
  );
}

const inputClass =
  "h-10 rounded-lg border border-line bg-ground px-3 text-sm text-ink outline-none placeholder:text-faint focus:border-accent";

/**
 * Where on disk a title puts the new folder, shown while typing. ("Path",
 * not "Folder": folders in the gallery are something else.)
 */
function PathHint({ parent, title }: { parent: string; title: string }) {
  const slug = slugify(title);
  return slug ? (
    <>
      Path: <code className="font-mono text-ink">{`${parent}/${slug}`}</code>
    </>
  ) : (
    "Letters or digits become the folder name on disk."
  );
}

export function NewExperimentDialog({
  folders = [],
  folder: initialFolder,
  onClose,
  onCreated,
}: {
  /** The gallery's folders, to file the new experiment in one. */
  folders?: FolderSummary[];
  /** The folder chosen to start with (the one whose screen it opened from). */
  folder?: string;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const core = useCore();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [folder, setFolder] = useState(initialFolder ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    if (!slugify(title)) {
      setError("Give the experiment a title.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const list = tags
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
      onCreated(await core.createExperiment(title.trim(), description.trim(), list, folder || undefined));
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };

  return (
    <Modal
      title="New experiment"
      description="An experiment groups algorithms that tackle the same problem."
      onClose={onClose}
      onSubmit={create}
      submitLabel="Create experiment"
      busy={busy}
      error={error}
    >
      {/* The modal focuses its first control, the title, when it opens. */}
      <Field
        label="Title"
        hint={<PathHint parent="experiments" title={title} />}
        control={(ids) => (
          <input {...ids} value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
        )}
      />
      <Field
        label="Description"
        control={(ids) => (
          <textarea
            {...ids}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            className={`${inputClass} h-auto py-2`}
          />
        )}
      />
      <Field
        label="Tags"
        hint="Comma-separated, for the gallery's filter."
        control={(ids) => (
          <input
            {...ids}
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="graphics, simulation"
            className={inputClass}
          />
        )}
      />
      {folders.length > 0 && (
        <Field
          label="Folder"
          hint="Which gallery folder shows it. Nothing moves on disk."
          control={(ids) => (
            <select
              {...ids}
              value={folder}
              onChange={(e) => setFolder(e.target.value)}
              className={inputClass}
            >
              <option value="">None (on the first page)</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.title}
                </option>
              ))}
            </select>
          )}
        />
      )}
    </Modal>
  );
}

/**
 * "New folder" (no `folder`) and "Edit folder": a title, a description and
 * the experiments it holds. Ticking an experiment appends it, so the order
 * ticked is the order shown; one already in another folder moves here (an
 * experiment is in at most one). The list keeps its order while the dialog
 * is open (this folder's experiments first, then the rest by title), so rows
 * never jump under the pointer.
 */
export function FolderDialog({
  folder,
  experiments,
  onClose,
  onSaved,
  onDeleted,
}: {
  /** The folder to edit; none for a new one. */
  folder?: FolderSummary;
  /** Every experiment in the library. */
  experiments: ExperimentSummary[];
  onClose: () => void;
  /** With the folder's id once the core has written it. */
  onSaved: (id: string) => void;
  onDeleted?: () => void;
}) {
  const core = useCore();
  const [title, setTitle] = useState(folder?.title ?? "");
  const [description, setDescription] = useState(folder?.description ?? "");
  const [chosen, setChosen] = useState<string[]>(folder?.experiments ?? []);
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const filterId = useId();

  // This folder's experiments in their order, then the rest by title. Fixed
  // when the dialog opens: ticking must not reorder the rows.
  const [members] = useState(() => folder?.experiments ?? []);
  const rows = useMemo(() => {
    const byId = new Map(experiments.map((e) => [e.id, e]));
    const own = members.flatMap((id) => byId.get(id) ?? []);
    const rest = experiments
      .filter((e) => !members.includes(e.id))
      .sort((a, b) => a.title.localeCompare(b.title, "en", { sensitivity: "base", numeric: true }));
    return [...own, ...rest];
  }, [experiments, members]);
  const q = filter.trim().toLowerCase();
  const visible = q ? rows.filter((e) => e.title.toLowerCase().includes(q)) : rows;

  const toggle = (id: string) =>
    setChosen((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  const save = async () => {
    if (!slugify(title)) {
      setError("Give the folder a title.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (folder) {
        await core.updateFolder(folder.id, title.trim(), description.trim(), chosen);
        onSaved(folder.id);
      } else {
        onSaved(await core.createFolder(title.trim(), description.trim(), chosen));
      }
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!folder) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await core.deleteFolder(folder.id);
      onDeleted?.();
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };

  return (
    <Modal
      title={folder ? "Edit folder" : "New folder"}
      description="A folder gathers related experiments under one card on the first page. Nothing moves on disk."
      onClose={onClose}
      onSubmit={save}
      submitLabel={folder ? "Save folder" : "Create folder"}
      busyLabel={folder ? "Saving…" : "Creating…"}
      busy={busy}
      error={error}
      footerStart={
        folder && (
          <button
            type="button"
            onClick={remove}
            disabled={busy}
            className={`flex h-10 items-center gap-2 rounded-lg px-3 text-sm font-semibold disabled:opacity-50 ${
              confirmDelete
                ? "bg-danger text-ground hover:bg-danger/90"
                : "border border-line text-danger hover:border-danger/60"
            }`}
          >
            <TrashIcon size={16} />
            {confirmDelete ? "Delete, keep experiments" : "Delete folder"}
          </button>
        )
      }
    >
      <Field
        label="Title"
        control={(ids) => (
          <input {...ids} value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
        )}
      />
      <Field
        label="Description"
        control={(ids) => (
          <textarea
            {...ids}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            className={`${inputClass} h-auto py-2`}
          />
        )}
      />
      <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
        <legend className="mb-1.5 flex w-full items-baseline justify-between text-sm font-semibold">
          Experiments
          <span className="text-xs font-normal text-muted" aria-live="polite">
            {chosen.length} chosen
          </span>
        </legend>
        <label htmlFor={filterId} className="sr-only">
          Filter experiments
        </label>
        <input
          id={filterId}
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          // Enter filters; it must not submit the dialog.
          onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
          placeholder="Filter experiments"
          className={inputClass}
        />
        <ul className="m-0 flex max-h-64 list-none flex-col overflow-y-auto rounded-xl border border-line p-1">
          {visible.length === 0 && <li className="px-3 py-2 text-sm text-muted">No experiment matches.</li>}
          {visible.map((e) => {
            const ticked = chosen.includes(e.id);
            const elsewhere = e.folder && e.folder.id !== folder?.id ? e.folder.title : undefined;
            return (
              <li key={e.id}>
                <label
                  className={`flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-1.5 ${
                    ticked ? "bg-chip-on" : "hover:bg-selected"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={ticked}
                    onChange={() => toggle(e.id)}
                    className="accent-[var(--color-accent)]"
                  />
                  <PickerThumb experiment={e} />
                  <span className="min-w-0 flex-1 truncate text-sm">{e.title}</span>
                  {elsewhere && (
                    <span className={`shrink-0 text-xs ${ticked ? "text-warm" : "text-muted"}`}>
                      {ticked ? `Moves from ${elsewhere}` : `In ${elsewhere}`}
                    </span>
                  )}
                </label>
              </li>
            );
          })}
        </ul>
        <span className="text-xs text-muted">Shown in the order ticked.</span>
      </fieldset>
    </Modal>
  );
}

/** A small cover beside an experiment in the folder dialog's list. */
function PickerThumb({ experiment }: { experiment: ExperimentSummary }) {
  const core = useCore();
  return experiment.cover ? (
    <img
      src={core.thumbnailUrl(experiment.id, experiment.cover)}
      alt=""
      draggable={false}
      className="h-7 w-11 shrink-0 rounded object-cover"
    />
  ) : (
    <span className="flex h-7 w-11 shrink-0 items-center justify-center rounded bg-ground text-line">
      <FlaskIcon size={14} />
    </span>
  );
}

export function NewAlgorithmDialog({
  experimentId,
  onClose,
  onCreated,
}: {
  experimentId: string;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const core = useCore();
  const templates = useAsync(() => core.listTemplates(), [core]);
  const [title, setTitle] = useState("");
  const [template, setTemplate] = useState<Template>("glsl-fullscreen");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    if (!slugify(title)) {
      setError("Give the algorithm a title.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onCreated(await core.createAlgorithm(experimentId, title.trim(), template));
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };

  return (
    <Modal
      title="New algorithm"
      description="Starts from a small template that runs as soon as it is created."
      onClose={onClose}
      onSubmit={create}
      submitLabel="Create algorithm"
      busy={busy}
      error={error}
    >
      <Field
        label="Title"
        hint={<PathHint parent={experimentId} title={title} />}
        control={(ids) => (
          <input {...ids} value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
        )}
      />
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-1.5 text-sm font-semibold">Template</legend>
        {(templates.data ?? []).map((t: TemplateInfo) => (
          <label
            key={t.id}
            className={`flex cursor-pointer gap-3 rounded-xl border px-3.5 py-3 ${
              template === t.id ? "border-accent bg-chip-on" : "border-line hover:border-accent/50"
            }`}
          >
            <input
              type="radio"
              name="template"
              value={t.id}
              checked={template === t.id}
              onChange={() => setTemplate(t.id)}
              className="mt-1 accent-[var(--color-accent)]"
            />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="flex items-center gap-2 text-sm font-semibold">
                {t.label}
                <span className="rounded-md border border-line px-1.5 font-mono text-[11px] font-normal text-muted">
                  {languageName(t.language)}
                </span>
              </span>
              <span className="text-xs text-muted">{t.description}</span>
            </span>
          </label>
        ))}
      </fieldset>
    </Modal>
  );
}
