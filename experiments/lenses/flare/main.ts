/// <reference path="../../../sdk/web/simlab.d.ts" />
// Lens Flare (after Hullin, Eisemann, Seidel and Lee, 2011): for every pair
// of glass surfaces that light can bounce between, a sheet of parallel rays
// is sent through the lens on the GPU, twice reflected, and drawn where it
// lands on the film. Where the sheet is squeezed it is bright; where it
// missed a rim or the iris it is cut off, which is why ghosts have the
// iris's shape. Move the pointer to move the light.

import { C, num, type Params, Plane, Ui } from "../shared/kit.ts";
import { ideal, index, irisFor, land, LENSES, type P3, sag, sharpest, type Surface, vertices } from "../shared/lens.ts";
import { View3 } from "../shared/view3.ts";
import { bounce, brightness, type Ghost, ghosts, window } from "./ghosts.ts";

const GRID = 40;
const WAVES: [number, [number, number, number]][] = [[0.62, [1, 0.12, 0.03]], [0.545, [0.12, 1, 0.12]], [0.46, [0.05, 0.12, 1]]];

const VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 position; // the sheet, −1..1
uniform vec4 surface[16]; // radius, where its vertex is, index behind it, half its width (0: the iris)
uniform int count;
uniform int far;
uniform int near;
uniform vec3 light;   // the way the light travels
uniform vec4 sheet;   // the part of the front glass it covers: middle, half-sizes
uniform float entrance;
uniform float iris;
uniform float film;   // from the front surface
uniform float wave;
uniform float coat;
uniform vec2 toClip;  // mm on the film to clip space
out vec2 vIris;
out vec2 vSheet;
out float vRim;
out float vStrength;

float reflectance(float n1, float n2, float c1) {
    float s = sqrt(max(1.0 - c1 * c1, 0.0)) * n1;
    float c2 = sqrt(max(1.0 - s * s / (n2 * n2), 0.0));
    if (coat <= 0.0) {
        float a = (n1 * c1 - n2 * c2) / (n1 * c1 + n2 * c2);
        float b = (n2 * c1 - n1 * c2) / (n2 * c1 + n1 * c2);
        return 0.5 * (a * a + b * b);
    }
    float cc = sqrt(max(1.0 - s * s / (coat * coat), 0.0));
    float phase = cos(3.14159265 * 0.55 * cc / wave);
    float s1 = (n1 * c1 - coat * cc) / (n1 * c1 + coat * cc), s2 = (coat * cc - n2 * c2) / (coat * cc + n2 * c2);
    float p1 = (coat * c1 - n1 * cc) / (coat * c1 + n1 * cc), p2 = (n2 * cc - coat * c2) / (n2 * cc + coat * c2);
    return 0.5 * ((s1 * s1 + s2 * s2 + 2.0 * s1 * s2 * phase) / (1.0 + s1 * s1 * s2 * s2 + 2.0 * s1 * s2 * phase)
                + (p1 * p1 + p2 * p2 + 2.0 * p1 * p2 * phase) / (1.0 + p1 * p1 * p2 * p2 + 2.0 * p1 * p2 * phase));
}

void main() {
    vSheet = sheet.xy + position.xy * sheet.zw;
    vec3 d = light;
    vec3 o = vec3(vSheet, entrance);
    o -= d * ((entrance + 40.0) / d.z);
    vIris = vec2(0.0);
    vRim = 0.0;
    vStrength = 1.0;
    int steps = (far + 1) + (far - near) + (count - 1 - near);
    for (int k = 0; k < steps; k++) {
        int i = k <= far ? k : k <= 2 * far - near ? 2 * far - k : k - 2 * (far - near);
        vec4 f = surface[i];
        vec3 n = vec3(0.0, 0.0, -1.0);
        float t;
        if (f.x == 0.0) {
            t = (f.y - o.z) / d.z;
        } else {
            vec3 c = vec3(o.xy, o.z - f.y - f.x);
            float b = dot(c, d);
            float q = b * b - dot(c, c) + f.x * f.x;
            // Missing the sphere altogether: carry on from where it came nearest, past the rim.
            q = max(q, 0.0);
            t = (d.z > 0.0) == (f.x > 0.0) ? -b - sqrt(q) : -b + sqrt(q);
            n = (c + d * t) / f.x;
        }
        o += d * t;
        if (f.w == 0.0) {
            // Bouncing light can cross the iris three times; the widest crossing is the one that is cut.
            if (dot(o.xy, o.xy) >= dot(vIris, vIris) * iris * iris) vIris = o.xy / iris;
        } else {
            vRim = max(vRim, length(o.xy) / f.w);
        }
        float front = i == 0 ? 1.0 : surface[i - 1].z;
        float n1 = d.z > 0.0 ? front : f.z;
        float n2 = d.z > 0.0 ? f.z : front;
        if (dot(n, d) > 0.0) n = -n;
        if (k == far || k == 2 * far - near) {
            vStrength *= reflectance(n1, n2, -dot(n, d));
            d = reflect(d, n);
        } else if (abs(n1 - n2) > 1e-6) {
            vec3 r = refract(d, n, n1 / n2);
            if (dot(r, r) < 0.5) vRim = max(vRim, 1.05); else d = normalize(r);
        }
        // Thrown so far sideways that it will never reach the film.
        if (abs(d.z) < 0.08) { vRim = 9.0; break; }
    }
    vec2 at = o.xy + d.xy * ((film - o.z) / max(d.z, 0.08));
    // The film's picture is upside down; show it the right way up.
    gl_Position = vec4(-at * toClip, 0.0, 1.0);
}`;

const FS = `#version 300 es
precision highp float;
in vec2 vIris;
in vec2 vSheet;
in float vRim;
in float vStrength;
uniform vec3 colour;
uniform int blades;
uniform float pixels; // square millimetres of film to a pixel
out vec4 fragColour;
void main() {
    // Derivatives first: they need every pixel of a triangle to get here.
    float soft = max(length(fwidth(vIris)), 1e-4);
    vec2 a = dFdx(vSheet);
    vec2 b = dFdy(vSheet);
    if (vRim > 1.0) discard;
    float r = length(vIris);
    if (r > 1.2) discard;
    if (blades >= 3) {
        float sector = 6.2831853 / float(blades);
        float turn = mod(atan(vIris.y, vIris.x) + 0.35, sector) - 0.5 * sector;
        r = r * cos(turn) / cos(0.5 * sector);
    }
    float open = 1.0 - smoothstep(1.0 - soft, 1.0 + soft, r);
    open *= 1.0 - smoothstep(0.97, 1.0, vRim);
    // How much of the sheet this pixel collects: its area on the sheet over its area on the film.
    float squeeze = abs(a.x * b.y - a.y * b.x) / pixels;
    fragColour = vec4(colour * open * vStrength * min(squeeze, 400.0), 1.0);
}`;

const FULL_VS = `#version 300 es
layout(location = 0) in vec3 position;
out vec2 uv;
void main() { uv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const IMAGE_FS = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D ghosts;
uniform vec2 size;      // the pane, in millimetres of film
uniform vec2 sun;       // the light's own image, on the upright film (mm)
uniform float exposure;
uniform float star;
uniform int blades;
uniform float opening;  // the pupil's radius over the focal length
out vec4 fragColour;
// The iris's diffraction pattern: the squared Fourier transform of a polygon,
// in closed form, an edge at a time.
float spread(vec2 k) {
    float kk = max(dot(k, k), 1e-6);
    int n = blades < 3 ? 24 : blades;
    vec2 sum = vec2(0.0);
    float step = 6.2831853 / float(n);
    for (int i = 0; i < n; i++) {
        float a = float(i) * step - 0.35;
        vec2 p = vec2(cos(a), sin(a));
        vec2 q = vec2(cos(a + step), sin(a + step));
        vec2 e = q - p;
        float h = 0.5 * dot(k, e);
        float s = abs(h) < 1e-3 ? 1.0 : sin(h) / h;
        float phase = 0.5 * dot(k, p + q);
        sum += (k.x * e.y - k.y * e.x) * s * vec2(cos(phase), sin(phase));
    }
    return dot(sum, sum) / (kk * kk);
}
float hill(vec2 p, float s) { return 0.5 * sin(p.x * 0.21 * s + s) + 0.3 * sin(p.x * 0.53 * s + 2.0 * s) + 0.12 * sin(p.x * 1.7 * s); }
void main() {
    vec2 p = (uv - 0.5) * size;
    // An evening for the light to be in.
    vec3 c = mix(vec3(0.05, 0.035, 0.05), vec3(0.008, 0.012, 0.03), smoothstep(-8.0, 10.0, p.y));
    c = mix(c, vec3(0.006, 0.008, 0.014), smoothstep(0.12, -0.12, p.y + 6.2 - hill(p, 1.0)));
    c = mix(c, vec3(0.002, 0.003, 0.006), smoothstep(0.08, -0.08, p.y + 8.6 - hill(p, 1.7)));
    vec2 q = p - sun;
    float r = length(q);
    c += vec3(1.0, 0.93, 0.8) * (6.0 * smoothstep(0.34, 0.22, r) + 0.05 / (0.25 + r * r) + 0.0035);
    if (star > 0.0 && r < 16.0) {
        vec3 rays = vec3(0.0);
        for (int i = 0; i < 9; i++) {
            float w = 0.42 + 0.03 * float(i);
            vec3 tint = max(vec3(1.0 - 9.0 * abs(w - 0.62), 1.0 - 9.0 * abs(w - 0.54), 1.0 - 9.0 * abs(w - 0.45)), 0.0);
            // The real pattern is thousandths of a millimetre across; this one is drawn 60 times larger.
            rays += tint * spread(q * 6.2831853 * opening / (w * 1e-3) / 60.0);
        }
        c += rays * star * 14.0;
    }
    c += texture(ghosts, uv).rgb;
    c *= exp2(exposure);
    c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
    fragColour = vec4(pow(c, vec3(1.0 / 2.2)), 1.0);
}`;

let view: View3;
let ghostProgram: WebGLProgram;
let imageProgram: WebGLProgram;
let sheet: { vao: WebGLVertexArrayObject; count: number };
let full: WebGLVertexArrayObject;
let target: { w: number; h: number; texture: WebGLTexture; buffer: WebGLFramebuffer } | null = null;
let sun: [number, number] = [-0.16, 0.13];
let held = false;
let list: Ghost[] = [];
let named = "";

export function setup(lab: Lab): void {
  view = new View3(lab, { target: [0, 0, 0], distance: 1, yaw: 0, pitch: 0 });
  const gl = view.gl;
  if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) throw new Error("This GPU cannot draw into half-float textures");
  ghostProgram = view.program(VS, FS);
  imageProgram = view.program(FULL_VS, IMAGE_FS);
  // The sheet as corners shared between its squares: each corner's ray is traced once.
  const points: number[] = [];
  const corners: number[] = [];
  for (let j = 0; j <= GRID; j++) {
    for (let i = 0; i <= GRID; i++) {
      points.push((2 * i) / GRID - 1, (2 * j) / GRID - 1, 0);
      const k = j * (GRID + 1) + i;
      if (i < GRID && j < GRID) corners.push(k, k + 1, k + GRID + 1, k + 1, k + GRID + 2, k + GRID + 1);
    }
  }
  const make = (data: number[], indices?: number[]): WebGLVertexArrayObject => {
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    if (indices) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
    }
    gl.bindVertexArray(null);
    return vao;
  };
  sheet = { vao: make(points, corners), count: corners.length };
  full = make([-1, -1, 0, 3, -1, 0, -1, 3, 0]);
}

function ensureTarget(w: number, h: number): WebGLFramebuffer {
  const gl = view.gl;
  if (target && target.w === w && target.h === h) return target.buffer;
  if (target) {
    gl.deleteTexture(target.texture);
    gl.deleteFramebuffer(target.buffer);
  }
  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const buffer = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  target = { w, h, texture, buffer };
  return buffer;
}

export function draw(lab: Lab): void {
  const params = lab.params as Params;
  const lens = LENSES[String(params.lens)] ?? LENSES["Double Gauss"]!;
  if (named !== String(params.lens)) {
    named = String(params.lens);
    list = ghosts(lens);
  }
  if (!held) {
    // Untouched, the light drifts across the picture.
    const t = lab.time * 0.22;
    sun = [0.24 * Math.sin(t - 0.9), 0.13 + 0.06 * Math.cos(t * 1.7)];
  }
  const p = ideal(lens);
  const iris = irisFor(lens, num(params, "fNumber", 4));
  const film = sharpest(lens, iris);
  const z = vertices(lens);
  const wide = lab.width / lab.height;
  const tall = 24; // the film's height (mm)
  // The light is at a place in the upright picture; it travels away from there.
  const tx = sun[0] * tall * 2;
  const ty = sun[1] * tall * 2;
  const l = Math.hypot(tx, ty, p.focal);
  const light: P3 = [-tx / l, -ty / l, p.focal / l];
  const coat = String(params.coating) === "None" ? 0 : 1.38;
  const only = Math.round(num(params, "only", 0));
  // Only the brightest are worth drawing; most are spread too thin to see.
  const ranked = list.map((g) => ({ g, b: brightness(lens, g, light, iris, film, coat) })).sort((a, b) => b.b - a.b).map((q) => q.g);
  const most = Math.round(num(params, "most", 16));
  const shown = only > 0 ? [ranked[(only - 1) % ranked.length]!] : ranked.slice(0, most);

  const windows = shown.map((g) => window(lens, g, light, iris, coat));

  const gl = view.gl;
  // The ghosts are drawn at a pixel per CSS pixel: they overlap many times over, and have no finer detail.
  let w = Math.round(lab.width / lab.pixelRatio);
  let h = Math.round(lab.height / lab.pixelRatio);
  gl.bindFramebuffer(gl.FRAMEBUFFER, ensureTarget(w, h));
  gl.viewport(0, 0, w, h);
  gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.disable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);
  gl.useProgram(ghostProgram);
  const U = (name: string): WebGLUniformLocation | null => view.uniform(ghostProgram, name);
  gl.uniform1i(U("count"), lens.length);
  gl.uniform3fv(U("light"), light);
  gl.uniform1f(U("entrance"), 0);
  gl.uniform1f(U("iris"), iris);
  gl.uniform1f(U("film"), z[z.length - 1]! + film);
  gl.uniform1f(U("coat"), coat);
  gl.uniform2f(U("toClip"), 2 / (tall * wide), 2 / tall);
  gl.uniform1i(U("blades"), Math.round(num(params, "blades", 7)));
  gl.uniform1f(U("pixels"), (tall / h) ** 2);
  gl.bindVertexArray(sheet.vao);
  const strength = num(params, "strength", 1) * 130;
  for (const [wave, tint] of WAVES) {
    gl.uniform1f(U("wave"), wave);
    const table = new Float32Array(64);
    lens.forEach((f, i) => table.set([f.r, z[i]!, index(f.n, f.V, wave), f.stop ? 0 : f.d / 2], i * 4));
    gl.uniform4fv(U("surface"), table);
    gl.uniform3f(U("colour"), tint[0] * strength, tint[1] * strength, tint[2] * strength);
    shown.forEach((g, i) => {
      const part = windows[i];
      if (!part) return;
      gl.uniform4fv(U("sheet"), part);
      gl.uniform1i(U("far"), g.far);
      gl.uniform1i(U("near"), g.near);
      gl.drawElements(gl.TRIANGLES, sheet.count, gl.UNSIGNED_SHORT, 0);
    });
  }
  gl.disable(gl.BLEND);
  w = lab.width;
  h = lab.height;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, w, h);
  gl.useProgram(imageProgram);
  const V = (name: string): WebGLUniformLocation | null => view.uniform(imageProgram, name);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, target!.texture);
  gl.uniform1i(V("ghosts"), 0);
  gl.uniform2f(V("size"), tall * wide, tall);
  gl.uniform2f(V("sun"), tx, ty);
  gl.uniform1f(V("exposure"), num(params, "exposure", 0));
  gl.uniform1f(V("star"), num(params, "star", 1));
  gl.uniform1i(V("blades"), Math.round(num(params, "blades", 7)));
  gl.uniform1f(V("opening"), Math.abs(iris * p.scale) / p.focal);
  gl.bindVertexArray(full);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindVertexArray(null);

  view.overlay(lab, (ctx) => {
    const ui = new Ui(ctx, lab);
    ui.panel(10, 10, 210, "Lens Flare", `${named}, ${p.focal.toFixed(0)} mm f/${Math.abs(p.focal / (2 * iris * p.scale)).toFixed(1)}`, [
      ["reflecting surfaces", String(new Set(list.flatMap((g) => [g.far, g.near])).size)],
      only > 0 ? ["ghost shown, by brightness", `${((only - 1) % list.length) + 1} of ${list.length}`] : ["ghosts drawn", `the brightest ${shown.length} of ${list.length}`],
      ["light off the axis", `${((Math.atan(Math.hypot(tx, ty) / p.focal) * 180) / Math.PI).toFixed(0)}°`],
    ]);
    if (only > 0) crossSection(ui, lab, lens, shown[0]!, light, iris, film, coat);
    ui.hint("move the pointer to move the light");
  });
}

/** The lens from the side, with one ghost's light: in, back, and on to the film. */
function crossSection(ui: Ui, lab: Lab, lens: Surface[], g: Ghost, light: P3, iris: number, film: number, coat: number): void {
  const { ctx, u } = ui;
  const w = Math.min(330, ui.w - 20);
  const h = 128;
  const x = ui.w - w - 10;
  const y = ui.h - h - 24;
  ui.box(x, y, w, h);
  const z = vertices(lens);
  const end = z[z.length - 1]!;
  const plane = new Plane(-12, -Math.max(...lens.map((f) => f.d)) / 2, end + film + 1, Math.max(...lens.map((f) => f.d)) / 2);
  plane.fit(lab, [x + 8, y + 8, ui.w - x - w + 8, ui.h - y - h + 8]);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x * u, y * u, w * u, h * u);
  ctx.clip();
  lens.forEach((f, i) => {
    const q = lens[i + 1];
    if (f.stop || (f.n <= 1 && (i === 0 || lens[i - 1]!.n <= 1))) return;
    ctx.beginPath();
    for (let k = -12; k <= 12; k++) ctx.lineTo(plane.x(z[i]! + sag(f.r, (k / 24) * f.d)), plane.y((k / 24) * f.d));
    ctx.strokeStyle = i === g.far || i === g.near ? C.warning : "rgba(150,200,245,0.7)";
    ctx.lineWidth = (i === g.far || i === g.near ? 2.4 : 1) * u;
    ctx.stroke();
    if (f.n > 1 && q) {
      for (const s of [-1, 1]) {
        ctx.strokeStyle = "rgba(150,200,245,0.7)";
        ctx.lineWidth = u;
        ctx.beginPath();
        ctx.moveTo(plane.x(z[i]! + sag(f.r, f.d / 2)), plane.y((s * f.d) / 2));
        ctx.lineTo(plane.x(z[i + 1]! + sag(q.r, q.d / 2)), plane.y((s * q.d) / 2));
        ctx.stroke();
      }
    }
  });
  // Rays in the plane of the page, at the light's own angle.
  const off = Math.hypot(light[0], light[1]) * (Math.sign(light[1]) || 1);
  const dir: P3 = [0, off, light[2]];
  ctx.strokeStyle = "rgba(255, 170, 90, 0.75)";
  ctx.lineWidth = u;
  ctx.beginPath();
  for (let k = -8; k <= 8; k++) {
    const at = (k / 8) * (lens[0]!.d / 2);
    const from: P3 = [0, at - (off / light[2]) * 14, -14];
    const r = bounce(lens, g, from, dir, 0.545, iris, coat);
    if (!r.through) continue;
    ctx.moveTo(plane.x(from[2]), plane.y(from[1]));
    for (const q of r.points) ctx.lineTo(plane.x(q[2]), plane.y(q[1]));
    ctx.lineTo(plane.x(end + film), plane.y(land(lens, r, film)[1]));
  }
  ctx.stroke();
  ctx.strokeStyle = C.text;
  ctx.lineWidth = 2 * u;
  ctx.beginPath();
  ctx.moveTo(plane.x(end + film), plane.y(-12));
  ctx.lineTo(plane.x(end + film), plane.y(12));
  ctx.stroke();
  ctx.restore();
}

export function pointer(event: LabPointerEvent, lab: Lab): void {
  if (event.kind === "leave") {
    held = false;
    return;
  }
  if (event.kind === "wheel") return;
  held = true;
  sun = [(event.x / lab.width - 0.5) * 0.5 * (lab.width / lab.height), (0.5 - event.y / lab.height) * 0.5];
}
