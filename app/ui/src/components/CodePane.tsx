// The code pane: an About tab with the algorithm's README, then one tab per
// source file, an editable CodeMirror per file, save (⌘S) and copy.
//
// Saving writes the file through the core; the folder watcher then reports
// the change and the algorithm screen re-runs, exactly as for an edit made
// in another editor. Unsaved edits are drafts kept per algorithm for the
// session, so switching algorithms and back loses nothing. A file changed on
// disk replaces the editor's text unless it has unsaved edits.

import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { bracketMatching, indentOnInput } from "@codemirror/language";
import { EditorState, Transaction } from "@codemirror/state";
import { drawSelection, EditorView, keymap, lineNumbers } from "@codemirror/view";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SourceFile } from "../core/bindings/SourceFile";
import { languageName } from "../lib/format";
import type { ReadmeLink } from "../lib/readmeLinks";
import { labTheme, languageExtension } from "./codemirror";
import { CheckIcon, CopyIcon } from "./icons";
import { Readme } from "./Readme";

/** Unsaved edits by `draftKey` and file name, for the session. */
const drafts = new Map<string, string>();
const draftId = (key: string, name: string) => `${key}\u0000${name}`;

/**
 * Whether an algorithm opens on its About tab rather than its first file:
 * yes until a file tab is picked, then whichever kind of tab was picked
 * last, for the session (someone reading code keeps reading code as they
 * move between algorithms).
 */
let preferAbout = true;

/** Forgets every draft and the About preference (tests). */
export function clearDrafts(): void {
  drafts.clear();
  preferAbout = true;
}

/** A file's tab label: shared files (`../shared/grid.ts`) read as `shared/grid.ts`. */
export function tabLabel(name: string): string {
  return name.startsWith("../shared/") ? name.slice(3) : name;
}

/** A tab in the pane: the README, or a source file by name. */
type Tab = { kind: "about" } | { kind: "file"; name: string };

/**
 * The smallest single change turning `from` into `to` (common prefix and
 * suffix kept), so an outside edit does not move the cursor or scroll.
 */
export function minimalChange(from: string, to: string): { from: number; to: number; insert: string } | null {
  if (from === to) return null;
  let start = 0;
  const max = Math.min(from.length, to.length);
  while (start < max && from[start] === to[start]) start++;
  let end = 0;
  while (end < max - start && from[from.length - 1 - end] === to[to.length - 1 - end]) end++;
  return { from: start, to: from.length - end, insert: to.slice(start, to.length - end) };
}

function Editor({
  name,
  language,
  text,
  editable,
  onChange,
}: {
  name: string;
  language: string;
  text: string;
  editable: boolean;
  onChange: (text: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  // The newest text, for a view created after it arrived.
  const latest = useRef(text);
  latest.current = text;

  // One view per file (and language): typing never recreates it.
  useEffect(() => {
    if (!host.current) return;
    const v = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: latest.current,
        extensions: [
          lineNumbers(),
          EditorState.tabSize.of(4),
          EditorView.contentAttributes.of({ "aria-label": `${name} source` }),
          languageExtension(language),
          labTheme,
          ...(editable
            ? [
                history(),
                drawSelection(),
                indentOnInput(),
                bracketMatching(),
                keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
                EditorView.updateListener.of((update) => {
                  // Only typing counts as an edit, not text set from outside.
                  const outside = update.transactions.some((tr) => tr.annotation(Transaction.remote));
                  if (update.docChanged && !outside) onChangeRef.current(update.state.doc.toString());
                }),
              ]
            : [EditorState.readOnly.of(true), EditorView.editable.of(false)]),
        ],
      }),
    });
    view.current = v;
    return () => {
      v.destroy();
      view.current = null;
    };
  }, [name, language, editable]);

  // Text from outside (a reload from disk, a revert): apply the difference.
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const change = minimalChange(v.state.doc.toString(), text);
    if (change) v.dispatch({ changes: change, annotations: Transaction.remote.of(true) });
  }, [text]);

  return <div ref={host} className="h-full min-h-0 overflow-hidden" data-testid="code-editor" />;
}

export function CodePane({
  files,
  draftKey,
  onSave,
  readme,
  readmeBase = [],
  initialFile,
  onReadmeLink,
}: {
  files: SourceFile[];
  /** Identifies the algorithm, for keeping drafts. */
  draftKey: string;
  /** Saves a file. Without it the pane is read-only. */
  onSave?: (name: string, content: string) => Promise<void>;
  /** The algorithm's README as HTML; without it there is no About tab. */
  readme?: string;
  /** The algorithm's folder from the library root: [experiment, algorithm]. */
  readmeBase?: string[];
  /** A file to show first instead of the usual tab (a README link to it). */
  initialFile?: string;
  /** Links in the README that lead elsewhere (another algorithm, the experiment). */
  onReadmeLink?: (link: ReadmeLink) => void;
}) {
  // The tab picked here; until then, `initialFile` or the session preference.
  const [picked, setPicked] = useState<Tab | null>(initialFile ? { kind: "file", name: initialFile } : null);
  const [copied, setCopied] = useState(false);
  // What is on disk, as far as we know: loaded content, or what we saved.
  const [disk, setDisk] = useState<Record<string, string>>({});
  // Editor text for files with unsaved edits (mirrors the draft store).
  const [edits, setEdits] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      files.flatMap((f) => {
        const d = drafts.get(draftId(draftKey, f.name));
        return d === undefined ? [] : [[f.name, d]];
      }),
    ),
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  // Contents from the core (first load, and reloads after changes on disk).
  useEffect(() => {
    setDisk(Object.fromEntries(files.flatMap((f) => (f.content === undefined ? [] : [[f.name, f.content]]))));
    // Drafts restored before the files arrived.
    setEdits((prev) => {
      const next = { ...prev };
      for (const f of files) {
        const d = drafts.get(draftId(draftKey, f.name));
        if (d !== undefined) next[f.name] = d;
      }
      return next;
    });
  }, [files, draftKey]);

  // What is in front: About when picked (or preferred, before any pick) and
  // there is a README; otherwise the picked file, or the first one.
  const aboutHtml =
    readme !== undefined && (picked ? picked.kind === "about" : preferAbout) ? readme : undefined;
  const showingAbout = aboutHtml !== undefined;
  const file = showingAbout
    ? undefined
    : (files.find((f) => picked?.kind === "file" && f.name === picked.name) ?? files[0]);
  const editable = Boolean(onSave);

  // A tab picked by hand. With a README to choose, it also sets what the
  // next algorithm opens on.
  const pick = (tab: Tab) => {
    setPicked(tab);
    if (readme !== undefined) preferAbout = tab.kind === "about";
  };

  // README links to this algorithm's own files switch tabs here; the rest
  // (other algorithms, the experiment) are the screen's to follow.
  const followReadme = (link: ReadmeLink) => {
    const [experimentId, algorithmId] = readmeBase;
    if (link.kind === "algorithm" && link.experimentId === experimentId && link.algorithmId === algorithmId) {
      const target = link.file;
      // Following a link is not a preference, so this skips `pick`.
      if (target && files.some((f) => f.name === target)) setPicked({ kind: "file", name: target });
      return;
    }
    onReadmeLink?.(link);
  };
  const text = file ? (edits[file.name] ?? disk[file.name] ?? file.content ?? "") : "";
  const dirty = (name: string) => edits[name] !== undefined && edits[name] !== disk[name];
  const fileDirty = file ? dirty(file.name) : false;
  const lines = file?.content !== undefined ? text.split("\n").length : 0;

  const forget = useCallback(
    (name: string) => {
      setEdits(({ [name]: _, ...rest }) => rest);
      drafts.delete(draftId(draftKey, name));
    },
    [draftKey],
  );

  const change = useCallback(
    (name: string, value: string) => {
      setSaveError(null);
      // Typing back to what is on disk is not an edit.
      if (value === disk[name]) {
        forget(name);
        return;
      }
      setEdits((prev) => ({ ...prev, [name]: value }));
      drafts.set(draftId(draftKey, name), value);
    },
    [draftKey, disk, forget],
  );

  const save = useCallback(async () => {
    if (!file || !onSave || saving) return;
    const content = edits[file.name];
    if (content === undefined || content === disk[file.name]) return;
    setSaving(true);
    setSaveError(null);
    try {
      await onSave(file.name, content);
      setDisk((prev) => ({ ...prev, [file.name]: content }));
      forget(file.name);
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 1500);
    } catch (error) {
      setSaveError(String(error));
    } finally {
      setSaving(false);
    }
  }, [file, onSave, edits, disk, saving, forget]);

  // ⌘S anywhere on the screen saves the file in front.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save]);

  const copy = async () => {
    if (!file || file.content === undefined) return;
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };

  const footer = showingAbout
    ? "README.md"
    : !editable
      ? "Read-only"
      : saveError
        ? `Not saved: ${saveError}`
        : saving
          ? "Saving…"
          : fileDirty
            ? "Edited · ⌘S saves and runs"
            : justSaved
              ? "Saved"
              : "";

  return (
    <section aria-label="Code" className="flex h-full min-h-0 min-w-0 flex-col bg-ground">
      <div className="flex shrink-0 items-center gap-1 border-b border-line bg-surface py-1.5 pr-2 pl-3">
        <div role="tablist" aria-label="Files" className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
          {readme !== undefined && (
            <button
              type="button"
              role="tab"
              aria-selected={showingAbout}
              onClick={() => pick({ kind: "about" })}
              className={`flex h-9 shrink-0 items-center rounded-lg px-3.5 text-[13px] font-semibold ${
                showingAbout ? "bg-selected text-ink" : "text-muted hover:text-ink"
              }`}
            >
              About
            </button>
          )}
          {files.map((f) => (
            <button
              key={f.name}
              type="button"
              role="tab"
              aria-selected={f === file}
              onClick={() => pick({ kind: "file", name: f.name })}
              className={`flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3.5 font-mono text-[13px] ${
                f === file ? "bg-selected text-ink" : "text-muted hover:text-ink"
              }`}
            >
              {tabLabel(f.name)}
              {dirty(f.name) && (
                <span role="img" aria-label="unsaved" className="size-1.5 rounded-full bg-warm" />
              )}
            </button>
          ))}
        </div>
        {file && (
          <span className="rounded-md border border-line px-2 py-0.5 font-mono text-xs text-ink">
            {languageName(file.language)}
          </span>
        )}
        {editable && !showingAbout && (
          <button
            type="button"
            onClick={() => void save()}
            disabled={!fileDirty || saving}
            title="Save and run (⌘S)"
            className="h-8 rounded-lg px-3 text-[13px] font-semibold text-accent hover:bg-card disabled:text-muted disabled:opacity-50"
          >
            Save
          </button>
        )}
        {!showingAbout && (
          <button
            type="button"
            aria-label={copied ? "Copied" : "Copy code"}
            onClick={copy}
            disabled={file?.content === undefined}
            className="flex size-9 items-center justify-center rounded-lg text-muted hover:text-ink disabled:opacity-40"
          >
            {copied ? <CheckIcon /> : <CopyIcon />}
          </button>
        )}
      </div>
      <div role="tabpanel" aria-label={showingAbout ? "About" : file?.name} className="min-h-0 flex-1">
        {aboutHtml !== undefined ? (
          <div className="h-full overflow-auto">
            <Readme
              html={aboutHtml}
              base={readmeBase}
              onLink={followReadme}
              className="mx-auto max-w-[76ch] px-7 pt-6 pb-10"
            />
          </div>
        ) : !file ? (
          <p className="p-5 text-sm text-muted">No source files listed in the manifest.</p>
        ) : file.content !== undefined ? (
          <Editor
            key={file.name}
            name={file.name}
            language={file.language}
            text={text}
            editable={editable}
            onChange={(value) => change(file.name, value)}
          />
        ) : (
          <p className="p-5 text-sm text-danger">
            {file.name}: {file.error ?? "not available"}
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-line bg-surface px-4 py-2 text-xs text-muted">
        <span role="status" className={saveError ? "truncate text-danger" : "truncate"}>
          {footer}
        </span>
        <span className="flex shrink-0 items-center gap-3">
          {fileDirty && file && (
            <button
              type="button"
              onClick={() => forget(file.name)}
              className="font-semibold text-ink hover:text-accent"
            >
              Revert
            </button>
          )}
          {lines ? `${lines} lines` : ""}
        </span>
      </div>
    </section>
  );
}
