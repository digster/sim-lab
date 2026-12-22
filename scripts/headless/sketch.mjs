// Runs a web sketch in the app's own worker (src/web/sketch-worker.ts, served
// by the Vite dev server on :5173) in Chromium, with its files from
// serve_lab.mjs on :5180, then captures the canvas.
//
// usage: node sketch.mjs <exp>/<alg> <out.png> [seconds=4] [WxH=1280x800] [params-json] [drag x0,y0,x1,y1]
//                        [--keys Code@t0-t1,Code@t,...] [--shots t1,t2,...] [--ratio 2]
//
// --keys holds each physical key (the `code` the app sends: KeyW, ArrowLeft,
//   Space, Digit2) from t0 to t1 seconds after the sketch starts, or taps it
//   at t (down, then up 50 ms later). Keys go to the worker as the app sends
//   them, so `lab.keys` and the sketch's `key` callback both see them.
// --shots also captures the canvas at these times (seconds after the start),
//   written beside <out.png> as <out>-<t>s.png.
// --ratio sets the device pixels per CSS pixel (default 2). WebGL sketches
//   run on a software GPU in a container: "640x400 --ratio 1" shows the same
//   layout as 1280x800 at 2 with a quarter of the pixels to fill.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
// The interface's Playwright (app/ui's dev dependency).
const require = createRequire(new URL("../../app/ui/package.json", import.meta.url));
const { chromium } = require("@playwright/test");

// Options first (anywhere on the line), then the positional arguments.
const argv = process.argv.slice(2);
const options = {};
for (let i = 0; i < argv.length; i++) {
  if (["--keys", "--shots", "--ratio"].includes(argv[i])) {
    options[argv[i].slice(2)] = argv[i + 1] ?? "";
    argv.splice(i, 2);
    i--;
  }
}
const [id, out, seconds = "4", size = "1280x800", paramsJson = "{}", drag] = argv;
const [exp, alg] = id.split("/");
const repo = fileURLToPath(new URL("../..", import.meta.url));
const manifest = JSON.parse(
  execFileSync("python3", ["-c", "import tomllib,json,sys; print(json.dumps(tomllib.load(open(sys.argv[1],'rb'))))", path.join(repo, "experiments", exp, alg, "algorithm.toml")]),
);
const entry = manifest.files.find((f) => !f.startsWith("../shared/") && /\.(m?js|m?ts)$/.test(f) && !f.endsWith(".d.ts"));
const params = Object.fromEntries((manifest.params ?? []).map((p) => [p.name, p.default]));
Object.assign(params, JSON.parse(paramsJson));
const [width, height] = size.split("x").map(Number);

/** The `key` the app would send with a physical key's `code`. */
function keyName(code) {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (code === "Space") return " ";
  return code;
}

/** Key events, in seconds after the start: "KeyW@0.5-3" holds W, "Space@4" taps Space. */
const keyEvents = [];
for (const item of (options.keys ?? "").split(",").filter(Boolean)) {
  const match = /^([A-Za-z0-9]+)@([0-9.]+)(?:-([0-9.]+))?$/.exec(item.trim());
  if (!match) throw new Error(`--keys: cannot read "${item}" (expected Code@t0-t1 or Code@t)`);
  const [, code, from, to] = match;
  const start = Number(from);
  const end = to === undefined ? start + 0.05 : Number(to);
  const input = { key: keyName(code), code, repeat: false, shift: false, ctrl: false, alt: false, meta: false };
  keyEvents.push({ t: start, input: { ...input, kind: "down" } }, { t: end, input: { ...input, kind: "up" } });
}
const shots = (options.shots ?? "").split(",").filter(Boolean).map(Number);

// The same browser as the end-to-end tests: installed Chrome, or SIMLAB_E2E_CHROMIUM.
const chromiumPath = process.env.SIMLAB_E2E_CHROMIUM;
const browser = await chromium.launch(chromiumPath ? { executablePath: chromiumPath } : { channel: "chrome" });
const page = await browser.newPage();
await page.goto("http://localhost:5173/");
const result = await page.evaluate(
  async ({ entry, width, height, pixelRatio, params, seconds, drag, keyEvents, shots }) => {
    // The canvas has to be on the page: Chrome stops the frames of one that is not after half a minute.
    const shown = document.createElement("canvas");
    shown.style.cssText = "position: fixed; inset: 0; z-index: 9999";
    document.body.append(shown);
    const canvas = shown.transferControlToOffscreen();
    const worker = new Worker("/src/web/sketch-worker.ts", { type: "module" });
    const logs = [];
    let error = null;
    let stats = null;
    let ready = false;
    // Captures in flight, by request id.
    const pending = new Map();
    worker.onmessage = ({ data }) => {
      if (data.type === "log") logs.push(`${data.level}: ${data.text}`);
      else if (data.type === "error") error = data.message;
      else if (data.type === "stats") stats = data;
      else if (data.type === "ready") ready = true;
      else if (data.type === "captured") pending.get(data.id)?.(data);
    };
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    let nextId = 1;
    const capture = async () => {
      const id = nextId++;
      const done = new Promise((resolve) => pending.set(id, resolve));
      worker.postMessage({ type: "capture", id });
      const shot = await Promise.race([done, sleep(5000).then(() => ({}))]);
      return { bytes: shot.png ? Array.from(new Uint8Array(shot.png)) : null, error: shot.error };
    };
    worker.postMessage({ type: "start", entry, canvas, width, height, pixelRatio, params }, [canvas]);
    const started = performance.now();
    // Keys and extra shots run on their own clock, from the start.
    for (const e of keyEvents) setTimeout(() => worker.postMessage({ type: "key", input: e.input }), e.t * 1000);
    const shotResults = shots.map(
      (t) => new Promise((resolve) => setTimeout(() => capture().then((s) => resolve({ t, ...s })), t * 1000)),
    );
    if (drag) {
      const [x0, y0, x1, y1] = drag.split(",").map(Number);
      await sleep(600);
      const send = (kind, x, y) => worker.postMessage({ type: "pointer", input: { kind, x, y, buttons: kind === "up" ? 0 : 1 } });
      send("down", x0, y0);
      for (let i = 1; i <= 30; i++) {
        send("move", x0 + ((x1 - x0) * i) / 30, y0 + ((y1 - y0) * i) / 30);
        await sleep(20);
      }
      send("up", x1, y1);
    }
    await sleep(seconds * 1000);
    const extra = await Promise.all(shotResults);
    const final = await capture();
    const elapsed = (performance.now() - started) / 1000;
    worker.terminate();
    return { logs, error, stats, ready, final, extra, elapsed };
  },
  {
    entry: `http://localhost:5180/web/${exp}/${alg}/${entry}`,
    width,
    height,
    pixelRatio: Number(options.ratio ?? 2),
    params,
    seconds: Number(seconds),
    drag,
    keyEvents,
    shots,
  },
);
await browser.close();
console.log(
  JSON.stringify({ ready: result.ready, error: result.error, stats: result.stats, captureError: result.final.error, seconds: Number(result.elapsed.toFixed(2)) }),
);
for (const line of result.logs.slice(-12)) console.log("  " + line);
const stem = out.replace(/\.png$/, "");
for (const shot of result.extra) {
  if (!shot.bytes) {
    console.log(`no capture at ${shot.t} s: ${shot.error ?? "timed out"}`);
    continue;
  }
  const file = `${stem}-${shot.t}s.png`;
  fs.writeFileSync(file, Buffer.from(shot.bytes));
  console.log("wrote", file);
}
if (result.final.bytes) {
  fs.writeFileSync(out, Buffer.from(result.final.bytes));
  console.log("wrote", out);
}
