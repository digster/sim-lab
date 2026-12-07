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
      invoke("open_algorithm", {
        experiment,
        algorithm,
        values: options.values,
        rerun: options.rerun,
        slot: options.slot ?? 0,
      }),
    closeAlgorithm: (slot = 0) => invoke("close_algorithm", { slot }),
    setPaneRect: (rect, slot = 0) => send("pane_rect", { rect, slot }),
    sendPointer: (event, slot = 0) => send("pointer", { event, slot }),
    sendKey: (event, slot = 0) => send("key", { event, slot }),
    setParams: (values: ParamValues, slot = 0) => invoke("set_params", { values, slot }),
    setPaused: (paused, slot = 0) => invoke("set_paused", { paused, slot }),
    restart: (slot = 0) => invoke("restart", { slot }),
    // A PNG goes as the raw request body.
    captureThumbnail: (png) => (png ? invoke("capture_thumbnail", png) : invoke("capture_thumbnail")),
    saveSource: (experiment, algorithm, file, content) =>
      invoke("save_source", { experiment, algorithm, file, content }),
    listTemplates: () => invoke("list_templates"),
    createExperiment: (title, description, tags, folder) =>
      invoke("create_experiment", { title, description, tags, folder }),
    createAlgorithm: (experiment, title, template) =>
      invoke("create_algorithm", { experiment, title, template }),
    createFolder: (title, description, experiments) =>
      invoke("create_folder", { title, description, experiments }),
    updateFolder: (id, title, description, experiments) =>
      invoke("update_folder", { id, title, description, experiments }),
    deleteFolder: (id) => invoke("delete_folder", { id }),
    saveSnapshot: (png) => (png ? invoke("save_snapshot", png) : invoke("save_snapshot")),
    startRecording: () => invoke("start_recording"),
    stopRecording: () => invoke("stop_recording"),
    revealCapture: (path) => invoke("reveal_capture", { path }),
    openExternal: (url) => invoke("open_external", { url }),
    docsUrl: (experiment, path) =>
      `lab://localhost/docs/${encodeURIComponent(experiment)}/${path.split("/").map(encodeURIComponent).join("/")}`,
    webModuleUrl: (experiment, algorithm, file) =>
      `lab://localhost/web/${encodeURIComponent(experiment)}/${encodeURIComponent(algorithm)}/${file
        .split("/")
        .map(encodeURIComponent)
        .join("/")}`,
    webStatus: (status) => send("web_status", { status }),
    webConsole: (level, text, slot = 0) => send("web_console", { level, text, slot }),
    onConsole: (handler) => subscribe("console", handler),
    onStatus: (handler) => subscribe("status", handler),
    onLibraryChanged: (handler) => subscribe("library-changed", handler),
    onRecording: (handler) => subscribe("recording", handler),
  };
}
