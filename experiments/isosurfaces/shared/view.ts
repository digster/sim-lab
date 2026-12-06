/// <reference path="../../../sdk/web/simlab.d.ts" />
// Drawing a mesh with WebGL2: the surface (faceted, from each triangle's own
// plane, or smooth, from the field's gradient at the vertices), its edges as
// a wireframe, and the grid's bounding box. The same camera pose, light and
// background as the sphere tracer (../shared/field.glsl), so the four
// algorithms line up side by side. Drag to orbit, scroll to zoom.

import { HALF } from "./field.ts";

const VS = `#version 300 es
in vec3 position;
in vec3 normal;
uniform mat4 viewProjection;
out vec3 vNormal;
out vec3 vWorld;
void main() {
    vNormal = normal;
    vWorld = position;
    gl_Position = viewProjection * vec4(position, 1.0);
}`;

// mode: 0 faceted surface, 1 smooth surface, 2 wireframe, 3 the grid's box.
const FS = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vWorld;
uniform vec3 eye;
uniform int mode;
out vec4 colour;
const vec3 BASE = vec3(0.78, 0.48, 0.28);
const vec3 SUN = vec3(-0.4995, 0.7992, 0.3347);
vec3 surfaceLight(vec3 n, vec3 v, vec3 base) {
    float key = max(dot(n, SUN), 0.0);
    float fill = 0.5 + 0.5 * n.y;
    vec3 h = normalize(SUN + v);
    float spec = pow(max(dot(n, h), 0.0), 48.0) * 0.3;
    return base * (1.15 * key + 0.3 * fill) + vec3(spec);
}
vec3 finish(vec3 c) {
    c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
    return pow(c, vec3(1.0 / 2.2));
}
void main() {
    if (mode == 2) {
        colour = vec4(0.16, 0.10, 0.07, 1.0);
        return;
    }
    if (mode == 3) {
        colour = vec4(0.25, 0.28, 0.33, 1.0);
        return;
    }
    vec3 v = normalize(eye - vWorld);
    // Faceted: the triangle's own plane, from how the position changes
    // across the screen. Smooth: the field's gradient, interpolated.
    vec3 n = mode == 0 ? normalize(cross(dFdx(vWorld), dFdy(vWorld))) : normalize(vNormal);
    if (dot(n, v) < 0.0) n = -n;
    colour = vec4(finish(surfaceLight(n, v, BASE)), 1.0);
}`;

type Mat4 = Float32Array;
type V3 = [number, number, number];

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

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalize = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** The twelve edges of the grid's box, as line endpoints. */
function boxLines(): Float32Array {
  const out: number[] = [];
  for (let a = 0; a < 3; a++) {
    for (const s of [-1, 1]) {
      for (const t of [-1, 1]) {
        const p = [0, 0, 0];
        const q = [0, 0, 0];
        p[a] = -HALF;
        q[a] = HALF;
        p[(a + 1) % 3] = q[(a + 1) % 3] = s * HALF;
        p[(a + 2) % 3] = q[(a + 2) % 3] = t * HALF;
        out.push(...p, ...q);
      }
    }
  }
  return new Float32Array(out);
}

export class View {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private position: WebGLBuffer;
  private normal: WebGLBuffer;
  private triangles: WebGLBuffer;
  private lines: WebGLBuffer;
  private triangleCount = 0;
  private lineCount = 0;
  private box: WebGLVertexArrayObject;
  // The sphere tracer's starting pose ([shader] camera in its manifest).
  yaw = 35;
  pitch = 22;
  distance = 4.0;
  private orbiting: { x: number; y: number } | null = null;

  constructor(lab: Lab) {
    const gl = lab.canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: true });
    if (!gl) throw new Error("WebGL2 is not available here");
    this.gl = gl;
    const shader = (type: number, source: string): WebGLShader => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader error");
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, shader(gl.VERTEX_SHADER, VS));
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, FS));
    gl.bindAttribLocation(p, 0, "position");
    gl.bindAttribLocation(p, 1, "normal");
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link error");
    this.program = p;

    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    const attribute = (location: number): WebGLBuffer => {
      const b = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 0, 0);
      return b;
    };
    this.position = attribute(0);
    this.normal = attribute(1);
    this.triangles = gl.createBuffer()!;
    this.lines = gl.createBuffer()!;
    gl.bindVertexArray(null);

    this.box = gl.createVertexArray()!;
    gl.bindVertexArray(this.box);
    const b = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, boxLines(), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.vertexAttrib3f(1, 0, 1, 0);
    gl.bindVertexArray(null);
  }

  /** Uploads a mesh: positions, normals (for smooth shading) and triangles;
   * the wireframe's edges are found here, each once. */
  setMesh(positions: Float32Array, normals: Float32Array, triangles: Uint32Array): void {
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.position);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.normal);
    gl.bufferData(gl.ARRAY_BUFFER, normals, gl.DYNAMIC_DRAW);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.triangles);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, triangles, gl.DYNAMIC_DRAW);
    // On a closed mesh every edge is used once in each direction: keep the
    // direction from the smaller index to the larger.
    const edges = new Uint32Array(triangles.length * 2);
    let n = 0;
    for (let t = 0; t < triangles.length; t += 3) {
      for (let e = 0; e < 3; e++) {
        const a = triangles[t + e]!;
        const b = triangles[t + ((e + 1) % 3)]!;
        if (a < b) {
          edges[n++] = a;
          edges[n++] = b;
        }
      }
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.lines);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, edges.subarray(0, n), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    this.triangleCount = triangles.length;
    this.lineCount = n;
  }

  pointer(e: LabPointerEvent): void {
    if (e.kind === "down") this.orbiting = { x: e.x, y: e.y };
    else if (e.kind === "up" || e.kind === "leave") this.orbiting = null;
    else if (e.kind === "move" && this.orbiting) {
      this.yaw -= (e.x - this.orbiting.x) * 0.3;
      this.pitch = Math.max(-89, Math.min(89, this.pitch + (e.y - this.orbiting.y) * 0.3));
      this.orbiting = { x: e.x, y: e.y };
    } else if (e.kind === "wheel") {
      this.distance = Math.max(1.5, Math.min(12, this.distance * (1 + (e.delta ?? 0) * 0.001)));
    }
  }

  draw(lab: Lab, smooth: boolean, wireframe: boolean): void {
    const gl = this.gl;
    gl.viewport(0, 0, lab.width, lab.height);
    gl.clearColor(0.09, 0.1, 0.12, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(this.program);
    const yaw = (this.yaw * Math.PI) / 180;
    const pitch = (this.pitch * Math.PI) / 180;
    const eye: V3 = [
      Math.cos(pitch) * Math.sin(yaw) * this.distance,
      Math.sin(pitch) * this.distance,
      Math.cos(pitch) * Math.cos(yaw) * this.distance,
    ];
    const forward = normalize(sub([0, 0, 0], eye));
    const right = normalize(cross(forward, [0, 1, 0]));
    const up = cross(right, forward);
    const view = new Float32Array([
      right[0], up[0], -forward[0], 0,
      right[1], up[1], -forward[1], 0,
      right[2], up[2], -forward[2], 0,
      -dot(right, eye), -dot(up, eye), dot(forward, eye), 1,
    ]);
    const vp = multiply(perspective((40 * Math.PI) / 180, lab.width / Math.max(lab.height, 1), 0.05, 100), view);
    const loc = (name: string): WebGLUniformLocation | null => gl.getUniformLocation(this.program, name);
    gl.uniformMatrix4fv(loc("viewProjection"), false, vp);
    gl.uniform3fv(loc("eye"), eye);

    gl.uniform1i(loc("mode"), 3);
    gl.bindVertexArray(this.box);
    gl.drawArrays(gl.LINES, 0, 24);

    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.triangles);
    // Push the surface back a little so its own edges draw over it.
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1, 1);
    gl.uniform1i(loc("mode"), smooth ? 1 : 0);
    gl.drawElements(gl.TRIANGLES, this.triangleCount, gl.UNSIGNED_INT, 0);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    if (wireframe) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.lines);
      gl.uniform1i(loc("mode"), 2);
      gl.drawElements(gl.LINES, this.lineCount, gl.UNSIGNED_INT, 0);
    }
    gl.bindVertexArray(null);
  }
}
