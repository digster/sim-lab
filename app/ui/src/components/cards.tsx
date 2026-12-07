// Cards, badges and small pieces shared by the gallery and experiment screens.

import type { ReactNode } from "react";
import { useCore } from "../core";
import type { AlgorithmSummary } from "../core/bindings/AlgorithmSummary";
import type { ExperimentSummary } from "../core/bindings/ExperimentSummary";
import type { FolderCover } from "../core/bindings/FolderCover";
import type { FolderSummary } from "../core/bindings/FolderSummary";
import type { Issue } from "../core/bindings/Issue";
import type { Motion } from "../core/bindings/Motion";
import type { ThumbnailRef } from "../core/bindings/ThumbnailRef";
import { languageName, runtimeLabel } from "../lib/format";
import { AlertIcon, FlaskIcon, FolderIcon } from "./icons";

export function Thumbnail({
  experimentId,
  thumbnail,
  className = "",
}: {
  experimentId: string;
  thumbnail: ThumbnailRef | undefined;
  className?: string;
}) {
  const core = useCore();
  const src = thumbnail ? core.thumbnailUrl(experimentId, thumbnail) : "";
  return (
    <div className={`relative aspect-[16/10] overflow-hidden bg-ground ${className}`}>
      {src ? (
        <img src={src} alt="" className="h-full w-full object-cover" draggable={false} />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-line">
          <FlaskIcon size={40} />
        </div>
      )}
    </div>
  );
}

export function MotionBadge({ motion }: { motion: Motion | undefined }) {
  if (!motion) return null;
  const live = motion === "live";
  return (
    <span
      className={`flex items-center gap-1.5 rounded-full bg-ground px-2.5 py-0.5 text-xs font-semibold ${
        live ? "text-warm" : "text-ink"
      }`}
    >
      <span
        aria-hidden="true"
        className={`size-2 ${live ? "rounded-full bg-warm" : "rounded-[2px] bg-muted"}`}
      />
      {motion === "live" ? "Live" : motion === "clip" ? "Clip" : "Still"}
    </span>
  );
}

export function LanguageChip({ language }: { language: string }) {
  if (!language) return null;
  return (
    <span className="rounded-md border border-line px-2 py-0.5 font-mono text-xs text-ink">
      {languageName(language)}
    </span>
  );
}

export function IssueList({ issues }: { issues: Issue[] }) {
  if (issues.length === 0) return null;
  return (
    <ul className="flex flex-col gap-1 text-xs leading-5">
      {issues.map((issue) => (
        <li
          key={`${issue.field}:${issue.message}`}
          className={issue.severity === "error" ? "text-danger" : "text-muted"}
        >
          <span className="font-mono">{issue.field}</span>: {issue.message}
        </li>
      ))}
    </ul>
  );
}

function CardShell({
  onOpen,
  label,
  className = "",
  children,
}: {
  onOpen: () => void;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={label}
      className={`group relative flex flex-col overflow-hidden rounded-xl border border-line bg-card text-left transition-colors hover:border-accent/60 ${className}`}
    >
      {children}
    </button>
  );
}

export function ExperimentCard({
  experiment,
  onOpen,
}: {
  experiment: ExperimentSummary;
  onOpen: () => void;
}) {
  const tags = experiment.tags.map((t) => t[0]?.toUpperCase() + t.slice(1)).join(", ");
  const count = `${experiment.algorithmCount} algorithm${experiment.algorithmCount === 1 ? "" : "s"}`;
  const hasErrors = experiment.issues.some((i) => i.severity === "error");
  return (
    <CardShell onOpen={onOpen} label={`Open ${experiment.title}`}>
      <Thumbnail experimentId={experiment.id} thumbnail={experiment.cover} />
      <div className="flex flex-col gap-1 px-4 pt-3.5 pb-4">
        <span className="flex items-center gap-2 text-[15px] leading-snug font-semibold">
          {experiment.title}
          {hasErrors && <AlertIcon size={14} className="text-danger" aria-label="Has problems" />}
        </span>
        <span className="text-[13px] text-muted">{tags ? `${tags} · ${count}` : count}</span>
      </div>
    </CardShell>
  );
}

/**
 * A folder's cover: its first experiments' covers as a mosaic, the way a
 * music app shows a playlist. Four make a 2 × 2 grid; three put the first
 * on the left at full height; two sit side by side; one fills the frame.
 */
export function FolderMosaic({ covers, className = "" }: { covers: FolderCover[]; className?: string }) {
  const core = useCore();
  const tiles = covers.slice(0, 4);
  const layout =
    tiles.length >= 4
      ? "grid-cols-2 grid-rows-2"
      : tiles.length === 3
        ? "grid-cols-2 grid-rows-2 [&>*:first-child]:row-span-2"
        : tiles.length === 2
          ? "grid-cols-2"
          : "";
  return (
    <div
      data-tiles={tiles.length}
      className={`relative grid aspect-[16/10] gap-px overflow-hidden bg-ground ${layout} ${className}`}
    >
      {tiles.length === 0 ? (
        <div className="flex items-center justify-center text-line">
          <FolderIcon size={40} />
        </div>
      ) : (
        tiles.map((tile) => (
          <img
            key={tile.experimentId}
            src={core.thumbnailUrl(tile.experimentId, tile.thumbnail)}
            alt=""
            draggable={false}
            className="h-full min-h-0 w-full min-w-0 object-cover"
          />
        ))
      )}
    </div>
  );
}

/** "12 experiments · 45 algorithms": what a folder holds. */
export function folderCount(experiments: number, algorithms: number): string {
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  return experiments === 0
    ? "Empty"
    : `${plural(experiments, "experiment")} · ${plural(algorithms, "algorithm")}`;
}

/**
 * A gallery folder: its cover mosaic over two sheets peeking out behind the
 * card, so it reads as a stack of experiments rather than one.
 */
export function FolderCard({
  folder,
  algorithmCount,
  onOpen,
}: {
  folder: FolderSummary;
  /** Algorithms across its experiments. */
  algorithmCount: number;
  onOpen: () => void;
}) {
  const hasErrors = folder.issues.some((i) => i.severity === "error");
  return (
    <div className="group/folder relative flex flex-col">
      {/* The stack: decorative sheets above the card, in the grid's gap. */}
      <div
        aria-hidden="true"
        className="absolute inset-x-5 -top-2 h-4 rounded-t-xl border border-b-0 border-line bg-surface transition-colors group-hover/folder:border-accent/30"
      />
      <div
        aria-hidden="true"
        className="absolute inset-x-2.5 -top-1 h-4 rounded-t-xl border border-b-0 border-line bg-card transition-colors group-hover/folder:border-accent/45"
      />
      <CardShell onOpen={onOpen} label={`Open folder ${folder.title}`} className="w-full flex-1">
        <FolderMosaic covers={folder.covers} />
        <div className="flex flex-col gap-1 px-4 pt-3.5 pb-4">
          <span className="flex items-center gap-2 text-[15px] leading-snug font-semibold">
            {folder.title}
            {hasErrors && <AlertIcon size={14} className="text-danger" aria-label="Has problems" />}
          </span>
          <span className="flex items-center gap-1.5 text-[13px] text-muted">
            <FolderIcon size={14} className="shrink-0" />
            {folderCount(folder.experiments.length, algorithmCount)}
          </span>
        </div>
      </CardShell>
    </div>
  );
}

export function AlgorithmCard({ algorithm, onOpen }: { algorithm: AlgorithmSummary; onOpen: () => void }) {
  const errors = algorithm.issues.filter((i) => i.severity === "error");
  return (
    <CardShell onOpen={onOpen} label={`Open ${algorithm.title}`}>
      <Thumbnail experimentId={algorithm.experimentId} thumbnail={algorithm.thumbnail} />
      <div className="absolute top-2.5 left-2.5">
        <MotionBadge motion={algorithm.motion} />
      </div>
      <div className="flex flex-col gap-2 px-4 pt-3.5 pb-4">
        <span className="text-[15px] leading-snug font-semibold">{algorithm.title}</span>
        <span className="flex items-center gap-2 text-xs text-muted">
          <LanguageChip language={algorithm.language} />
          {!algorithm.runnable ? (
            "Needs fixing"
          ) : algorithm.missingTools.length > 0 ? (
            <span className="text-danger">Needs {algorithm.missingTools.join(", ")}</span>
          ) : (
            runtimeLabel(algorithm.runtime)
          )}
        </span>
        {errors.length > 0 && <IssueList issues={errors.slice(0, 2)} />}
      </div>
    </CardShell>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center gap-3 py-24 text-center">
      <FlaskIcon size={36} className="text-line" />
      <h2 className="font-display text-xl font-semibold">{title}</h2>
      <div className="text-sm leading-6 text-muted">{children}</div>
    </div>
  );
}
