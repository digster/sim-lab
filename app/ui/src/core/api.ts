// The interface's view of the core. Two implementations: the desktop app's
// Rust core over Tauri IPC (tauri.ts), and an in-memory mock for browser
// development and tests (mock.ts). Types come from Rust via ts-rs.

import type { AlgorithmDetail } from "./bindings/AlgorithmDetail";
import type { ConsoleLine } from "./bindings/ConsoleLine";
import type { ExperimentDetail } from "./bindings/ExperimentDetail";
import type { FolderSummary } from "./bindings/FolderSummary";
import type { KeyInput } from "./bindings/KeyInput";
import type { LibraryChanged } from "./bindings/LibraryChanged";
import type { LibraryOverview } from "./bindings/LibraryOverview";
import type { OpenResult } from "./bindings/OpenResult";
import type { OutputStatus } from "./bindings/OutputStatus";
import type { PaneRect } from "./bindings/PaneRect";
import type { ParamValue } from "./bindings/ParamValue";
import type { PointerInput } from "./bindings/PointerInput";
import type { RecordingEvent } from "./bindings/RecordingEvent";
import type { Template } from "./bindings/Template";
import type { TemplateInfo } from "./bindings/TemplateInfo";
import type { ThumbnailRef } from "./bindings/ThumbnailRef";

export type ParamValues = Record<string, ParamValue>;

export type Unsubscribe = () => void;

/**
 * Output panes: 0 is the algorithm screen's, 1 a comparison's second pane.
 * Calls that act on an output take one; the default is 0.
 */
export type Slot = 0 | 1;

export interface OpenOptions {
  /** Which output pane to open it in. */
  slot?: Slot;
  /** Values to start with (coerced by the core; defaults for the rest). */
  values?: ParamValues;
  /**
   * The open algorithm's code changed: a shader keeps its clock and camera,
   * and keeps running if the new code does not compile.
   */
  rerun?: boolean;
}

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
  openAlgorithm(experiment: string, algorithm: string, options?: OpenOptions): Promise<OpenResult>;
  closeAlgorithm(slot?: Slot): Promise<void>;
  /** Where an output pane is on screen, or null when it is gone. */
  setPaneRect(rect: PaneRect | null, slot?: Slot): void;
  sendPointer(input: PointerInput, slot?: Slot): void;
  /** A key going down or up while an output pane has focus. */
  sendKey(input: KeyInput, slot?: Slot): void;
  /** Sends values; resolves with them coerced to the algorithm's params. */
  setParams(values: ParamValues, slot?: Slot): Promise<ParamValues>;
  setPaused(paused: boolean, slot?: Slot): Promise<void>;
  restart(slot?: Slot): Promise<void>;
  /**
   * Saves the current output frame as the open algorithm's thumbnail, or
   * `png` (a web sketch's frame, which only the interface can capture).
   */
  captureThumbnail(png?: Uint8Array): Promise<ThumbnailRef>;

  /**
   * Saves an edited file (one the manifest lists). The folder watcher then
   * reports the change like any other edit, which re-runs the algorithm.
   */
  saveSource(experiment: string, algorithm: string, file: string, content: string): Promise<void>;
  listTemplates(): Promise<TemplateInfo[]>;
  /**
   * Creates an experiment folder, in the gallery folder `folder` (an id)
   * when one is given; resolves with its id.
   */
  createExperiment(title: string, description: string, tags: string[], folder?: string): Promise<string>;
  /** Creates an algorithm from a template; resolves with its id. */
  createAlgorithm(experiment: string, title: string, template: Template): Promise<string>;

  /**
   * Gallery folders (`folders.toml`). `experiments` are ids in the order to
   * show them; each is taken out of any other folder, since an experiment
   * is in at most one. Nothing moves on disk.
   */
  createFolder(title: string, description: string, experiments: string[]): Promise<string>;
  /** Replaces a folder's title, description and experiments; its id stays. */
  updateFolder(id: string, title: string, description: string, experiments: string[]): Promise<void>;
  /** Removes a folder; its experiments show on their own again. */
  deleteFolder(id: string): Promise<void>;

  /** Saves the output (or `png`, from a web sketch) as a PNG; resolves with its path. */
  saveSnapshot(png?: Uint8Array): Promise<string>;
  startRecording(): Promise<void>;
  /** Resolves with the video's path once it is written. */
  stopRecording(): Promise<string>;
  /** Shows a snapshot or recording in Finder. */
  revealCapture(path: string): Promise<void>;
  /** Opens a web link (http, https) in the default browser. */
  openExternal(url: string): Promise<void>;
  /** URL of an image inside an experiment's folder, for its READMEs. */
  docsUrl(experiment: string, path: string): string;

  /** URL a web sketch's worker imports one of its files from. */
  webModuleUrl(experiment: string, algorithm: string, file: string): string;
  /** A web sketch's status, measured in its worker (sent on as `status`). */
  webStatus(status: OutputStatus): void;
  /** A line a web sketch logged (sent on as a `console` line). */
  webConsole(level: ConsoleLine["level"], text: string, slot?: Slot): void;

  onConsole(handler: (line: ConsoleLine) => void): Unsubscribe;
  onStatus(handler: (status: OutputStatus) => void): Unsubscribe;
  /** Files changed in the experiments folder (already rescanned). */
  onLibraryChanged(handler: (change: LibraryChanged) => void): Unsubscribe;
  onRecording(handler: (event: RecordingEvent) => void): Unsubscribe;
}

export type {
  AlgorithmDetail,
  ConsoleLine,
  ExperimentDetail,
  FolderSummary,
  KeyInput,
  LibraryChanged,
  LibraryOverview,
  OpenResult,
  OutputStatus,
  PaneRect,
  ParamValue,
  PointerInput,
  RecordingEvent,
  Template,
  TemplateInfo,
  ThumbnailRef,
};
