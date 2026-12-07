/// <reference path="../../../sdk/web/simlab.d.ts" />
// Drawing the Soft-Body Car with WebGL2 (adapted from Game Car Physics'
// view): the proving ground and its kerb, ramp, wall and pole as fixed
// meshes; the car's skin and its node wheels as triangles rebuilt from the
// nodes every frame (each with its own normal, so a crumpled panel shows
// its creases); the beams as lines coloured per vertex; a rigid wheel as a
// cylinder placed by a matrix; and a panel, drawn in 2D on a small canvas
// and shown as a texture in the corner. The world's axes are WebGL's: y up.

const VS = `#version 300 es
in vec3 position;
in vec3 normal;
in vec3 colour;
uniform mat4 viewProjection;
uniform mat4 model;
out vec3 vNormal;
out vec3 vWorld;
out vec3 vColour;
void main() {
    vec4 w = model * vec4(position, 1.0);
    vNormal = mat3(model) * normal;
    vWorld = w.xyz;
    vColour = colour;
    gl_Position = viewProjection * w;
}`;

const FS = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vWorld;
in vec3 vColour;
uniform vec3 eye;
uniform int mode; // 0 lit, 1 unlit (lines), 2 ground
out vec4 colour;
const vec3 SUN = normalize(vec3(-0.4, 0.85, 0.35));
vec3 finish(vec3 c) {
    c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
    return pow(c, vec3(1.0 / 2.2));
}
void main() {
    if (mode == 1) {
        colour = vec4(vColour, 1.0);
        return;
    }
    vec3 n = normalize(vNormal);
    if (!gl_FrontFacing) n = -n;
    vec3 c = vColour;
    if (mode == 2) {
        // Asphalt in 5 m squares, a faint line every metre, fading with distance.
        vec2 g = vWorld.xz;
        float square = mod(floor(g.x / 5.0) + floor(g.y / 5.0), 2.0);
        vec2 f = abs(fract(g) - 0.5);
        float line = step(0.48, max(f.x, f.y));
        c = mix(vec3(0.06, 0.064, 0.068), vec3(0.072, 0.076, 0.08), square) + 0.012 * line;
        c *= 1.0 - 0.5 * smoothstep(40.0, 180.0, length(vWorld - eye));
    }
    float light = 0.38 + 1.05 * max(dot(n, SUN), 0.0);
    vec3 lit = c * light;
    if (mode == 0) {
        vec3 v = normalize(eye - vWorld);
        lit += vec3(0.35) * pow(max(dot(reflect(-SUN, n), v), 0.0), 30.0);
    }
    colour = vec4(finish(lit), 1.0);
}`;

const OVERLAY_VS = `#version 300 es
in vec2 corner;
uniform vec4 rect;
out vec2 uv;
void main() {
    uv = vec2(corner.x, 1.0 - corner.y);
    gl_Position = vec4(rect.xy + corner * rect.zw, 0.0, 1.0);
}`;

const OVERLAY_FS = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D panel;
out vec4 colour;
void main() { colour = texture(panel, uv); }`;

type V3 = [number, number, number];
export type Mat4 = Float32Array;

function perspective(fovy: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fovy / 2);
  const m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[10] = (far + near) / (near - far);
  m[11] = -1;
  m[14] = (2 * far * near) / (near - far);
  return m;
}

function multiply(a: Mat4, b: Mat4): Mat4 {
  const m = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r]! * b[c * 4 + k]!;
      m[c * 4 + r] = s;
    }
  }
  return m;
}

function lookAt(eye: V3, at: V3): Mat4 {
  const f = norm([at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]]);
  const s = norm(cross(f, [0, 1, 0]));
  const u = cross(s, f);
  const m = new Float32Array(16);
  m.set([s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, 0, 0, 0, 1]);
  m[12] = -(s[0] * eye[0] + s[1] * eye[1] + s[2] * eye[2]);
  m[13] = -(u[0] * eye[0] + u[1] * eye[1] + u[2] * eye[2]);
  m[14] = f[0] * eye[0] + f[1] * eye[1] + f[2] * eye[2];
  return m;
}

function cross(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function norm(a: V3): V3 {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

/** A model matrix from three axis vectors and an origin. */
export function frame(x: V3, y: V3, z: V3, o: V3): Mat4 {
  return new Float32Array([...x, 0, ...y, 0, ...z, 0, ...o, 1]);
}

export const IDENTITY = frame([1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]);

/** Triangles with a colour per vertex. */
export interface Geometry {
  positions: number[];
  normals: number[];
  colours: number[];
  indices: number[];
}

export function empty(): Geometry {
  return { positions: [], normals: [], colours: [], indices: [] };
}

/** Adds a quad (corners in order) to g, flat-shaded in one colour. */
export function quad(g: Geometry, corners: V3[], colour: V3): void {
  const n = norm(cross([corners[1]![0] - corners[0]![0], corners[1]![1] - corners[0]![1], corners[1]![2] - corners[0]![2]], [corners[2]![0] - corners[0]![0], corners[2]![1] - corners[0]![1], corners[2]![2] - corners[0]![2]]));
  const base = g.positions.length / 3;
  for (const p of corners) {
    g.positions.push(...p);
    g.normals.push(...n);
    g.colours.push(...colour);
  }
  g.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/** A box from (x0, y0, z0) to (x1, y1, z1). */
export function box(g: Geometry, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, colour: V3): void {
  quad(g, [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], colour);
  quad(g, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], colour);
  quad(g, [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], colour);
  quad(g, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], colour);
  quad(g, [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]], colour);
}

/** A cylinder of radius r and width w, its axis along z, centred; the tread in one colour, the faces in another. */
export function cylinder(r: number, w: number, tread: V3, face: V3, segments = 20): Geometry {
  const g = empty();
  for (let i = 0; i < segments; i++) {
    const a0 = (2 * Math.PI * i) / segments;
    const a1 = (2 * Math.PI * (i + 1)) / segments;
    const p = (a: number, z: number): V3 => [r * Math.cos(a), r * Math.sin(a), z];
    quad(g, [p(a0, -w / 2), p(a1, -w / 2), p(a1, w / 2), p(a0, w / 2)], tread);
    // A spoke-coloured stripe on each face, so the turning shows.
    const shade: V3 = i % 5 === 0 ? [face[0] * 1.8, face[1] * 1.8, face[2] * 1.8] : face;
    for (const z of [-w / 2, w / 2]) quad(g, [[0, 0, z], p(a0, z), p(a1, z), [0, 0, z]], shade);
  }
  return g;
}

interface Mesh {
  vao: WebGLVertexArrayObject;
  count: number;
  buffers: WebGLBuffer[];
}

export class View {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private overlay: WebGLProgram;
  private quadVao: WebGLVertexArrayObject;
  private texture: WebGLTexture;
  readonly panel: OffscreenCanvas;
  readonly panelCtx: OffscreenCanvasRenderingContext2D;
  private meshes = new Map<string, Mesh>();
  private u: Record<string, WebGLUniformLocation | null> = {};

  constructor(lab: Lab, panelWidth: number, panelHeight: number) {
    const gl = lab.canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: true })!;
    this.gl = gl;
    this.program = this.link(VS, FS);
    this.overlay = this.link(OVERLAY_VS, OVERLAY_FS);
    for (const name of ["viewProjection", "model", "eye", "mode"]) this.u[name] = gl.getUniformLocation(this.program, name);
    this.quadVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.quadVao);
    const qb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, qb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(this.overlay, "corner");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.panel = new OffscreenCanvas(panelWidth, panelHeight);
    this.panelCtx = this.panel.getContext("2d")!;
  }

  private link(vs: string, fs: string): WebGLProgram {
    const gl = this.gl;
    const p = gl.createProgram()!;
    for (const [type, src] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link");
    return p;
  }

  /** A mesh's vertex array with its three attribute buffers (positions, normals, colours) and, if indexed, an index buffer. */
  private create(name: string): Mesh {
    const gl = this.gl;
    const old = this.meshes.get(name);
    if (old) return old;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const buffers: WebGLBuffer[] = [];
    for (const [attr, size] of [
      ["position", 3],
      ["normal", 3],
      ["colour", 3],
    ] as const) {
      const b = gl.createBuffer()!;
      buffers.push(b);
      const loc = gl.getAttribLocation(this.program, attr);
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      if (loc >= 0) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      }
    }
    const ib = gl.createBuffer()!;
    buffers.push(ib);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bindVertexArray(null);
    const mesh = { vao, count: 0, buffers };
    this.meshes.set(name, mesh);
    return mesh;
  }

  /** Uploads a fixed, indexed mesh under a name. */
  mesh(name: string, g: Geometry): void {
    const gl = this.gl;
    const m = this.create(name);
    gl.bindVertexArray(m.vao);
    [g.positions, g.normals, g.colours].forEach((data, i) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, m.buffers[i]!);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.buffers[3]!);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(g.indices), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    m.count = g.indices.length;
  }

  /** Uploads an unindexed stream (triangles or lines) under a name, replacing last frame's. */
  stream(name: string, positions: Float32Array, normals: Float32Array, colours: Float32Array, count: number): void {
    const gl = this.gl;
    const m = this.create(name);
    [positions, normals, colours].forEach((data, i) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, m.buffers[i]!);
      gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, 3 * count), gl.DYNAMIC_DRAW);
    });
    m.count = count;
  }

  begin(lab: Lab, eye: V3, at: V3): void {
    const gl = this.gl;
    gl.viewport(0, 0, lab.width, lab.height);
    gl.clearColor(0.46, 0.58, 0.7, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(this.program);
    const vp = multiply(perspective(0.8, lab.width / Math.max(lab.height, 1), 0.1, 500), lookAt(eye, at));
    gl.uniformMatrix4fv(this.u.viewProjection!, false, vp);
    gl.uniform3fv(this.u.eye!, eye);
  }

  /** Draws a fixed mesh (indexed) or a stream: triangles (mode 0 lit, 2 ground) or, in mode 1, lines. */
  draw(name: string, model: Mat4, mode: number): void {
    const gl = this.gl;
    const m = this.meshes.get(name);
    if (!m || m.count === 0) return;
    gl.uniformMatrix4fv(this.u.model!, false, model);
    gl.uniform1i(this.u.mode!, mode);
    gl.bindVertexArray(m.vao);
    if (name.startsWith("stream:")) gl.drawArrays(mode === 1 ? gl.LINES : gl.TRIANGLES, 0, m.count);
    else gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0);
  }

  /** Shows the panel canvas at (x, y) pixels from the top left. */
  showPanel(lab: Lab, x: number, y: number, upload: boolean): void {
    const gl = this.gl;
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.overlay);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    if (upload) {
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.panel);
    }
    gl.uniform1i(gl.getUniformLocation(this.overlay, "panel"), 0);
    const w = (this.panel.width * 2) / lab.width;
    const h = (this.panel.height * 2) / lab.height;
    gl.uniform4f(gl.getUniformLocation(this.overlay, "rect"), -1 + (2 * x) / lab.width, 1 - (2 * y) / lab.height - h, w, h);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.quadVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disable(gl.BLEND);
  }
}
