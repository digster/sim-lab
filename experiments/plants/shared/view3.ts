/// <reference path="../../../sdk/web/simlab.d.ts" />
// A small WebGL2 view for 3D sketches: an orbit camera (drag to turn, scroll
// to zoom), meshes lit by a sun with a shadow map and a sky, meshes rebuilt
// every frame, instances, lines, and a 2D overlay for panels (a canvas has
// one kind of context, so text is drawn on a second canvas and shown as a
// texture).
//
// Copied into each experiment that uses it, like kit.ts: the original is
// experiments/destruction/shared/view3.ts (then scripts/sync-kit.sh).

export type V3 = [number, number, number];
export type Mat4 = Float32Array;

const LIT_VS = `#version 300 es
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec3 colour;
layout(location = 3) in vec4 rowX;
layout(location = 4) in vec4 rowY;
layout(location = 5) in vec4 rowZ;
layout(location = 6) in vec4 shade;
uniform mat4 viewProjection;
uniform mat4 model;
uniform mat4 lightMatrix;
out vec3 vNormal;
out vec3 vWorld;
out vec4 vColour;
out vec4 vLight;
void main() {
    vec4 p = vec4(position, 1.0);
    vec3 local = vec3(dot(rowX, p), dot(rowY, p), dot(rowZ, p));
    vec3 n = vec3(dot(rowX.xyz, normal), dot(rowY.xyz, normal), dot(rowZ.xyz, normal));
    vec4 w = model * vec4(local, 1.0);
    vNormal = mat3(model) * n;
    vWorld = w.xyz;
    vColour = vec4(colour * shade.rgb, shade.a);
    vLight = lightMatrix * w;
    gl_Position = viewProjection * w;
}`;

const LIT_FS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 vNormal;
in vec3 vWorld;
in vec4 vColour;
in vec4 vLight;
uniform vec3 eye;
uniform vec4 tint;
uniform float gloss;
uniform float glow;
uniform int ground;
uniform vec3 sun;
uniform vec3 skyLow;
uniform float reach;
uniform sampler2DShadow shadowMap;
out vec4 fragColour;
vec3 linear(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }
float shadow(vec3 n) {
    vec3 p = vLight.xyz / vLight.w * 0.5 + 0.5;
    if (any(lessThan(p, vec3(0.0))) || any(greaterThan(p, vec3(1.0)))) return 1.0;
    float bias = 0.0012 + 0.003 * (1.0 - max(dot(n, sun), 0.0));
    float s = 0.0;
    for (int y = -1; y <= 1; y++)
        for (int x = -1; x <= 1; x++)
            s += texture(shadowMap, vec3(p.xy + vec2(x, y) * 1.2 / 2048.0, p.z - bias));
    return s / 9.0;
}
void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(eye - vWorld);
    if (dot(n, v) < 0.0) n = -n;
    vec3 base = linear(vColour.rgb * tint.rgb);
    float alpha = vColour.a * tint.a;
    float fade = 1.0;
    if (ground == 1) {
        // A floor of 1-unit squares that fades into the background far away.
        vec2 g = abs(fract(vWorld.xz - 0.5) - 0.5) / max(fwidth(vWorld.xz), vec2(1e-5));
        float line = 1.0 - min(min(g.x, g.y), 1.0);
        base = mix(base, base * 1.8, line * 0.55);
        fade = 1.0 - smoothstep(reach * 0.6, reach * 2.2, length(vWorld.xz - eye.xz));
    }
    float lit = max(dot(n, sun), 0.0) * shadow(n);
    vec3 sky = mix(vec3(0.20, 0.19, 0.18), vec3(0.42, 0.47, 0.56), 0.5 + 0.5 * n.y);
    vec3 c = base * (sky + vec3(1.55, 1.47, 1.32) * lit);
    vec3 h = normalize(sun + v);
    float f = 0.04 + 0.96 * pow(1.0 - max(dot(h, v), 0.0), 5.0);
    c += gloss * lit * 6.0 * f * pow(max(dot(n, h), 0.0), 90.0) + gloss * 0.35 * pow(1.0 - max(dot(n, v), 0.0), 4.0) * sky;
    c = mix(c, base * 1.6, glow);
    c = c / (1.0 + 0.28 * c);
    c = pow(c, vec3(1.0 / 2.2));
    fragColour = vec4(mix(skyLow, c, fade) * alpha, alpha);
}`;

const DEPTH_FS = `#version 300 es
precision mediump float;
void main() {}`;

const LINE_VS = `#version 300 es
layout(location = 0) in vec3 position;
layout(location = 2) in vec4 colour;
uniform mat4 viewProjection;
out vec4 vColour;
void main() { vColour = colour; gl_Position = viewProjection * vec4(position, 1.0); }`;
const LINE_FS = `#version 300 es
precision highp float;
in vec4 vColour;
out vec4 fragColour;
void main() { fragColour = vec4(vColour.rgb * vColour.a, vColour.a); }`;

const FLAT_VS = `#version 300 es
layout(location = 0) in vec3 position;
out vec2 uv;
void main() { uv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.999999, 1.0); }`;
const SKY_FS = `#version 300 es
precision highp float;
in vec2 uv;
uniform vec3 low;
uniform vec3 high;
out vec4 fragColour;
void main() { fragColour = vec4(mix(low, high, smoothstep(0.25, 1.0, uv.y)), 1.0); }`;
const OVERLAY_FS = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D panel;
out vec4 fragColour;
void main() { fragColour = texture(panel, vec2(uv.x, 1.0 - uv.y)); }`;

// ---------------------------------------------------------------- vectors

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => mul(a, 1 / (len(a) || 1));

export function perspective(fovy: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fovy / 2);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
}
export function multiply(a: Mat4, b: Mat4): Mat4 {
  const m = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) m[c * 4 + r] = a[r]! * b[c * 4]! + a[4 + r]! * b[c * 4 + 1]! + a[8 + r]! * b[c * 4 + 2]! + a[12 + r]! * b[c * 4 + 3]!;
  return m;
}
export function lookAt(eye: V3, at: V3, up: V3 = [0, 1, 0]): Mat4 {
  const f = norm(sub(at, eye));
  const s = norm(cross(f, up));
  const u = cross(s, f);
  return new Float32Array([s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -dot(s, eye), -dot(u, eye), dot(f, eye), 1]);
}
/** The inverse of a 4 × 4 matrix. */
export function invert(m: Mat4): Mat4 {
  const a = Array.from({ length: 4 }, (_, r) => [...Array.from({ length: 4 }, (__, c) => m[c * 4 + r]!), ...Array.from({ length: 4 }, (__, c) => (r === c ? 1 : 0))]);
  for (let i = 0; i < 4; i++) {
    let p = i;
    for (let r = i + 1; r < 4; r++) if (Math.abs(a[r]![i]!) > Math.abs(a[p]![i]!)) p = r;
    [a[i], a[p]] = [a[p]!, a[i]!];
    const d = a[i]![i]!;
    for (let c = 0; c < 8; c++) a[i]![c] = a[i]![c]! / d;
    for (let r = 0; r < 4; r++) {
      if (r === i) continue;
      const f = a[r]![i]!;
      for (let c = 0; c < 8; c++) a[r]![c] = a[r]![c]! - f * a[i]![c]!;
    }
  }
  const out = new Float32Array(16);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) out[c * 4 + r] = a[r]![c + 4]!;
  return out;
}
export const IDENTITY: Mat4 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
/** A model matrix from three axes and an origin. */
export const frame = (x: V3, y: V3, z: V3, o: V3): Mat4 => new Float32Array([...x, 0, ...y, 0, ...z, 0, ...o, 1]);
export const translate = (o: V3, s: number | V3 = 1): Mat4 => {
  const k: V3 = typeof s === "number" ? [s, s, s] : s;
  return new Float32Array([k[0], 0, 0, 0, 0, k[1], 0, 0, 0, 0, k[2], 0, ...o, 1]);
};

// ---------------------------------------------------------------- meshes

/** Triangles: positions and normals, with an optional colour (0..1, display-ready) per vertex. */
export interface Geometry {
  positions: number[] | Float32Array;
  normals: number[] | Float32Array;
  colours?: number[] | Float32Array;
  indices?: number[] | Uint32Array;
}

/** A box between two corners. */
export function box(a: V3, b: V3): Geometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (let axis = 0; axis < 3; axis++) {
    for (const side of [0, 1]) {
      const u = (axis + 1) % 3;
      const v = (axis + 2) % 3;
      const base = positions.length / 3;
      for (const [s, t] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) {
        const p: V3 = [0, 0, 0];
        p[axis] = side ? b[axis]! : a[axis]!;
        p[u] = s ? b[u]! : a[u]!;
        p[v] = t ? b[v]! : a[v]!;
        positions.push(...p);
        const n: V3 = [0, 0, 0];
        n[axis] = side ? 1 : -1;
        normals.push(...n);
      }
      indices.push(...(side ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((i) => i + base));
    }
  }
  return { positions, normals, indices };
}

/** A unit sphere. */
export function sphere(segments = 24): Geometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const rows = segments >> 1;
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= segments; i++) {
      const t = (Math.PI * j) / rows;
      const p = (2 * Math.PI * i) / segments;
      positions.push(Math.sin(t) * Math.cos(p), Math.cos(t), Math.sin(t) * Math.sin(p));
      if (i < segments && j < rows) {
        const k = j * (segments + 1) + i;
        indices.push(k, k + 1, k + segments + 1, k + 1, k + segments + 2, k + segments + 1);
      }
    }
  }
  return { positions, normals: positions, indices };
}

/** A cylinder (or cone) of radii r0 at y = 0 and r1 at y = 1, with caps. */
export function cylinder(r0 = 1, r1 = 1, segments = 16): Geometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const slope = r0 - r1;
  for (let i = 0; i <= segments; i++) {
    const a = (2 * Math.PI * i) / segments;
    const c = Math.cos(a);
    const s = Math.sin(a);
    positions.push(r0 * c, 0, r0 * s, r1 * c, 1, r1 * s);
    const n = norm([c, slope, s]);
    normals.push(...n, ...n);
    if (i < segments) indices.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
  }
  for (const [y, r] of [[0, r0], [1, r1]] as const) {
    if (r <= 0) continue;
    const base = positions.length / 3;
    positions.push(0, y, 0);
    normals.push(0, y ? 1 : -1, 0);
    for (let i = 0; i <= segments; i++) {
      const a = (2 * Math.PI * i) / segments;
      positions.push(r * Math.cos(a), y, r * Math.sin(a));
      normals.push(0, y ? 1 : -1, 0);
      if (i < segments) indices.push(base, base + 1 + i, base + 2 + i);
    }
  }
  return { positions, normals, indices };
}

/** The instance that carries a unit cylinder (y from 0 to 1) from a to b with radius r, written at `at` in a 16-float-a-piece array. */
export function rod(out: Float32Array, at: number, a: V3, b: V3, r: number, colour: readonly number[], alpha = 1): void {
  const d = sub(b, a);
  const y = norm(d);
  const x = norm(cross(Math.abs(y[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], y));
  const z = cross(x, y);
  const k = at * 16;
  for (let i = 0; i < 3; i++) {
    out[k + i * 4] = x[i]! * r;
    out[k + i * 4 + 1] = d[i]!;
    out[k + i * 4 + 2] = z[i]! * r;
    out[k + i * 4 + 3] = a[i]!;
  }
  out[k + 12] = colour[0]!;
  out[k + 13] = colour[1]!;
  out[k + 14] = colour[2]!;
  out[k + 15] = alpha;
}

/** The instance that puts a unit mesh at p with size s (one number, or one per axis). */
export function dotAt(out: Float32Array, at: number, p: ArrayLike<number>, s: number | V3, colour: readonly number[], alpha = 1): void {
  const k = at * 16;
  for (let i = 0; i < 3; i++) {
    out[k + i * 4] = 0;
    out[k + i * 4 + 1] = 0;
    out[k + i * 4 + 2] = 0;
    out[k + i * 4 + i] = typeof s === "number" ? s : s[i]!;
    out[k + i * 4 + 3] = p[i]!;
  }
  out[k + 12] = colour[0]!;
  out[k + 13] = colour[1]!;
  out[k + 14] = colour[2]!;
  out[k + 15] = alpha;
}

// ---------------------------------------------------------------- the view

export interface Look {
  /** Display-ready colour, 0..1, multiplied by the mesh's own. */
  tint?: readonly number[];
  alpha?: number;
  /** 0 matt, 1 shiny. */
  gloss?: number;
  /** 0 lit, 1 its own colour whatever the light. */
  glow?: number;
  /** Whether it casts a shadow (default: when it is opaque). */
  shadow?: boolean;
}
interface Mesh {
  vao: WebGLVertexArrayObject;
  buffers: Map<string, WebGLBuffer>;
  count: number;
  indexed: boolean;
}
interface Item {
  mesh: Mesh;
  model: Mat4;
  look: Look;
  instances: number;
  ground: boolean;
}
export interface Camera {
  target: V3;
  distance: number;
  /** Degrees. */
  yaw: number;
  pitch: number;
  fov?: number;
}

export class View3 {
  readonly gl: WebGL2RenderingContext;
  camera: Camera;
  /** Where the sun is (a direction), and how far from the target shadows and the floor reach. */
  sun: V3 = norm([0.45, 0.8, 0.4]);
  reach = 8;
  skyLow: V3 = [0.115, 0.13, 0.17];
  skyHigh: V3 = [0.055, 0.065, 0.09];
  eye: V3 = [0, 0, 1];
  /** The camera's matrix this frame, for sketches with passes of their own. */
  viewProjection: Mat4 = IDENTITY;
  private lit: WebGLProgram;
  private depth: WebGLProgram;
  private lineProgram: WebGLProgram;
  private sky: WebGLProgram;
  private over: WebGLProgram;
  private meshes = new Map<string, Mesh>();
  private items: Item[] = [];
  private lineData: { positions: Float32Array; colours: Float32Array; count: number }[] = [];
  private lineMesh: { vao: WebGLVertexArrayObject; position: WebGLBuffer; colour: WebGLBuffer };
  private quad: WebGLVertexArrayObject;
  private shadowTexture: WebGLTexture;
  private shadowTarget: WebGLFramebuffer;
  private overlayCanvas: OffscreenCanvas | null = null;
  private overlayTexture: WebGLTexture;
  private overlayAt = -1;
  private dragging: { x: number; y: number } | null = null;
  private uniforms = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();

  constructor(lab: Lab, camera: Camera) {
    const gl = lab.canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: true });
    if (!gl) throw new Error("WebGL2 is not available");
    this.gl = gl;
    this.camera = camera;
    this.lit = this.program(LIT_VS, LIT_FS);
    this.depth = this.program(LIT_VS, DEPTH_FS);
    this.lineProgram = this.program(LINE_VS, LINE_FS);
    this.sky = this.program(FLAT_VS, SKY_FS);
    this.over = this.program(FLAT_VS, OVERLAY_FS);
    this.quad = gl.createVertexArray()!;
    gl.bindVertexArray(this.quad);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    this.lineMesh = { vao: gl.createVertexArray()!, position: gl.createBuffer()!, colour: gl.createBuffer()! };
    gl.bindVertexArray(this.lineMesh.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineMesh.position);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineMesh.colour);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.shadowTexture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTexture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, 2048, 2048);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.shadowTarget = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowTarget);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTexture, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.overlayTexture = gl.createTexture()!;
    this.mesh("floor", { positions: [-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1], normals: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], indices: [0, 1, 2, 0, 2, 3] });
  }

  /** Compiles a program (sketches with passes of their own use it too). */
  program(vs: string, fs: string): WebGLProgram {
    const gl = this.gl;
    const p = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link");
    return p;
  }

  uniform(p: WebGLProgram, name: string): WebGLUniformLocation | null {
    let m = this.uniforms.get(p);
    if (!m) this.uniforms.set(p, (m = new Map()));
    if (!m.has(name)) m.set(name, this.gl.getUniformLocation(p, name));
    return m.get(name)!;
  }

  private buffer(m: Mesh, name: string, location: number, size: number, data: Float32Array, usage: number): void {
    const gl = this.gl;
    let b = m.buffers.get(name);
    if (!b) m.buffers.set(name, (b = gl.createBuffer()!));
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
  }

  /** Uploads a mesh under a name, replacing one of that name. `count` limits a mesh without indices to its first vertices. */
  mesh(name: string, g: Geometry, count?: number): void {
    const gl = this.gl;
    let m = this.meshes.get(name);
    if (!m) this.meshes.set(name, (m = { vao: gl.createVertexArray()!, buffers: new Map(), count: 0, indexed: false }));
    gl.bindVertexArray(m.vao);
    const cut = (a: number[] | Float32Array): Float32Array => (a instanceof Float32Array ? (count === undefined ? a : a.subarray(0, count * 3)) : new Float32Array(a));
    this.buffer(m, "position", 0, 3, cut(g.positions), gl.DYNAMIC_DRAW);
    this.buffer(m, "normal", 1, 3, cut(g.normals), gl.DYNAMIC_DRAW);
    if (g.colours) this.buffer(m, "colour", 2, 3, cut(g.colours), gl.DYNAMIC_DRAW);
    else gl.disableVertexAttribArray(2);
    m.indexed = g.indices !== undefined;
    m.count = g.indices ? g.indices.length : (count ?? g.positions.length / 3);
    if (g.indices) {
      let b = m.buffers.get("index");
      if (!b) m.buffers.set("index", (b = gl.createBuffer()!));
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.indices instanceof Uint32Array ? g.indices : new Uint32Array(g.indices), gl.DYNAMIC_DRAW);
    }
    gl.bindVertexArray(null);
  }

  // ------------------------------------------------------------ the camera

  /** Orbits and zooms. */
  pointer(event: LabPointerEvent): void {
    const c = this.camera;
    if (event.kind === "wheel") c.distance *= Math.exp((event.delta ?? 0) * 0.0012);
    else if (event.kind === "down") this.dragging = { x: event.x, y: event.y };
    else if (event.kind === "up" || event.kind === "leave") this.dragging = null;
    else if (this.dragging) {
      c.yaw -= (event.x - this.dragging.x) * 0.2;
      c.pitch = Math.max(-85, Math.min(88, c.pitch + (event.y - this.dragging.y) * 0.2));
      this.dragging = { x: event.x, y: event.y };
    }
  }

  private place(lab: Lab): void {
    const c = this.camera;
    const y = (c.yaw * Math.PI) / 180;
    const p = (c.pitch * Math.PI) / 180;
    this.eye = add(c.target, mul([Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)], c.distance));
    const fov = ((c.fov ?? 42) * Math.PI) / 180;
    this.viewProjection = multiply(perspective(fov, lab.width / Math.max(lab.height, 1), c.distance * 0.02, c.distance * 12 + this.reach * 6), lookAt(this.eye, c.target));
  }

  /** From clip space back to the world, for passes that need each pixel's ray. */
  fromClip(): Mat4 {
    return invert(this.viewProjection);
  }

  /** The ray through a pixel: where it starts and its direction. */
  ray(lab: Lab, px: number, py: number): { from: V3; dir: V3 } {
    this.place(lab);
    const f = norm(sub(this.camera.target, this.eye));
    const s = norm(cross(f, [0, 1, 0]));
    const u = cross(s, f);
    const t = Math.tan((((this.camera.fov ?? 42) / 2) * Math.PI) / 180);
    const x = ((2 * px) / lab.width - 1) * t * (lab.width / lab.height);
    const y = (1 - (2 * py) / lab.height) * t;
    return { from: this.eye, dir: norm(add(f, add(mul(s, x), mul(u, y)))) };
  }

  /** The pixel a world point falls on (and how far behind the near plane it is, as w). */
  project(lab: Lab, p: V3): [number, number, number] {
    const m = this.viewProjection;
    const w = m[3]! * p[0] + m[7]! * p[1] + m[11]! * p[2] + m[15]!;
    const x = m[0]! * p[0] + m[4]! * p[1] + m[8]! * p[2] + m[12]!;
    const y = m[1]! * p[0] + m[5]! * p[1] + m[9]! * p[2] + m[13]!;
    return [(x / w * 0.5 + 0.5) * lab.width, (0.5 - (y / w) * 0.5) * lab.height, w];
  }

  // ------------------------------------------------------------ a frame

  begin(lab: Lab): void {
    this.place(lab);
    this.items.length = 0;
    this.lineData.length = 0;
  }

  draw(name: string, look: Look = {}, model: Mat4 = IDENTITY): void {
    const mesh = this.meshes.get(name);
    if (mesh && mesh.count > 0) this.items.push({ mesh, model, look, instances: 0, ground: false });
  }

  /** The floor at a height: squares a unit across. */
  floor(height = 0, tint: readonly number[] = [0.3, 0.32, 0.37]): void {
    const s = this.reach * 3;
    this.items.push({ mesh: this.meshes.get("floor")!, model: translate([this.camera.target[0], height, this.camera.target[2]], [s, 1, s]), look: { tint, shadow: false }, instances: 0, ground: true });
  }

  /** Draws `count` copies of a mesh; 16 floats each: a 3 × 4 matrix by rows, then a colour with alpha (see `rod` and `dotAt`). */
  instances(name: string, data: Float32Array, count: number, look: Look = {}): void {
    const gl = this.gl;
    const m = this.meshes.get(name);
    if (!m || count <= 0) return;
    gl.bindVertexArray(m.vao);
    // Several batches of one mesh in a frame each need their own buffer.
    const batch = this.items.filter((i) => i.mesh.buffers === m.buffers && i.instances > 0).length;
    let mesh = m;
    if (batch > 0) {
      const key = `${name}#${batch}`;
      if (!this.meshes.has(key)) {
        const copy: Mesh = { vao: gl.createVertexArray()!, buffers: m.buffers, count: m.count, indexed: m.indexed };
        gl.bindVertexArray(copy.vao);
        for (const [n, l] of [["position", 0], ["normal", 1], ["colour", 2]] as const) {
          const b = m.buffers.get(n);
          if (!b) continue;
          gl.bindBuffer(gl.ARRAY_BUFFER, b);
          gl.enableVertexAttribArray(l);
          gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 0, 0);
        }
        const ib = m.buffers.get("index");
        if (ib) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
        this.meshes.set(key, copy);
      }
      mesh = this.meshes.get(key)!;
      mesh.count = m.count;
      gl.bindVertexArray(mesh.vao);
    }
    const bufferName = `instances${batch}`;
    let b = m.buffers.get(bufferName);
    if (!b) m.buffers.set(bufferName, (b = gl.createBuffer()!));
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * 16), gl.DYNAMIC_DRAW);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(3 + i);
      gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, 64, i * 16);
      gl.vertexAttribDivisor(3 + i, 1);
    }
    gl.bindVertexArray(null);
    this.items.push({ mesh, model: IDENTITY, look, instances: count, ground: false });
  }

  /** Line segments: two points each (xyz), with a colour and alpha (rgba) per point. */
  lines(positions: Float32Array, colours: Float32Array, points: number): void {
    if (points > 0) this.lineData.push({ positions, colours, count: points });
  }

  private each(program: WebGLProgram, items: Item[], colour: boolean): void {
    const gl = this.gl;
    for (const it of items) {
      gl.uniformMatrix4fv(this.uniform(program, "model"), false, it.model);
      if (colour) {
        const t = it.look.tint ?? [1, 1, 1];
        gl.uniform4f(this.uniform(program, "tint"), t[0]!, t[1]!, t[2]!, it.look.alpha ?? 1);
        gl.uniform1f(this.uniform(program, "gloss"), it.look.gloss ?? 0.15);
        gl.uniform1f(this.uniform(program, "glow"), it.look.glow ?? 0);
        gl.uniform1i(this.uniform(program, "ground"), it.ground ? 1 : 0);
      }
      gl.bindVertexArray(it.mesh.vao);
      if (!it.mesh.buffers.has("colour")) gl.vertexAttrib3f(2, 1, 1, 1);
      if (it.instances === 0) {
        for (let i = 0; i < 4; i++) gl.disableVertexAttribArray(3 + i);
        gl.vertexAttrib4f(3, 1, 0, 0, 0);
        gl.vertexAttrib4f(4, 0, 1, 0, 0);
        gl.vertexAttrib4f(5, 0, 0, 1, 0);
        gl.vertexAttrib4f(6, 1, 1, 1, 1);
        if (it.mesh.indexed) gl.drawElements(gl.TRIANGLES, it.mesh.count, gl.UNSIGNED_INT, 0);
        else gl.drawArrays(gl.TRIANGLES, 0, it.mesh.count);
      } else {
        for (let i = 0; i < 4; i++) gl.enableVertexAttribArray(3 + i);
        if (it.mesh.indexed) gl.drawElementsInstanced(gl.TRIANGLES, it.mesh.count, gl.UNSIGNED_INT, 0, it.instances);
        else gl.drawArraysInstanced(gl.TRIANGLES, 0, it.mesh.count, it.instances);
      }
    }
  }

  /** Draws everything given since `begin`: shadows, sky, opaque meshes, lines, then transparent ones, far to near. */
  end(lab: Lab): void {
    const gl = this.gl;
    const alpha = (i: Item): number => i.look.alpha ?? 1;
    const opaque = this.items.filter((i) => alpha(i) >= 1);
    const clear = this.items.filter((i) => alpha(i) < 1);
    const r = this.reach;
    const centre = this.camera.target;
    const view = lookAt(add(centre, mul(this.sun, r * 2)), centre, Math.abs(this.sun[1]) > 0.98 ? [0, 0, 1] : [0, 1, 0]);
    const ortho = new Float32Array([1 / r, 0, 0, 0, 0, 1 / r, 0, 0, 0, 0, -2 / (r * 4), 0, 0, 0, -1, 1]);
    const lightMatrix = multiply(ortho, view);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowTarget);
    gl.viewport(0, 0, 2048, 2048);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.depth);
    gl.uniformMatrix4fv(this.uniform(this.depth, "viewProjection"), false, lightMatrix);
    this.each(this.depth, this.items.filter((i) => i.look.shadow ?? alpha(i) >= 1), false);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, lab.width, lab.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.sky);
    gl.uniform3fv(this.uniform(this.sky, "low"), this.skyLow);
    gl.uniform3fv(this.uniform(this.sky, "high"), this.skyHigh);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(this.lit);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTexture);
    gl.uniform1i(this.uniform(this.lit, "shadowMap"), 0);
    gl.uniformMatrix4fv(this.uniform(this.lit, "viewProjection"), false, this.viewProjection);
    gl.uniformMatrix4fv(this.uniform(this.lit, "lightMatrix"), false, lightMatrix);
    gl.uniform3fv(this.uniform(this.lit, "eye"), this.eye);
    gl.uniform3fv(this.uniform(this.lit, "sun"), this.sun);
    gl.uniform3fv(this.uniform(this.lit, "skyLow"), this.skyLow);
    gl.uniform1f(this.uniform(this.lit, "reach"), r);
    this.each(this.lit, opaque, true);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (this.lineData.length) {
      gl.useProgram(this.lineProgram);
      gl.uniformMatrix4fv(this.uniform(this.lineProgram, "viewProjection"), false, this.viewProjection);
      gl.bindVertexArray(this.lineMesh.vao);
      for (const l of this.lineData) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.lineMesh.position);
        gl.bufferData(gl.ARRAY_BUFFER, l.positions.subarray(0, l.count * 3), gl.DYNAMIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.lineMesh.colour);
        gl.bufferData(gl.ARRAY_BUFFER, l.colours.subarray(0, l.count * 4), gl.DYNAMIC_DRAW);
        gl.drawArrays(gl.LINES, 0, l.count);
      }
      gl.useProgram(this.lit);
    }
    if (clear.length) {
      gl.depthMask(false);
      this.each(this.lit, clear, true);
      gl.depthMask(true);
    }
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  /** Panels over the picture: `paint` gets a cleared 2D context of the pane's size, at most `hz` times a second. */
  overlay(lab: Lab, paint: (ctx: OffscreenCanvasRenderingContext2D) => void, hz = 15): void {
    const gl = this.gl;
    let canvas = this.overlayCanvas;
    const resized = !canvas || canvas.width !== lab.width || canvas.height !== lab.height;
    if (resized) {
      canvas = this.overlayCanvas = new OffscreenCanvas(lab.width, lab.height);
      this.overlayAt = -1;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.overlayTexture);
    if (this.overlayAt < 0 || lab.time - this.overlayAt >= 1 / hz || lab.time < this.overlayAt) {
      this.overlayAt = lab.time;
      const ctx = canvas!.getContext("2d")!;
      ctx.clearRect(0, 0, lab.width, lab.height);
      paint(ctx);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas!);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
    }
    gl.useProgram(this.over);
    gl.uniform1i(this.uniform(this.over, "panel"), 0);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.bindVertexArray(null);
  }
}
