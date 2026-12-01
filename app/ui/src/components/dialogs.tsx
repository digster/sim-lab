// "New experiment" and "New algorithm": the scaffold, from the interface.
//
// Both are native <dialog>s opened as modals (focus is trapped, Escape
// closes, the page behind is inert). The core creates the folders and
// files; the dialogs only collect a title and, for algorithms, a template.

import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useCore } from "../core";
import type { Template, TemplateInfo } from "../core/api";
import { languageName, slugify } from "../lib/format";
import { useAsync } from "../lib/useAsync";

function Modal({
  title,
  description,
  onClose,
  onSubmit,
  submitLabel,
  busy,
  error,
  children,
}: {
  title: string;
  description: string;
  onClose: () => void;
  onSubmit: () => void;
  submitLabel: string;
  busy: boolean;
  error: string | null;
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
        <div className="flex justify-end gap-2">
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
            {busy ? "Creating…" : submitLabel}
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

/** The folder a title becomes, shown while typing. */
function FolderHint({ parent, title }: { parent: string; title: string }) {
  const slug = slugify(title);
  return slug ? (
    <>
      Folder: <code className="font-mono text-ink">{`${parent}/${slug}`}</code>
    </>
  ) : (
    "Letters or digits become the folder name."
  );
}

export function NewExperimentDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const core = useCore();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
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
      onCreated(await core.createExperiment(title.trim(), description.trim(), list));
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
        hint={<FolderHint parent="experiments" title={title} />}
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
    </Modal>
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
        hint={<FolderHint parent={experimentId} title={title} />}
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
