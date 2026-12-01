// Screen 3: the algorithm rail, the code pane and the output pane, with
// parameters and the console under the output.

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
  PauseIcon,
  PlayIcon,
  RestartIcon,
} from "../components/icons";
import { OutputPane } from "../components/OutputPane";
import { ParamsPanel } from "../components/ParamsPanel";
import { useCore } from "../core";
import type { ConsoleLine, OpenResult, OutputStatus, ParamValue, ParamValues } from "../core/api";
import type { AlgorithmSummary } from "../core/bindings/AlgorithmSummary";
import { defaultParams, languageName } from "../lib/format";
import { useAsync } from "../lib/useAsync";
import { useNavigation } from "../state/navigation";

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
        <span className="flex items-center gap-1.5 text-xs font-semibold text-warm">
          <span aria-hidden="true" className="size-2 rounded-full bg-warm" />
          Live · {Math.round(status.fps)} fps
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
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="flex size-9 items-center justify-center rounded-lg text-ink hover:bg-card disabled:opacity-35"
    >
      {children}
    </button>
  );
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
  const [focus, setFocus] = useState(false);
  const [saved, setSaved] = useState(false);

  // Console and status for as long as this screen is up.
  useEffect(() => {
    const offConsole = core.onConsole(addLine);
    const offStatus = core.onStatus(setStatus);
    return () => {
      offConsole();
      offStatus();
    };
  }, [core, addLine]);

  // Start the algorithm when it changes; stop it when leaving the screen.
  useEffect(() => {
    let current = true;
    setOpen(null);
    setStatus(null);
    core.openAlgorithm(experimentId, algorithmId).then(
      (result) => current && setOpen(result),
      (error: unknown) => current && setOpen({ running: false, message: String(error), camera: false }),
    );
    return () => {
      current = false;
    };
  }, [core, experimentId, algorithmId]);
  useEffect(
    () => () => {
      void core.closeAlgorithm();
    },
    [core],
  );

  // Parameter values start at their defaults for each algorithm.
  const specs = detail.data?.params ?? [];
  useEffect(() => {
    setValues(defaultParams(detail.data?.params ?? []));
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

  const capture = async () => {
    try {
      await core.captureThumbnail();
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
      experiment.reload();
    } catch (error) {
      addLine({ level: "error", source: "app", text: String(error), time: Date.now() });
    }
  };

  // Escape leaves focus mode first, then goes back.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (focus) setFocus(false);
      else nav.back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focus, nav]);

  const summary = detail.data?.summary;
  const running = open?.running ?? false;
  const paused = status?.state === "paused";
  const overlay =
    open && !open.running ? (
      <div className="flex flex-col gap-2">
        <p className="font-semibold text-danger">This algorithm is not running</p>
        <p className="whitespace-pre-wrap font-mono text-xs text-muted">{open.message}</p>
        {summary && <IssueList issues={summary.issues.filter((i) => i.severity === "error")} />}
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
            <CodePane files={detail.data?.files ?? []} />
          </div>
        )}
        <section
          aria-label="Output section"
          className="flex min-w-0 flex-[1.25] flex-col border-l border-line"
        >
          <div className="flex shrink-0 items-center gap-3 border-b border-line bg-surface py-1.5 pr-2 pl-4">
            <h2 className="font-display text-[15px] font-semibold">Output</h2>
            <StatusChip status={status} open={open} />
            {open?.camera && <span className="text-xs text-muted">Drag to orbit · scroll to zoom</span>}
            <div className="ml-auto flex gap-0.5">
              <ToolButton
                label={paused ? "Resume" : "Pause"}
                onClick={() => void core.setPaused(!paused)}
                disabled={!running}
              >
                {paused ? <PlayIcon /> : <PauseIcon />}
              </ToolButton>
              <ToolButton label="Restart" onClick={() => void core.restart()} disabled={!running}>
                <RestartIcon />
              </ToolButton>
              <ToolButton
                label={saved ? "Thumbnail saved" : "Use current frame as thumbnail"}
                onClick={capture}
                disabled={!running}
              >
                {saved ? <CheckIcon className="text-warm" /> : <CameraIcon />}
              </ToolButton>
              <ToolButton
                label={focus ? "Exit focus mode" : "Focus on output"}
                onClick={() => setFocus((f) => !f)}
              >
                {focus ? <CollapseIcon /> : <ExpandIcon />}
              </ToolButton>
            </div>
          </div>
          <OutputPane overlay={overlay} />
          <ParamsPanel specs={specs} values={values} onChange={changeParam} onReset={resetParams} />
          <ConsolePanel lines={lines} onClear={() => setLines([])} />
        </section>
      </div>
    </div>
  );
}
