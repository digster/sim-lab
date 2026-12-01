// The desktop app's core, reached through Tauri commands and events.

import { invoke } from "@tauri-apps/api/core";
import { type EventCallback, listen } from "@tauri-apps/api/event";
import type { CoreApi, ParamValues, Unsubscribe } from "./api";

/** Subscribes synchronously; the listener attaches when Tauri resolves it. */
function subscribe<T>(event: string, handler: (payload: T) => void): Unsubscribe {
  let unlisten: (() => void) | undefined;
  let cancelled = false;
  const callback: EventCallback<T> = (e) => handler(e.payload);
  void listen<T>(event, callback).then((fn) => {
    if (cancelled) fn();
    else unlisten = fn;
  });
  return () => {
    cancelled = true;
    unlisten?.();
  };
}

/** Fire-and-forget commands still surface failures in the dev console. */
function send(command: string, args?: Record<string, unknown>): void {
  invoke(command, args).catch((error: unknown) => console.error(command, error));
}

export function createTauriCore(): CoreApi {
  return {
    native: true,
    listExperiments: () => invoke("list_experiments"),
    rescan: () => invoke("rescan"),
    getExperiment: (id) => invoke("get_experiment", { id }),
    getAlgorithm: (experiment, algorithm) => invoke("get_algorithm", { experiment, algorithm }),
    thumbnailUrl: (experiment, thumbnail) =>
      `lab://localhost/thumbnail/${encodeURIComponent(experiment)}/${encodeURIComponent(
        thumbnail.algorithmId,
      )}?v=${encodeURIComponent(thumbnail.version)}`,
    openAlgorithm: (experiment, algorithm, options = {}) =>
      invoke("open_algorithm", { experiment, algorithm, values: options.values, rerun: options.rerun }),
    closeAlgorithm: () => invoke("close_algorithm"),
    setPaneRect: (rect) => send("pane_rect", { rect }),
    sendPointer: (event) => send("pointer", { event }),
    setParams: (values: ParamValues) => invoke("set_params", { values }),
    setPaused: (paused) => invoke("set_paused", { paused }),
    restart: () => invoke("restart"),
    // A PNG goes as the raw request body.
    captureThumbnail: (png) => (png ? invoke("capture_thumbnail", png) : invoke("capture_thumbnail")),
    saveSource: (experiment, algorithm, file, content) =>
      invoke("save_source", { experiment, algorithm, file, content }),
    listTemplates: () => invoke("list_templates"),
    createExperiment: (title, description, tags) => invoke("create_experiment", { title, description, tags }),
    createAlgorithm: (experiment, title, template) =>
      invoke("create_algorithm", { experiment, title, template }),
    saveSnapshot: (png) => (png ? invoke("save_snapshot", png) : invoke("save_snapshot")),
    startRecording: () => invoke("start_recording"),
    stopRecording: () => invoke("stop_recording"),
    revealCapture: (path) => invoke("reveal_capture", { path }),
    webModuleUrl: (experiment, algorithm, file) =>
      `lab://localhost/web/${encodeURIComponent(experiment)}/${encodeURIComponent(algorithm)}/${file
        .split("/")
        .map(encodeURIComponent)
        .join("/")}`,
    webStatus: (status) => send("web_status", { status }),
    webConsole: (level, text) => send("web_console", { level, text }),
    onConsole: (handler) => subscribe("console", handler),
    onStatus: (handler) => subscribe("status", handler),
    onLibraryChanged: (handler) => subscribe("library-changed", handler),
    onRecording: (handler) => subscribe("recording", handler),
  };
}
