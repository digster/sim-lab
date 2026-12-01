// The code pane: one tab per source file, read-only CodeMirror, copy button.

import { EditorState } from "@codemirror/state";
import { EditorView, lineNumbers } from "@codemirror/view";
import { useEffect, useRef, useState } from "react";
import type { SourceFile } from "../core/bindings/SourceFile";
import { languageName } from "../lib/format";
import { labTheme, languageExtension } from "./codemirror";
import { CheckIcon, CopyIcon } from "./icons";

function Editor({ file }: { file: SourceFile }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!host.current) return;
    const view = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: file.content ?? "",
        extensions: [
          lineNumbers(),
          EditorState.readOnly.of(true),
          EditorView.editable.of(false),
          EditorView.contentAttributes.of({ "aria-label": `${file.name} source` }),
          languageExtension(file.language),
          labTheme,
        ],
      }),
    });
    return () => view.destroy();
  }, [file]);
  return <div ref={host} className="h-full min-h-0 overflow-hidden" data-testid="code-editor" />;
}

export function CodePane({ files }: { files: SourceFile[] }) {
  const [active, setActive] = useState(0);
  const [copied, setCopied] = useState(false);
  // A different algorithm resets the tab.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on identity change only.
  useEffect(() => {
    setActive(0);
  }, [files]);
  const file = files[active] ?? files[0];
  const lines = file?.content ? file.content.split("\n").length : 0;

  const copy = async () => {
    if (!file?.content) return;
    await navigator.clipboard.writeText(file.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };

  return (
    <section aria-label="Code" className="flex h-full min-h-0 min-w-0 flex-col bg-ground">
      <div className="flex shrink-0 items-center gap-1 border-b border-line bg-surface py-1.5 pr-2 pl-3">
        <div role="tablist" aria-label="Files" className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
          {files.map((f, i) => (
            <button
              key={f.name}
              type="button"
              role="tab"
              aria-selected={i === active}
              onClick={() => setActive(i)}
              className={`h-9 shrink-0 rounded-lg px-3.5 font-mono text-[13px] ${
                i === active ? "bg-selected text-ink" : "text-muted hover:text-ink"
              }`}
            >
              {f.name}
            </button>
          ))}
        </div>
        {file && (
          <span className="rounded-md border border-line px-2 py-0.5 font-mono text-xs text-ink">
            {languageName(file.language)}
          </span>
        )}
        <button
          type="button"
          aria-label={copied ? "Copied" : "Copy code"}
          onClick={copy}
          disabled={!file?.content}
          className="flex size-9 items-center justify-center rounded-lg text-muted hover:text-ink disabled:opacity-40"
        >
          {copied ? <CheckIcon /> : <CopyIcon />}
        </button>
      </div>
      <div role="tabpanel" className="min-h-0 flex-1">
        {!file ? (
          <p className="p-5 text-sm text-muted">No source files listed in the manifest.</p>
        ) : file.content !== undefined ? (
          <Editor file={file} />
        ) : (
          <p className="p-5 text-sm text-danger">
            {file.name}: {file.error ?? "not available"}
          </p>
        )}
      </div>
      <div className="flex shrink-0 justify-between border-t border-line bg-surface px-4 py-2 text-xs text-muted">
        <span>Read-only</span>
        <span>{lines ? `${lines} lines` : ""}</span>
      </div>
    </section>
  );
}
