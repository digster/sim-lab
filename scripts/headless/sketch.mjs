// Runs a web sketch in the app's own worker (src/web/sketch-worker.ts, served
// by the Vite dev server on :5173) in Chromium, with its files from
// serve_lab.mjs on :5180, then captures the canvas.
// usage: node sketch.mjs <exp>/<alg> <out.png> [seconds=4] [WxH=1280x800] [params-json] [drag x0,y0,x1,y1]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
// The interface's Playwright (app/ui's dev dependency).
const require = createRequire(new URL("../../app/ui/package.json", import.meta.url));
const { chromium } = require("@playwright/test");

const [id, out, seconds = "4", size = "1280x800", paramsJson = "{}", drag] = process.argv.slice(2);
const [exp, alg] = id.split("/");
const repo = fileURLToPath(new URL("../..", import.meta.url));
const manifest = JSON.parse(
  execFileSync("python3", ["-c", "import tomllib,json,sys; print(json.dumps(tomllib.load(open(sys.argv[1],'rb'))))", path.join(repo, "experiments", exp, alg, "algorithm.toml")]),
);
const entry = manifest.files.find((f) => !f.startsWith("../shared/") && /\.(m?js|m?ts)$/.test(f) && !f.endsWith(".d.ts"));
const params = Object.fromEntries((manifest.params ?? []).map((p) => [p.name, p.default]));
Object.assign(params, JSON.parse(paramsJson));
const [width, height] = size.split("x").map(Number);

// The same browser as the end-to-end tests: installed Chrome, or SIMLAB_E2E_CHROMIUM.
const chromiumPath = process.env.SIMLAB_E2E_CHROMIUM;
const browser = await chromium.launch(chromiumPath ? { executablePath: chromiumPath } : { channel: "chrome" });
const page = await browser.newPage();
await page.goto("http://localhost:5173/");
const result = await page.evaluate(
  async ({ entry, width, height, params, seconds, drag }) => {
    const canvas = document.createElement("canvas").transferControlToOffscreen();
    const worker = new Worker("/src/web/sketch-worker.ts", { type: "module" });
    const logs = [];
    let error = null;
    let stats = null;
    let ready = false;
    const captured = new Promise((resolve) => {
      worker.onmessage = ({ data }) => {
        if (data.type === "log") logs.push(`${data.level}: ${data.text}`);
        else if (data.type === "error") error = data.message;
        else if (data.type === "stats") stats = data;
        else if (data.type === "ready") ready = true;
        else if (data.type === "captured") resolve(data);
      };
    });
    worker.postMessage({ type: "start", entry, canvas, width, height, pixelRatio: 2, params }, [canvas]);
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
    worker.postMessage({ type: "capture", id: 1 });
    const shot = await Promise.race([captured, sleep(5000).then(() => ({}))]);
    worker.terminate();
    const bytes = shot.png ? Array.from(new Uint8Array(shot.png)) : null;
    return { logs, error, stats, ready, bytes, captureError: shot.error };
  },
  { entry: `http://localhost:5180/web/${exp}/${alg}/${entry}`, width, height, params, seconds: Number(seconds), drag },
);
await browser.close();
console.log(JSON.stringify({ ready: result.ready, error: result.error, stats: result.stats, captureError: result.captureError }));
for (const line of result.logs.slice(-12)) console.log("  " + line);
if (result.bytes) {
  fs.writeFileSync(out, Buffer.from(result.bytes));
  console.log("wrote", out);
}
