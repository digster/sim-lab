// Screen 3: the algorithm rail, the code pane and the output pane, with
// parameters and the console under the output.
//
// Editing loop: saving a file (here or in any editor) makes the core's
// folder watcher report the algorithm as changed; this screen then reloads
// its files and re-runs it with the current parameter values. A shader
// re-run keeps its clock and camera, and if the new code does not compile
// the last good version keeps running under an error banner.
//
// A `web` algorithm runs here rather than in the core: a WebSketch (a
// worker drawing on a canvas in the pane) gets the parameters, pointer,
// pause, restart and captures, and sends its status and logs to the core,
// which reports them like any other output's.

import { useCallback, useEffect, useRef, useState } from "react";
import { CodePane } from "../components/CodePane";
import { type ConsoleEntry, ConsolePanel } from "../components/ConsolePanel";
import { IssueList, Thumbnail } from "../components/cards";
import { AppHeader } from "../components/chrome";
import {
  CameraIcon,
  CheckIcon,
  CollapseIcon,
  ExpandIcon,
  ImageIcon,
  PauseIcon,
  PlayIcon,
  RecordIcon,
  RestartIcon,
  StopIcon,
} from "../components/icons";
import { OutputPane } from "../components/OutputPane";
import { ParamsPanel } from "../components/ParamsPanel";
import { WebSketch } from "../components/WebSketch";
import { useCore } from "../core";
import type {
  ConsoleLine,
  OpenOptions,
  OpenResult,
  OutputStatus,
  ParamValue,
  ParamValues,
} from "../core/api";
import type { AlgorithmSummary } from "../core/bindings/AlgorithmSummary";
import { defaultParams, formatDuration, keepParams, languageName } from "../lib/format";
import { useAsync } from "../lib/useAsync";
import { useNavigation } from "../state/navigation";
import type { RunnerEvents, WebRunner } from "../web/runner";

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
      return (
        <span className="flex items-center gap-1.5 text-xs font-semibold text-ink">
          <span
            aria-hidden="true"
            className="size-3 animate-spin rounded-full border-2 border-muted border-t-accent"
          />
          Building…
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

export function AlgorithmScreen({
  experimentId,
  algorithmId,
}: {
  experimentId: string;
  algorithmId: string;
}) {
  const core = useCore();
  const nav = useNavigation();
  const experiment = useAsync(() => core.getExperiment(experimentId), [core, experimentId]);
  const detail = useAsync(
    () => core.getAlgorithm(experimentId, algorithmId),
    [core, experimentId, algorithmId],
  );

  const [open, setOpen] = useState<OpenResult | null>(null);
  const [status, setStatus] = useState<OutputStatus | null>(null);
  const [lines, setLines] = useState<ConsoleEntry[]>([]);
  const nextLineId = useRef(0);
  const addLine = useCallback(
    (line: ConsoleLine) =>
      setLines((prev) => [...prev, { ...line, id: nextLineId.current++ }].slice(-MAX_CONSOLE_LINES)),
    [],
  );
  const [values, setValues] = useState<ParamValues>({});
  const valuesRef = useRef(values);
  valuesRef.current = values;
  const [focus, setFocus] = useState(false);
  const [saved, setSaved] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [recordingSince, setRecordingSince] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  // Web sketches: each run (open, re-run, restart) is a fresh worker.
  const [runId, setRunId] = useState(0);
  const runner = useRef<WebRunner | null>(null);
  const [webError, setWebError] = useState<string | null>(null);
  const [webPaused, setWebPaused] = useState(false);

  // Console and status for as long as this screen is up.
  useEffect(() => {
    const offConsole = core.onConsole(addLine);
    const offStatus = core.onStatus(setStatus);
    return () => {
      offConsole();
      offStatus();
    };
  }, [core, addLine]);

  // Opens are numbered; only the newest one's result is shown.
  const openSeq = useRef(0);
  const start = useCallback(
    (options?: OpenOptions) => {
      const seq = ++openSeq.current;
      core.openAlgorithm(experimentId, algorithmId, options).then(
        (result) => {
          if (seq !== openSeq.current) return;
          setOpen(result);
          setRunId((n) => n + 1);
          setWebError(null);
          setWebPaused(false);
        },
        (error: unknown) =>
          seq === openSeq.current && setOpen({ running: false, message: String(error), camera: false }),
      );
    },
    [core, experimentId, algorithmId],
  );

  // Start the algorithm when it changes; stop it when leaving the screen.
  useEffect(() => {
    setOpen(null);
    setStatus(null);
    start();
    return () => {
      openSeq.current++;
    };
  }, [start]);

  // Changes on disk: refresh the rail; re-run this algorithm if its code
  // changed, keeping the parameter values.
  const reloadExperiment = experiment.reload;
  const reloadDetail = detail.reload;
  useEffect(
    () =>
      core.onLibraryChanged((change) => {
        reloadExperiment();
        if (change.affected.some((a) => a.experiment === experimentId && a.algorithm === algorithmId)) {
          reloadDetail();
          start({ values: valuesRef.current, rerun: true });
        }
      }),
    [core, experimentId, algorithmId, start, reloadExperiment, reloadDetail],
  );
  useEffect(
    () => () => {
      void core.closeAlgorithm();
    },
    [core],
  );

  // Parameter values start at their defaults for each algorithm, and keep
  // what was set when the same algorithm's manifest changes.
  const specs = detail.data?.params ?? [];
  const valuesFor = useRef("");
  useEffect(() => {
    if (!detail.data) return;
    const { summary, params } = detail.data;
    const key = `${summary.experimentId}/${summary.id}`;
    if (valuesFor.current === key) setValues((prev) => keepParams(params, prev));
    else setValues(defaultParams(params));
    valuesFor.current = key;
  }, [detail.data]);

  // Coalesce slider drags to one update per frame.
  const pending = useRef<ParamValues | null>(null);
  const pushParams = useCallback(
    (next: ParamValues) => {
      const first = pending.current === null;
      pending.current = next;
      if (first)
        requestAnimationFrame(() => {
          const v = pending.current;
          pending.current = null;
          if (v) void core.setParams(v);
        });
    },
    [core],
  );
  const changeParam = (name: string, value: ParamValue) => {
    const next = { ...values, [name]: value };
    setValues(next);
    pushParams(next);
  };
  const resetParams = () => {
    const next = defaultParams(specs);
    setValues(next);
    pushParams(next);
  };

  const web = Boolean(open?.running && open.entry);
  /** A web sketch's frame as PNG; undefined for core outputs. */
  const sketchFrame = async () => (web && runner.current ? await runner.current.capture() : undefined);

  const capture = async () => {
    try {
      await core.captureThumbnail(await sketchFrame());
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
      experiment.reload();
    } catch (error) {
      addLine({ level: "error", source: "app", text: String(error), time: Date.now(), slot: 0 });
    }
  };

  // Snapshots and recordings.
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
      const path = await core.saveSnapshot(await sketchFrame());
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

  // Escape leaves focus mode first, then goes back (not while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || typing(e)) return;
      if (focus) setFocus(false);
      else nav.back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focus, nav]);

  // The sketch reports through the core like every other output.
  const idle = { fps: 0, frameMs: 0, width: 0, height: 0, slot: 0 };
  const webEvents: RunnerEvents = {
    ready: () => core.webStatus({ state: "running", ...idle }),
    log: (level, text) => core.webConsole(level, text),
    error: (message) => {
      setWebError(message);
      core.webConsole("error", message);
      core.webStatus({ state: "error", ...idle, message });
    },
    stats: (fps, frameMs, isPaused) =>
      core.webStatus({ state: isPaused ? "paused" : "running", ...idle, fps, frameMs }),
  };
  const togglePause = () => {
    if (web) {
      const next = !webPaused;
      setWebPaused(next);
      core.webStatus({ state: next ? "paused" : "running", ...idle });
    } else void core.setPaused(!paused);
  };
  const restart = () => {
    if (web) {
      setWebError(null);
      setWebPaused(false);
      setRunId((n) => n + 1);
    } else void core.restart();
  };

  const summary = detail.data?.summary;
  const running = (open?.running ?? false) && !webError;
  const paused = status?.state === "paused";
  const recording = recordingSince !== null;
  const stoppedMessage = webError ?? (open && !open.running ? open.message : undefined);
  const overlay =
    (open && !open.running) || webError ? (
      <div className="flex flex-col gap-2">
        <p className="font-semibold text-danger">This algorithm is not running</p>
        <p className="whitespace-pre-wrap font-mono text-xs text-muted">{stoppedMessage}</p>
        {summary && <IssueList issues={summary.issues.filter((i) => i.severity === "error")} />}
      </div>
    ) : undefined;
  // Running with a message: a re-run failed and the last good version shows.
  const banner =
    open?.running && open.message ? (
      <div role="alert" className="flex flex-col gap-1">
        <p className="font-semibold text-danger">
          The edit did not compile · showing the last version that did
        </p>
        <p className="line-clamp-4 whitespace-pre-wrap font-mono text-xs text-muted">{open.message}</p>
      </div>
    ) : undefined;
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

  return (
    <div className="flex h-full flex-col">
      <AppHeader
        crumbs={[
          { label: "Experiments", onClick: () => nav.go({ screen: "gallery" }) },
          {
            label: experiment.data?.summary.title ?? experimentId,
            onClick: () => nav.go({ screen: "experiment", experimentId }),
          },
          { label: summary?.title ?? algorithmId },
        ]}
      />
      <div className="flex min-h-0 flex-1">
        {!focus && experiment.data && (
          <Rail
            algorithms={experiment.data.algorithms}
            current={algorithmId}
            title={experiment.data.summary.title}
            onSelect={(id) => nav.replace({ screen: "algorithm", experimentId, algorithmId: id })}
          />
        )}
        {!focus && (
          <div className="min-w-0 flex-1 border-l border-line">
            <CodePane
              key={`${experimentId}/${algorithmId}`}
              files={detail.data?.files ?? []}
              draftKey={`${experimentId}/${algorithmId}`}
              onSave={(name, content) => core.saveSource(experimentId, algorithmId, name, content)}
            />
          </div>
        )}
        <section
          aria-label="Output section"
          className="flex min-w-0 flex-[1.25] flex-col border-l border-line"
        >
          <div className="flex shrink-0 items-center gap-3 border-b border-line bg-surface py-1.5 pr-2 pl-4">
            <h2 className="font-display text-[15px] font-semibold">Output</h2>
            <StatusChip status={status} open={open} />
            {open?.camera && (
              <span className="min-w-0 truncate text-xs text-muted">Drag to orbit · scroll to zoom</span>
            )}
            <div className="ml-auto flex shrink-0 gap-0.5">
              <ToolButton label={paused ? "Resume" : "Pause"} onClick={togglePause} disabled={!running}>
                {paused ? <PlayIcon /> : <PauseIcon />}
              </ToolButton>
              <ToolButton label="Restart" onClick={restart} disabled={!running && !webError}>
                <RestartIcon />
              </ToolButton>
              <ToolButton
                label={saved ? "Thumbnail saved" : "Use current frame as thumbnail"}
                onClick={capture}
                disabled={!running}
              >
                {saved ? <CheckIcon className="text-warm" /> : <CameraIcon />}
              </ToolButton>
              <ToolButton label="Save snapshot" onClick={snapshot} disabled={!running}>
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
                    : web
                      ? "Record video (GPU output only, not web sketches)"
                      : "Record video"
                }
                onClick={toggleRecording}
                disabled={(!running || web) && !recording}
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
          <OutputPane
            overlay={overlay}
            banner={banner}
            notice={noticeView}
            onPointer={web ? (input) => runner.current?.pointer(input) : undefined}
          >
            {web && open?.entry && (
              <WebSketch
                key={runId}
                entry={core.webModuleUrl(experimentId, algorithmId, open.entry)}
                params={values}
                paused={webPaused}
                runner={runner}
                events={webEvents}
              />
            )}
          </OutputPane>
          <ParamsPanel specs={specs} values={values} onChange={changeParam} onReset={resetParams} />
          <ConsolePanel lines={lines} onClear={() => setLines([])} />
        </section>
      </div>
    </div>
  );
}
