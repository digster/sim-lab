// One output: an algorithm running in an output slot, with everything the
// algorithm screen needs to show and steer it.
//
// The algorithm screen has one of these (slot 0), or two side by side when
// comparing (slot 1 for the second). Each opens its algorithm in its slot,
// follows its status, keeps its parameter values (also across re-runs after
// edits on disk), and drives a web sketch itself when the algorithm is a
// `web` one: the sketch's status and logs go through the core like any
// other output's.

import { useCallback, useEffect, useRef, useState } from "react";
import { IssueList } from "../components/cards";
import { OutputPane } from "../components/OutputPane";
import { WebSketch } from "../components/WebSketch";
import type {
  AlgorithmDetail,
  CoreApi,
  KeyInput,
  OpenOptions,
  OpenResult,
  OutputStatus,
  ParamValue,
  ParamValues,
  PointerInput,
  Slot,
} from "../core/api";
import type { ParamSpec } from "../core/bindings/ParamSpec";
import type { Preset } from "../core/bindings/Preset";
import { defaultParams, keepParams } from "../lib/format";
import { type AsyncState, useAsync } from "../lib/useAsync";
import type { RunnerEvents, WebRunner } from "../web/runner";

export interface Output {
  slot: Slot;
  detail: AsyncState<AlgorithmDetail | undefined>;
  open: OpenResult | null;
  status: OutputStatus | null;
  values: ParamValues;
  specs: ParamSpec[];
  /** Started and not stopped by an error. */
  running: boolean;
  paused: boolean;
  /** A web sketch, run by the interface. */
  web: boolean;
  webError: string | null;
  changeParam(name: string, value: ParamValue): void;
  /** The algorithm's presets, and applying one (the values it names). */
  presets: Preset[];
  applyPreset(values: ParamValues): void;
  resetParams(): void;
  setPaused(paused: boolean): void;
  restart(): void;
  /** Pointer input for this output, in its pane's pixels. */
  pointer(input: PointerInput): void;
  /** Key input for this output, while its pane has focus. */
  key(input: KeyInput): void;
  /** A web sketch's frame as PNG; undefined for outputs the core draws. */
  sketchFrame(): Promise<Uint8Array | undefined>;
  // For OutputView.
  runId: number;
  runner: React.RefObject<WebRunner | null>;
  webPaused: boolean;
  webEvents: RunnerEvents;
}

export function useOutput(
  core: CoreApi,
  slot: Slot,
  experimentId: string,
  /** `null`: nothing shown in this slot (no comparison). */
  algorithmId: string | null,
): Output {
  const detail = useAsync(
    () => (algorithmId ? core.getAlgorithm(experimentId, algorithmId) : Promise.resolve(undefined)),
    [core, experimentId, algorithmId],
  );
  const [open, setOpen] = useState<OpenResult | null>(null);
  const [status, setStatus] = useState<OutputStatus | null>(null);
  const [values, setValues] = useState<ParamValues>({});
  const valuesRef = useRef(values);
  valuesRef.current = values;
  // Web sketches: each run (open, re-run, restart) is a fresh worker.
  const [runId, setRunId] = useState(0);
  const runner = useRef<WebRunner | null>(null);
  const [webError, setWebError] = useState<string | null>(null);
  const [webPaused, setWebPaused] = useState(false);

  // This slot's status.
  useEffect(() => core.onStatus((s) => s.slot === slot && setStatus(s)), [core, slot]);

  // Opens are numbered; only the newest one's result is shown.
  const openSeq = useRef(0);
  const start = useCallback(
    (options?: OpenOptions) => {
      if (!algorithmId) return;
      const seq = ++openSeq.current;
      core.openAlgorithm(experimentId, algorithmId, { ...options, slot }).then(
        (result) => {
          if (seq !== openSeq.current) return;
          setOpen(result);
          setRunId((n) => n + 1);
          setWebError(null);
          setWebPaused(false);
        },
        (error: unknown) =>
          seq === openSeq.current &&
          setOpen({ running: false, message: String(error), camera: false, pan: false }),
      );
    },
    [core, slot, experimentId, algorithmId],
  );

  // Start the algorithm when it changes.
  useEffect(() => {
    setOpen(null);
    setStatus(null);
    start();
    return () => {
      openSeq.current++;
    };
  }, [start]);
  // Close the slot when it stops showing anything, or the screen goes.
  const showing = algorithmId !== null;
  useEffect(() => {
    if (!showing) return;
    return () => {
      void core.closeAlgorithm(slot);
    };
  }, [core, slot, showing]);

  // Code changed on disk: reload and re-run with the current values. The
  // README is not code: an edit to it reloads what is shown, nothing more.
  const reloadDetail = detail.reload;
  useEffect(
    () =>
      core.onLibraryChanged((change) => {
        if (change.affected.some((a) => a.experiment === experimentId && a.algorithm === algorithmId)) {
          reloadDetail();
          start({ values: valuesRef.current, rerun: true });
        } else if (change.paths.includes(`${experimentId}/${algorithmId}/README.md`)) {
          reloadDetail();
        }
      }),
    [core, experimentId, algorithmId, start, reloadDetail],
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
          if (v) void core.setParams(v, slot);
        });
    },
    [core, slot],
  );

  const web = Boolean(open?.running && open.entry);
  const idle = { fps: 0, frameMs: 0, width: 0, height: 0, slot };
  const paused = status?.state === "paused";

  return {
    slot,
    detail,
    open,
    status,
    values,
    specs,
    running: (open?.running ?? false) && !webError,
    paused,
    web,
    webError,
    changeParam: (name, value) => {
      const next = { ...values, [name]: value };
      setValues(next);
      pushParams(next);
    },
    presets: detail.data?.presets ?? [],
    applyPreset: (preset) => {
      const next = { ...values, ...preset };
      setValues(next);
      pushParams(next);
    },
    resetParams: () => {
      const next = defaultParams(specs);
      setValues(next);
      pushParams(next);
    },
    setPaused: (next) => {
      if (web) {
        setWebPaused(next);
        core.webStatus({ state: next ? "paused" : "running", ...idle });
      } else void core.setPaused(next, slot);
    },
    restart: () => {
      if (web) {
        setWebError(null);
        setWebPaused(false);
        setRunId((n) => n + 1);
      } else void core.restart(slot);
    },
    pointer: (input) => {
      if (web) runner.current?.pointer(input);
      else core.sendPointer(input, slot);
    },
    key: (input) => {
      if (web) runner.current?.key(input);
      else core.sendKey(input, slot);
    },
    sketchFrame: async () => (web && runner.current ? await runner.current.capture() : undefined),
    runId,
    runner,
    webPaused,
    webEvents: {
      ready: () => core.webStatus({ state: "running", ...idle }),
      log: (level, text) => core.webConsole(level, text, slot),
      error: (message) => {
        setWebError(message);
        core.webConsole("error", message, slot);
        core.webStatus({ state: "error", ...idle, message });
      },
      stats: (fps, frameMs, isPaused) =>
        core.webStatus({ state: isPaused ? "paused" : "running", ...idle, fps, frameMs }),
    },
  };
}

/**
 * An output's pane: the native cut-out or the sketch's canvas, with why it
 * is not running, a banner when an edit did not compile, and `notice`.
 */
export function OutputView({
  core,
  experimentId,
  algorithmId,
  output,
  label,
  notice,
  onPointer,
  onKey,
}: {
  core: CoreApi;
  experimentId: string;
  algorithmId: string;
  output: Output;
  label?: string;
  notice?: React.ReactNode;
  onPointer: (input: PointerInput) => void;
  onKey: (input: KeyInput) => void;
}) {
  const { open, webError } = output;
  const summary = output.detail.data?.summary;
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

  return (
    <OutputPane
      slot={output.slot}
      label={label}
      overlay={overlay}
      banner={banner}
      notice={notice}
      onPointer={onPointer}
      onKey={onKey}
    >
      {/* undefined (not false) when there is no sketch: the pane then shows its own content. */}
      {output.web && open?.entry ? (
        <WebSketch
          key={output.runId}
          entry={core.webModuleUrl(experimentId, algorithmId, open.entry)}
          params={output.values}
          paused={output.webPaused}
          runner={output.runner}
          events={output.webEvents}
        />
      ) : undefined}
    </OutputPane>
  );
}
