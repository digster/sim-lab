// The interface's view of the core. Two implementations: the desktop app's
// Rust core over Tauri IPC (tauri.ts), and an in-memory mock for browser
// development and tests (mock.ts). Types come from Rust via ts-rs.

import type { AlgorithmDetail } from "./bindings/AlgorithmDetail";
import type { ConsoleLine } from "./bindings/ConsoleLine";
import type { ExperimentDetail } from "./bindings/ExperimentDetail";
import type { LibraryOverview } from "./bindings/LibraryOverview";
import type { OpenResult } from "./bindings/OpenResult";
import type { OutputStatus } from "./bindings/OutputStatus";
import type { PaneRect } from "./bindings/PaneRect";
import type { ParamValue } from "./bindings/ParamValue";
import type { PointerInput } from "./bindings/PointerInput";
import type { ThumbnailRef } from "./bindings/ThumbnailRef";

export type ParamValues = Record<string, ParamValue>;

export type Unsubscribe = () => void;

export interface CoreApi {
  /** True in the desktop app, where the output pane is a native GPU surface. */
  readonly native: boolean;

  listExperiments(): Promise<LibraryOverview>;
  /** Re-reads the experiments folder. */
  rescan(): Promise<LibraryOverview>;
  getExperiment(id: string): Promise<ExperimentDetail>;
  getAlgorithm(experiment: string, algorithm: string): Promise<AlgorithmDetail>;
  thumbnailUrl(experiment: string, thumbnail: ThumbnailRef): string;

  /** Starts an algorithm in the output pane. */
  openAlgorithm(experiment: string, algorithm: string): Promise<OpenResult>;
  closeAlgorithm(): Promise<void>;
  /** Where the output pane is on screen, or null when it is gone. */
  setPaneRect(rect: PaneRect | null): void;
  sendPointer(input: PointerInput): void;
  /** Sends values; resolves with them coerced to the algorithm's params. */
  setParams(values: ParamValues): Promise<ParamValues>;
  setPaused(paused: boolean): Promise<void>;
  restart(): Promise<void>;
  /** Saves the current output frame as the open algorithm's thumbnail. */
  captureThumbnail(): Promise<ThumbnailRef>;

  onConsole(handler: (line: ConsoleLine) => void): Unsubscribe;
  onStatus(handler: (status: OutputStatus) => void): Unsubscribe;
}

export type {
  AlgorithmDetail,
  ConsoleLine,
  ExperimentDetail,
  LibraryOverview,
  OpenResult,
  OutputStatus,
  PaneRect,
  ParamValue,
  PointerInput,
  ThumbnailRef,
};
