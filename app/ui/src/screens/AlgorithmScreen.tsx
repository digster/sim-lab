// Screen 3: the algorithm rail, the code pane and the output pane, with
// parameters and the console under the output; or two algorithms' outputs
// side by side (comparison), each with its own parameters.
//
// Each output is a `useOutput` (screens/useOutput.tsx): it opens its
// algorithm in its slot (0, or 1 for the second of a comparison), follows
// its status, re-runs it when its code changes on disk (keeping parameter
// values), and runs web sketches itself.
//
// Editing loop: saving a file (here or in any editor) makes the core's
// folder watcher report the algorithm as changed, and its output re-runs.
// A shader re-run keeps its clock and camera; if the new code does not
// compile the last good version keeps running under an error banner.
//
// Snapshots, recordings and thumbnails are of the main output.

import { useCallback, useEffect, useRef, useState } from "react";
import { CodePane } from "../components/CodePane";
import { type ConsoleEntry, ConsolePanel } from "../components/ConsolePanel";
import { Thumbnail } from "../components/cards";
import { AppHeader, folderCrumb } from "../components/chrome";
import {
  CameraIcon,
  CheckIcon,
  CloseIcon,
  CollapseIcon,
  ExpandIcon,
  ImageIcon,
  LinkIcon,
  PauseIcon,
  PlayIcon,
  RecordIcon,
  RestartIcon,
  StopIcon,
} from "../components/icons";
import { ParamsPanel } from "../components/ParamsPanel";
import { useCore } from "../core";
import type { ConsoleLine, KeyInput, OpenResult, OutputStatus, PointerInput } from "../core/api";
import type { AlgorithmSummary } from "../core/bindings/AlgorithmSummary";
import { formatDuration, languageName } from "../lib/format";
import type { ReadmeLink } from "../lib/readmeLinks";
import { useAsync } from "../lib/useAsync";
import { useNavigation } from "../state/navigation";
import { type Output, OutputView, useOutput } from "./useOutput";

const MAX_CONSOLE_LINES = 500;

function Rail({
  algorithms,
  current,
  title,
  onSelect,
}: {
  algorithms: AlgorithmSummary[];
  current: string;
  title: string;
  onSelect: (id: string) => void;
}) {
  return (
    <aside
      aria-label={`Algorithms in ${title}`}
      className="flex w-60 shrink-0 flex-col gap-1 overflow-y-auto bg-surface px-3 py-4"
    >
      <div className="flex items-baseline justify-between gap-2 px-2 pb-2.5">
        <span className="truncate text-[13px] font-semibold">{title}</span>
        <span className="shrink-0 text-xs text-muted">{algorithms.length}</span>
      </div>
      {algorithms.map((a) => (
        <button
          key={a.id}
          type="button"
          aria-current={a.id === current ? "page" : undefined}
          onClick={() => onSelect(a.id)}
          className={`flex min-h-14 items-center gap-3 rounded-lg px-2 py-1.5 text-left ${
            a.id === current ? "bg-selected" : "hover:bg-card"
          }`}
        >
          <Thumbnail
            experimentId={a.experimentId}
            thumbnail={a.thumbnail}
            className="w-14 shrink-0 rounded"
          />
          <span className="flex min-w-0 flex-col">
            <span className={`truncate text-[13px] ${a.id === current ? "font-semibold" : "font-medium"}`}>
              {a.title}
            </span>
            <span className="text-xs text-muted">{languageName(a.language) || "—"}</span>
          </span>
        </button>
      ))}
    </aside>
  );
}

function StatusChip({ status, open }: { status: OutputStatus | null; open: OpenResult | null }) {
  if (open && !open.running) return <span className="text-xs font-semibold text-danger">Not running</span>;
  if (!status) return <span className="text-xs text-muted">Starting…</span>;
  switch (status.state) {
    case "running":
      return (
        <span
          className="flex shrink-0 items-center gap-1.5 text-xs font-semibold whitespace-nowrap text-warm tabular-nums"
          title="Frames per second, and the time each frame took to prepare and submit on the GPU thread"
        >
          <span aria-hidden="true" className="size-2 rounded-full bg-warm" />
          Live · {Math.round(status.fps)} fps
          {status.frameMs > 0 && (
            <span className="font-medium text-muted">· {status.frameMs.toFixed(1)} ms</span>
          )}
        </span>
      );
    case "building":
    case "rendering":
      return (
        <span className="flex items-center gap-1.5 text-xs font-semibold text-ink">
          <span
            aria-hidden="true"
            className="size-3 animate-spin rounded-full border-2 border-muted border-t-accent"
          />
          {status.state === "building" ? "Building…" : "Rendering…"}
        </span>
      );
    case "paused":
      return <span className="text-xs font-semibold text-ink">Paused</span>;
    case "exited":
      return (
        <span className="truncate text-xs font-semibold text-muted" title={status.message}>
          Exited{status.message ? ` · ${status.message}` : ""}
        </span>
      );
    case "error":
      return (
        <span className="truncate text-xs font-semibold text-danger" title={status.message}>
          Error{status.message ? ` · ${status.message}` : ""}
        </span>
      );
    default:
      return <span className="text-xs text-muted">Idle</span>;
  }
}

function ToolButton({
  label,
  onClick,
  disabled,
  pressed,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="flex size-9 items-center justify-center rounded-lg text-ink hover:bg-card disabled:opacity-35"
    >
      {children}
    </button>
  );
}

/** A short message over the output, with an optional action. */
interface Notice {
  text: string;
  error?: boolean;
  /** A capture to show in Finder. */
  path?: string;
}

/** Whether a key event comes from somewhere text is typed. */
function typing(e: KeyboardEvent): boolean {
  const target = e.target as HTMLElement | null;
  return Boolean(target?.closest("input, textarea, select, .cm-editor"));
}

/** Picks a second algorithm of the experiment to compare with. */
function CompareSelect({
  algorithms,
  exclude,
  value,
  onChange,
}: {
  algorithms: AlgorithmSummary[];
  exclude: string;
  value: string | undefined;
  onChange: (id: string | undefined) => void;
}) {
  const others = algorithms.filter((a) => a.id !== exclude);
  if (others.length === 0) return null;
  return (
    <select
      aria-label="Compare with"
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value || undefined)}
      className="h-8 max-w-48 rounded-lg border border-line bg-ground px-2 text-[13px] text-ink hover:border-accent/60"
    >
      <option value="">{value ? "No comparison" : "Compare with…"}</option>
      {others.map((a) => (
        <option key={a.id} value={a.id}>
          {a.title}
        </option>
      ))}
    </select>
  );
}

/** One column of a comparison: title and status, pane, parameters. */
function CompareColumn({
  experimentId,
  algorithmId,
  output,
  onPointer,
  onKey,
}: {
  experimentId: string;
  algorithmId: string;
  output: Output;
  onPointer: (input: PointerInput) => void;
  onKey: (input: KeyInput) => void;
}) {
  const core = useCore();
  const summary = output.detail.data?.summary;
  const title = summary?.title ?? algorithmId;
  return (
    <section aria-label={`Comparison: ${title}`} className="flex min-w-0 flex-col">
      <div className="flex h-10 shrink-0 items-center gap-3 border-b border-line bg-surface px-4">
        <h3 className="truncate text-[13px] font-semibold">{title}</h3>
        {summary && <span className="text-xs text-muted">{languageName(summary.language)}</span>}
        <span className="ml-auto">
          <StatusChip status={output.status} open={output.open} />
        </span>
      </div>
      <OutputView
        core={core}
        experimentId={experimentId}
        algorithmId={algorithmId}
        output={output}
        label={`Output: ${title}`}
        onPointer={onPointer}
        onKey={onKey}
      />
      {/* The same height in both columns, so the panes match (linked
          cameras send the same pixels to both). */}
      <div className="flex h-48 shrink-0 flex-col overflow-y-auto bg-surface">
        {output.specs.length > 0 ? (
          <ParamsPanel
            specs={output.specs}
            values={output.values}
            presets={output.presets}
            onChange={output.changeParam}
            onPreset={output.applyPreset}
            onReset={output.resetParams}
          />
        ) : (
          <p className="border-t border-line px-4 py-3 text-xs text-muted">No parameters</p>
        )}
      </div>
    </section>
  );
}

export function AlgorithmScreen({
  experimentId,
  algorithmId,
  compare,
  file,
}: {
  experimentId: string;
  algorithmId: string;
  /** A second algorithm to show side by side. */
  compare?: string;
  /** A source file to show first in the code pane. */
  file?: string;
}) {
  const core = useCore();
  const nav = useNavigation();
  const experiment = useAsync(() => core.getExperiment(experimentId), [core, experimentId]);
  const comparing = compare !== undefined && compare !== algorithmId;

  // The console first: effects run in order, and opening an algorithm (in
  // the outputs below) logs straight away.
  const [lines, setLines] = useState<ConsoleEntry[]>([]);
  const nextLineId = useRef(0);
  const addLine = useCallback(
    (line: ConsoleLine) =>
      setLines((prev) => [...prev, { ...line, id: nextLineId.current++ }].slice(-MAX_CONSOLE_LINES)),
    [],
  );
  useEffect(() => core.onConsole(addLine), [core, addLine]);

  const primary = useOutput(core, 0, experimentId, algorithmId);
  const secondary = useOutput(core, 1, experimentId, comparing ? compare : null);
  const [focus, setFocus] = useState(false);
  const [saved, setSaved] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [recordingSince, setRecordingSince] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [linked, setLinked] = useState(true);

  // The rail follows the folder.
  const reloadExperiment = experiment.reload;
  useEffect(() => core.onLibraryChanged(() => reloadExperiment()), [core, reloadExperiment]);

  const go = (route: { algorithmId?: string; compare?: string }) =>
    nav.replace({
      screen: "algorithm",
      experimentId,
      algorithmId: route.algorithmId ?? algorithmId,
      compare: route.compare,
    });

  // README links that leave this algorithm. Another algorithm of this
  // experiment opens like the rail does (so Back still returns to the
  // experiment); a folder that is not one of its algorithms is not a link.
  const followReadme = (link: ReadmeLink) => {
    if (link.kind === "experiment") {
      nav.go({ screen: "experiment", experimentId: link.experimentId });
      return;
    }
    if (link.kind !== "algorithm") return;
    const route = {
      screen: "algorithm",
      experimentId: link.experimentId,
      algorithmId: link.algorithmId,
      file: link.file,
    } as const;
    if (link.experimentId !== experimentId) nav.go(route);
    else if (experiment.data?.algorithms.some((a) => a.id === link.algorithmId)) nav.replace(route);
  };

  const capture = async () => {
    try {
      await core.captureThumbnail(await primary.sketchFrame());
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
      experiment.reload();
    } catch (error) {
      addLine({ level: "error", source: "app", text: String(error), time: Date.now(), slot: 0 });
    }
  };

  // Snapshots and recordings (of the main output).
  const show = useCallback((next: Notice) => {
    setNotice(next);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), notice.error ? 8000 : 6000);
    return () => clearTimeout(timer);
  }, [notice]);
  const snapshot = async () => {
    try {
      const path = await core.saveSnapshot(await primary.sketchFrame());
      show({ text: "Snapshot saved", path });
    } catch (error) {
      show({ text: String(error), error: true });
    }
  };
  useEffect(
    () =>
      core.onRecording((event) => {
        switch (event.state) {
          case "started":
            setRecordingSince(Date.now());
            break;
          case "saved":
            setRecordingSince(null);
            show({ text: `Recording saved (${formatDuration(event.seconds)})`, path: event.path });
            break;
          case "failed":
            setRecordingSince(null);
            show({ text: `Recording failed: ${event.message}`, error: true });
            break;
        }
      }),
    [core, show],
  );
  const toggleRecording = async () => {
    try {
      if (recordingSince === null) await core.startRecording();
      else await core.stopRecording();
    } catch (error) {
      show({ text: String(error), error: true });
    }
  };
  // The recording timer ticks while recording.
  useEffect(() => {
    if (recordingSince === null) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [recordingSince]);

  // Escape leaves focus mode, then the comparison, then goes back (not
  // while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || typing(e)) return;
      if (focus) setFocus(false);
      else if (comparing) nav.replace({ screen: "algorithm", experimentId, algorithmId });
      else nav.back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focus, comparing, nav, experimentId, algorithmId]);

  const summary = primary.detail.data?.summary;
  const recording = recordingSince !== null;
  const algorithms = experiment.data?.algorithms ?? [];
  const titles = [summary?.title ?? algorithmId, secondary.detail.data?.summary.title ?? compare ?? ""];
  const noticeView = notice ? (
    <div role="status" className="flex items-center gap-3">
      <span className={notice.error ? "text-danger" : "text-ink"}>{notice.text}</span>
      {notice.path && core.native && (
        <button
          type="button"
          onClick={() => notice.path && void core.revealCapture(notice.path)}
          className="font-semibold text-accent hover:underline"
        >
          Show in Finder
        </button>
      )}
    </div>
  ) : undefined;

  // In a comparison, linked cameras: a drag (or keys) in either pane steers
  // both.
  const outputs = comparing ? [primary, secondary] : [primary];
  const pointerFor = (output: Output) => (input: PointerInput) => {
    if (comparing && linked) for (const o of outputs) o.pointer(input);
    else output.pointer(input);
  };
  const keyFor = (output: Output) => (input: KeyInput) => {
    if (comparing && linked) for (const o of outputs) o.key(input);
    else output.key(input);
  };
  const bothPaused = outputs.every((o) => o.paused || !o.running);
  const anyRunning = outputs.some((o) => o.running);

  return (
    <div className="flex h-full flex-col">
      <AppHeader
        crumbs={[
          { label: "Experiments", onClick: () => nav.go({ screen: "gallery" }) },
          ...folderCrumb(experiment.data?.summary.folder, nav),
          {
            label: experiment.data?.summary.title ?? experimentId,
            onClick: () => nav.go({ screen: "experiment", experimentId }),
          },
          { label: comparing ? `${titles[0]} vs ${titles[1]}` : (summary?.title ?? algorithmId) },
        ]}
      />
      <div className="flex min-h-0 flex-1">
        {!focus && experiment.data && (
          <Rail
            algorithms={algorithms}
            current={algorithmId}
            title={experiment.data.summary.title}
            onSelect={(id) =>
              go({ algorithmId: id, compare: comparing && compare !== id ? compare : undefined })
            }
          />
        )}
        {!focus && !comparing && (
          <div className="min-w-0 flex-1 border-l border-line">
            <CodePane
              key={`${experimentId}/${algorithmId}`}
              files={primary.detail.data?.files ?? []}
              draftKey={`${experimentId}/${algorithmId}`}
              onSave={(name, content) => core.saveSource(experimentId, algorithmId, name, content)}
              readme={primary.detail.data?.readme}
              readmeBase={[experimentId, algorithmId]}
              initialFile={file}
              onReadmeLink={followReadme}
            />
          </div>
        )}
        {comparing && compare ? (
          <section aria-label="Comparison" className="flex min-w-0 flex-[2] flex-col border-l border-line">
            <div className="flex shrink-0 items-center gap-3 border-b border-line bg-surface py-1.5 pr-2 pl-4">
              <h2 className="font-display text-[15px] font-semibold">Comparison</h2>
              <CompareSelect
                algorithms={algorithms}
                exclude={algorithmId}
                value={compare}
                onChange={(id) => go({ compare: id })}
              />
              <div className="ml-auto flex shrink-0 items-center gap-0.5">
                <ToolButton
                  label={bothPaused ? "Resume both" : "Pause both"}
                  onClick={() => {
                    for (const o of outputs) if (o.running) o.setPaused(!bothPaused);
                  }}
                  disabled={!anyRunning}
                >
                  {bothPaused ? <PlayIcon /> : <PauseIcon />}
                </ToolButton>
                <ToolButton
                  label="Restart both"
                  onClick={() => {
                    for (const o of outputs) o.restart();
                  }}
                  disabled={!anyRunning}
                >
                  <RestartIcon />
                </ToolButton>
                <ToolButton
                  label={linked ? "Unlink cameras" : "Link cameras"}
                  pressed={linked}
                  onClick={() => setLinked((l) => !l)}
                >
                  <LinkIcon className={linked ? "text-accent" : undefined} />
                </ToolButton>
                <ToolButton
                  label={focus ? "Exit focus mode" : "Focus on output"}
                  onClick={() => setFocus((f) => !f)}
                >
                  {focus ? <CollapseIcon /> : <ExpandIcon />}
                </ToolButton>
                <ToolButton label="Exit comparison" onClick={() => go({ compare: undefined })}>
                  <CloseIcon />
                </ToolButton>
              </div>
            </div>
            {/* A 1 px gap divides the columns without taking width from
                either, so the panes stay the same size. The line is drawn in
                the gap, never behind the panes: in the desktop app anything
                painted behind a pane hides the native output (styles.css). */}
            <div className="relative grid min-h-0 flex-1 grid-cols-2 gap-px">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-line"
              />
              <CompareColumn
                experimentId={experimentId}
                algorithmId={algorithmId}
                output={primary}
                onPointer={pointerFor(primary)}
                onKey={keyFor(primary)}
              />
              <CompareColumn
                experimentId={experimentId}
                algorithmId={compare}
                output={secondary}
                onPointer={pointerFor(secondary)}
                onKey={keyFor(secondary)}
              />
            </div>
            <ConsolePanel lines={lines} tags={titles} onClear={() => setLines([])} />
          </section>
        ) : (
          <section
            aria-label="Output section"
            className="flex min-w-0 flex-[1.25] flex-col border-l border-line"
          >
            <div className="flex shrink-0 items-center gap-3 border-b border-line bg-surface py-1.5 pr-2 pl-4">
              <h2 className="font-display text-[15px] font-semibold">Output</h2>
              <StatusChip status={primary.status} open={primary.open} />
              {primary.open?.camera && (
                <span className="min-w-0 truncate text-xs text-muted">
                  {primary.open.pan ? "Drag to pan · scroll to zoom" : "Drag to orbit · scroll to zoom"}
                </span>
              )}
              <div className="ml-auto flex shrink-0 items-center gap-0.5">
                <CompareSelect
                  algorithms={algorithms}
                  exclude={algorithmId}
                  value={undefined}
                  onChange={(id) => go({ compare: id })}
                />
                <ToolButton
                  label={primary.paused ? "Resume" : "Pause"}
                  onClick={() => primary.setPaused(!primary.paused)}
                  disabled={!primary.running}
                >
                  {primary.paused ? <PlayIcon /> : <PauseIcon />}
                </ToolButton>
                <ToolButton
                  label="Restart"
                  onClick={primary.restart}
                  disabled={!primary.running && !primary.webError}
                >
                  <RestartIcon />
                </ToolButton>
                <ToolButton
                  label={saved ? "Thumbnail saved" : "Use current frame as thumbnail"}
                  onClick={capture}
                  disabled={!primary.running}
                >
                  {saved ? <CheckIcon className="text-warm" /> : <CameraIcon />}
                </ToolButton>
                <ToolButton label="Save snapshot" onClick={snapshot} disabled={!primary.running}>
                  <ImageIcon />
                </ToolButton>
                {recording && (
                  <span className="flex items-center self-center px-1 text-xs font-semibold text-danger tabular-nums">
                    {formatDuration((now - (recordingSince ?? now)) / 1000)}
                  </span>
                )}
                <ToolButton
                  label={
                    recording
                      ? "Stop recording"
                      : primary.web
                        ? "Record video (GPU output only, not web sketches)"
                        : "Record video"
                  }
                  onClick={toggleRecording}
                  disabled={(!primary.running || primary.web) && !recording}
                  pressed={recording}
                >
                  {recording ? <StopIcon className="text-danger" /> : <RecordIcon />}
                </ToolButton>
                <ToolButton
                  label={focus ? "Exit focus mode" : "Focus on output"}
                  onClick={() => setFocus((f) => !f)}
                >
                  {focus ? <CollapseIcon /> : <ExpandIcon />}
                </ToolButton>
              </div>
            </div>
            <OutputView
              core={core}
              experimentId={experimentId}
              algorithmId={algorithmId}
              output={primary}
              notice={noticeView}
              onPointer={primary.pointer}
              onKey={primary.key}
            />
            <ParamsPanel
              specs={primary.specs}
              values={primary.values}
              presets={primary.presets}
              onChange={primary.changeParam}
              onPreset={primary.applyPreset}
              onReset={primary.resetParams}
            />
            <ConsolePanel lines={lines} onClear={() => setLines([])} />
          </section>
        )}
      </div>
    </div>
  );
}
