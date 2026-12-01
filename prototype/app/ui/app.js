// P0 interface logic: report where the output pane is, forward pointer input
// over it, switch the source, and show a status readout.
// Plain script (no bundler); Tauri's API is on window.__TAURI__ because
// tauri.conf.json sets withGlobalTauri.

const { invoke } = window.__TAURI__.core;

const pane = document.getElementById("pane");
const consoleEl = document.getElementById("console");
const codeEl = document.getElementById("code");
const codeTab = document.getElementById("code-tab");

const CODE = {
  shader: {
    file: "compositor.wgsl",
    text: `// Drawn by the app itself, on the native Metal layer.
fn height(p: vec2<f32>, t: f32) -> f32 {
    var h = 0.0;
    var dir = vec2<f32>(1.0, 0.3);
    var freq = 3.0;
    var amp = 0.5;
    for (var k = 0; k < 6; k++) {
        let d = normalize(dir);
        h += amp * sin(dot(d, p) * freq + t * (1.2 + 0.35 * f32(k)));
        dir = vec2<f32>(dir.x * 0.8 - dir.y * 0.6,
                        dir.x * 0.6 + dir.y * 0.8);
        freq *= 1.55;
        amp *= 0.55;
    }
    return h;
}`,
  },
  process: {
    file: "renderer.wgsl (p0-renderer)",
    text: `// Drawn by a separate process into a shared IOSurface.
let inside = smoothstep(0.9, 1.1, field);
let glow = clamp(field * 0.25, 0.0, 1.0);
var col = mix(vec3<f32>(0.06, 0.03, 0.08),
              vec3<f32>(1.0, 0.45, 0.1), glow);
col = mix(col, vec3<f32>(1.0, 0.85, 0.5), inside);`,
  },
};

// ------------------------------------------------------------ pane rect --

let lastRect = "";

/** Sends the pane's rectangle (CSS px == AppKit points) when it changes. */
function reportRect() {
  const r = pane.getBoundingClientRect();
  const rect = {
    x: r.left,
    y: r.top,
    width: r.width,
    height: r.height,
    scale: window.devicePixelRatio,
  };
  const key = JSON.stringify(rect);
  if (key === lastRect) return;
  lastRect = key;
  invoke("pane_rect", { rect }).catch((err) => console.error("pane_rect", err));
}

// Size changes of the pane itself, and layout changes around it that move it.
new ResizeObserver(reportRect).observe(pane);
new ResizeObserver(reportRect).observe(document.body);
window.addEventListener("resize", reportRect);
// devicePixelRatio changes when the window moves between displays.
matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener("change", reportRect);

// -------------------------------------------------------------- pointer --

function sendPointer(kind, event) {
  const r = pane.getBoundingClientRect();
  invoke("pointer", {
    event: {
      kind,
      x: event.clientX - r.left,
      y: event.clientY - r.top,
      buttons: event.buttons,
    },
  }).catch((err) => console.error("pointer", err));
}

pane.addEventListener("pointerdown", (e) => {
  pane.setPointerCapture(e.pointerId);
  sendPointer("down", e);
});
pane.addEventListener("pointermove", (e) => sendPointer("move", e));
pane.addEventListener("pointerup", (e) => sendPointer("up", e));
pane.addEventListener("pointerleave", (e) => sendPointer("leave", e));

// --------------------------------------------------------------- source --

const sourceButtons = document.querySelectorAll("[data-source]");

function selectSource(source) {
  for (const btn of sourceButtons) {
    btn.setAttribute("aria-checked", String(btn.dataset.source === source));
  }
  codeTab.textContent = CODE[source].file;
  codeEl.textContent = CODE[source].text;
  invoke("set_source", { source }).catch((err) => console.error("set_source", err));
}

for (const btn of sourceButtons) {
  btn.addEventListener("click", () => selectSource(btn.dataset.source));
}

// --------------------------------------------------------------- status --

let lastFrames = 0;
let lastAt = performance.now();

async function refreshStatus() {
  try {
    const s = await invoke("status");
    const now = performance.now();
    const fps = ((s.frames - lastFrames) * 1000) / (now - lastAt);
    lastFrames = s.frames;
    lastAt = now;
    const px = (size) => (size ? `${size[0]}×${size[1]}` : "–");
    const ack = s.lastAck
      ? `${s.lastAck.kind} at (${s.lastAck.x.toFixed(0)}, ${s.lastAck.y.toFixed(0)})`
      : "none yet";
    consoleEl.textContent = [
      `compositor  ${fps.toFixed(0)} fps · source ${s.source} · pane ${px(s.panePixels)} px`,
      `renderer    pid ${s.childPid ?? "–"} · ${s.childAlive ? "running" : "stopped"} · surface ${px(
        s.surfacePixels,
      )} (generation ${s.surfaceGeneration ?? "–"}) · ${s.childFrames} frames`,
      `input       ${s.pointerAcks} events acknowledged by the renderer · last ${ack}`,
    ].join("\n");
  } catch (err) {
    consoleEl.textContent = `status unavailable: ${err}`;
  }
}

setInterval(refreshStatus, 500);

// ---------------------------------------------------------------- start --

selectSource("shader");
reportRect();
invoke("ui_report", {
  report: {
    paneBackground: getComputedStyle(pane).backgroundColor,
    bodyBackground: getComputedStyle(document.body).backgroundColor,
    viewport: [window.innerWidth, window.innerHeight],
  },
}).catch((err) => console.error("ui_report", err));
