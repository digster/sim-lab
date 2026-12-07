/// <reference path="../../../sdk/web/simlab.d.ts" />
// Drawing the Game Car Physics world with WebGL2 (adapted from the
// Suspension experiment's full car): the ground as a grid of its heights,
// the circuit as a finer ribbon over it (so the ramp and the kerb keep
// their edges), the car's body as a box with a cabin and its wheels as
// cylinders, from a chase camera; plus a panel, drawn in 2D on a small
// canvas and shown as a texture in the corner (a canvas has one kind of
// context). The world's axes are WebGL's: y up.

const VS = `#version 300 es
in vec3 position;
in vec3 normal;
in vec2 road;
uniform mat4 viewProjection;
uniform mat4 model;
out vec3 vNormal;
out vec3 vWorld;
out vec2 vRoad;
void main() {
    vec4 w = model * vec4(position, 1.0);
    vNormal = mat3(model) * normal;
    vWorld = w.xyz;
    vRoad = road;
    gl_Position = viewProjection * w;
}`;

const FS = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vWorld;
in vec2 vRoad;
uniform vec3 eye;
uniform int mode; // 0 solid, 1 road, 2 grass
uniform vec3 tint;
out vec4 colour;
const vec3 SUN = normalize(vec3(-0.4, 0.85, 0.35));
vec3 finish(vec3 c) {
    c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
    return pow(c, vec3(1.0 / 2.2));
}
void main() {
    vec3 n = normalize(vNormal);
    if (!gl_FrontFacing) n = -n;
    float light = 0.35 + 1.1 * max(dot(n, SUN), 0.0);
    vec3 c = tint;
    if (mode == 1) {
        // Asphalt with a dashed centre line and edge lines (vRoad: the
        // distance along the road and across it).
        float across = vRoad.y * 3.5 / 6.0; // the circuit is 12 m wide
        float dash = step(abs(across), 0.08) * step(fract(vRoad.x / 6.0), 0.5);
        float edge = step(3.35, abs(across)) * step(abs(across), 3.5);
        c = mix(vec3(0.05, 0.052, 0.058), vec3(0.75), max(dash, edge));
        // The verge beyond the road's edge.
        c = mix(c, vec3(0.06, 0.1, 0.05), step(3.6, abs(across)));
    } else if (mode == 2) {
        c = vec3(0.06, 0.1, 0.05);
        c *= 1.0 - 0.5 * smoothstep(60.0, 200.0, length(vWorld - eye));
    }
    vec3 lit = c * light;
    if (mode == 0) {
        vec3 v = normalize(eye - vWorld);
        lit += vec3(0.6) * pow(max(dot(reflect(-SUN, n), v), 0.0), 40.0);
    }
    colour = vec4(finish(lit), 1.0);
}`;

const OVERLAY_VS = `#version 300 es
in vec2 corner;
uniform vec4 rect; // x, y, w, h in clip space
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

export type Mat4 = Float32Array;

export function perspective(fovy: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fovy / 2);
  const m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[10] = (far + near) / (near - far);
  m[11] = -1;
  m[14] = (2 * far * near) / (near - far);
  return m;
}

export function multiply(a: Mat4, b: Mat4): Mat4 {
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

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export function lookAt(eye: V3, at: V3): Mat4 {
  const f = norm(sub(at, eye));
  const s = norm(cross(f, [0, 1, 0]));
  const u = cross(s, f);
  const m = new Float32Array(16);
  m.set([s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, 0, 0, 0, 1]);
  m[12] = -(s[0] * eye[0] + s[1] * eye[1] + s[2] * eye[2]);
  m[13] = -(u[0] * eye[0] + u[1] * eye[1] + u[2] * eye[2]);
  m[14] = f[0] * eye[0] + f[1] * eye[1] + f[2] * eye[2];
  return m;
}

/** A model matrix from three axis vectors and an origin. */
export function frame(x: V3, y: V3, z: V3, o: V3): Mat4 {
  return new Float32Array([...x, 0, ...y, 0, ...z, 0, ...o, 1]);
}

interface Mesh {
  vao: WebGLVertexArrayObject;
  count: number;
}

/** Triangles of positions and normals (and, for the road, the distance along and across it per vertex). */
export interface Geometry {
  positions: number[];
  normals: number[];
  road?: number[];
  indices: number[];
}

/** A box from (x0, y0, z0) to (x1, y1, z1), in the mesh's own axes. */
export function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, into: Geometry = { positions: [], normals: [], indices: [] }): Geometry {
  const faces: [V3, V3[]][] = [
    [[1, 0, 0], [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]],
    [[-1, 0, 0], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]],
    [[0, 1, 0], [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]]],
    [[0, -1, 0], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]],
    [[0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]],
    [[0, 0, -1], [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]]],
  ];
  for (const [n, q] of faces) {
    const base = into.positions.length / 3;
    for (const p of q) {
      into.positions.push(...p);
      into.normals.push(...n);
    }
    into.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return into;
}

/** A wheel: a cylinder of radius r and width w, its axis along Z (the car's left), centred. */
export function wheel(r: number, w: number, segments = 20): Geometry {
  const g: Geometry = { positions: [], normals: [], indices: [] };
  for (let i = 0; i <= segments; i++) {
    const a = (2 * Math.PI * i) / segments;
    const c = Math.cos(a);
    const s = Math.sin(a);
    g.positions.push(r * c, r * s, -w / 2, r * c, r * s, w / 2);
    g.normals.push(c, s, 0, c, s, 0);
    if (i < segments) {
      const k = 2 * i;
      g.indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  for (const side of [-1, 1]) {
    const centre = g.positions.length / 3;
    g.positions.push(0, 0, (side * w) / 2);
    g.normals.push(0, 0, side);
    for (let i = 0; i <= segments; i++) {
      const a = (2 * Math.PI * i) / segments;
      g.positions.push(r * 0.92 * Math.cos(a), r * 0.92 * Math.sin(a), (side * w) / 2);
      g.normals.push(0, 0, side);
      if (i < segments) g.indices.push(centre, centre + 1 + i, centre + 2 + i);
    }
  }
  return g;
}

export class View {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private overlay: WebGLProgram;
  private quad: WebGLVertexArrayObject;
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
    for (const name of ["viewProjection", "model", "eye", "mode", "tint"]) this.u[name] = gl.getUniformLocation(this.program, name);
    this.quad = gl.createVertexArray()!;
    gl.bindVertexArray(this.quad);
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

  /** Uploads a mesh under a name (replacing one of that name). */
  mesh(name: string, g: Geometry): void {
    const gl = this.gl;
    const old = this.meshes.get(name);
    if (old) gl.deleteVertexArray(old.vao);
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const attribute = (attr: string, data: number[], size: number): void => {
      const loc = gl.getAttribLocation(this.program, attr);
      if (loc < 0) return;
      const b = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    };
    attribute("position", g.positions, 3);
    attribute("normal", g.normals, 3);
    attribute("road", g.road ?? new Array((2 * g.positions.length) / 3).fill(0), 2);
    const ib = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(g.indices), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.meshes.set(name, { vao, count: g.indices.length });
  }

  begin(lab: Lab, eye: V3, at: V3): void {
    const gl = this.gl;
    gl.viewport(0, 0, lab.width, lab.height);
    gl.clearColor(0.42, 0.55, 0.68, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(this.program);
    const vp = multiply(perspective(0.85, lab.width / Math.max(lab.height, 1), 0.1, 400), lookAt(eye, at));
    gl.uniformMatrix4fv(this.u.viewProjection!, false, vp);
    gl.uniform3fv(this.u.eye!, eye);
  }

  draw(name: string, model: Mat4, mode: number, tint: V3): void {
    const gl = this.gl;
    const m = this.meshes.get(name);
    if (!m) return;
    gl.uniformMatrix4fv(this.u.model!, false, model);
    gl.uniform1i(this.u.mode!, mode);
    gl.uniform3fv(this.u.tint!, tint);
    gl.bindVertexArray(m.vao);
    gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0);
  }

  /** Shows the panel canvas at (x, y) pixels from the top left, its own size times `scale`. */
  showPanel(lab: Lab, x: number, y: number, scale: number, upload: boolean): void {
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
    const w = (this.panel.width * scale * 2) / lab.width;
    const h = (this.panel.height * scale * 2) / lab.height;
    gl.uniform4f(gl.getUniformLocation(this.overlay, "rect"), -1 + (2 * x) / lab.width, 1 - (2 * y) / lab.height - h, w, h);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disable(gl.BLEND);
  }
}
