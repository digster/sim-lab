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
    openAlgorithm: (experiment, algorithm) => invoke("open_algorithm", { experiment, algorithm }),
    closeAlgorithm: () => invoke("close_algorithm"),
    setPaneRect: (rect) => send("pane_rect", { rect }),
    sendPointer: (event) => send("pointer", { event }),
    setParams: (values: ParamValues) => invoke("set_params", { values }),
    setPaused: (paused) => invoke("set_paused", { paused }),
    restart: () => invoke("restart"),
    captureThumbnail: () => invoke("capture_thumbnail"),
    onConsole: (handler) => subscribe("console", handler),
    onStatus: (handler) => subscribe("status", handler),
  };
}
