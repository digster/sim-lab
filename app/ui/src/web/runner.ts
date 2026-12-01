// The interface side of a web sketch: one worker per run, bound to one
// <canvas> (a canvas hands over its drawing only once, so every restart
// gets a fresh canvas and a fresh runner).

import type { KeyInput, ParamValues, PointerInput } from "../core/api";
import type { FromWorker, LogLevel, ToWorker } from "./protocol";

export interface RunnerEvents {
  ready(): void;
  log(level: LogLevel, text: string): void;
  error(message: string): void;
  stats(fps: number, frameMs: number, paused: boolean): void;
}

export class WebRunner {
  private readonly worker: Worker;
  private captures = new Map<number, { resolve(png: Uint8Array): void; reject(error: Error): void }>();
  private nextCapture = 0;

  constructor(
    canvas: HTMLCanvasElement,
    entry: string,
    size: { width: number; height: number; pixelRatio: number },
    params: ParamValues,
    private readonly events: RunnerEvents,
  ) {
    this.worker = new Worker(new URL("./sketch-worker.ts", import.meta.url), { type: "module" });
    this.worker.onmessage = ({ data }: MessageEvent<FromWorker>) => this.receive(data);
    // A worker that fails to load at all (not the sketch: the runtime).
    this.worker.onerror = (event) => events.error(event.message || "the sketch worker could not start");
    const offscreen = canvas.transferControlToOffscreen();
    this.send({ type: "start", entry, canvas: offscreen, ...size, params }, [offscreen]);
  }

  private send(message: ToWorker, transfer: Transferable[] = []) {
    this.worker.postMessage(message, transfer);
  }

  private receive(message: FromWorker) {
    switch (message.type) {
      case "ready":
        this.events.ready();
        break;
      case "log":
        this.events.log(message.level, message.text);
        break;
      case "error":
        this.events.error(message.message);
        break;
      case "stats":
        this.events.stats(message.fps, message.frameMs, message.paused);
        break;
      case "captured": {
        const pending = this.captures.get(message.id);
        this.captures.delete(message.id);
        if (message.png) pending?.resolve(new Uint8Array(message.png));
        else pending?.reject(new Error(message.error ?? "capture failed"));
        break;
      }
    }
  }

  setParams(values: ParamValues) {
    this.send({ type: "params", values });
  }

  pointer(input: PointerInput) {
    this.send({ type: "pointer", input });
  }

  key(input: KeyInput) {
    this.send({ type: "key", input });
  }

  pause(paused: boolean) {
    this.send({ type: "pause", paused });
  }

  resize(width: number, height: number, pixelRatio: number) {
    this.send({ type: "resize", width, height, pixelRatio });
  }

  /** The canvas as PNG bytes. */
  capture(): Promise<Uint8Array> {
    const id = this.nextCapture++;
    return new Promise((resolve, reject) => {
      this.captures.set(id, { resolve, reject });
      this.send({ type: "capture", id });
    });
  }

  stop() {
    this.worker.terminate();
    for (const pending of this.captures.values()) pending.reject(new Error("the sketch stopped"));
    this.captures.clear();
  }
}
