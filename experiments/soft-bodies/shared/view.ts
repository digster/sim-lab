/// <reference path="../../../sdk/web/simlab.d.ts" />
// Drawing the soft body with WebGL2, and grabbing it: press on the cube to
// take hold of the particle nearest the pointer and drag it (in the plane
// facing the camera); let go while moving to throw. Press beside the cube
// to orbit; the wheel zooms.

import type { Body } from "./body.ts";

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

const FS = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vWorld;
uniform vec3 eye;
uniform int mode; // 0 jelly, 1 floor, 2 grab marker
uniform vec3 tint;
out vec4 colour;
const vec3 SUN = normalize(vec3(-0.45, 0.8, 0.4));
vec3 finish(vec3 c) {
    c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
    return pow(c, vec3(1.0 / 2.2));
}
void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(eye - vWorld);
    if (mode == 2) {
        colour = vec4(1.0, 0.85, 0.3, 1.0);
        return;
    }
    if (mode == 1) {
        vec2 g = abs(fract(vWorld.xz * 2.0 + 0.5) - 0.5);
        float line = 1.0 - 0.15 * smoothstep(0.03, 0.0, min(g.x, g.y));
        vec3 c = vec3(0.16, 0.155, 0.145) * line * (1.4 * max(SUN.y, 0.0) + 0.3);
        c = mix(c, vec3(0.09, 0.1, 0.12), smoothstep(5.0, 8.0, length(vWorld.xz)));
        colour = vec4(finish(c), 1.0);
        return;
    }
    if (!gl_FrontFacing) n = -n;
    // Jelly: a wrapped diffuse term (light seems to soak in), a rim where
    // the surface turns away (the thin edge glows), a glossy highlight.
    float wrap = max((dot(n, SUN) + 0.5) / 1.5, 0.0);
    float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    vec3 c = tint * (1.3 * wrap + 0.25) + tint * rim * 0.8;
    c += vec3(1.0) * pow(max(dot(reflect(-SUN, n), v), 0.0), 60.0) * 0.8;
    colour = vec4(finish(c), 1.0);
}`;

type Mat4 = Float32Array;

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

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalize = (a: V3): V3 => scale(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));

interface Mesh {
  vao: WebGLVertexArrayObject;
  position: WebGLBuffer;
  normal: WebGLBuffer;
  count: number;
}

export class View {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private jelly: Mesh | null = null;
  private jellyFor: Body | null = null;
  private floor: Mesh;
  private marker: Mesh;
  private normals = new Float32Array(0);
  yaw = 30;
  pitch = 16;
  distance = 4.2;
  private orbiting: { x: number; y: number } | null = null;
  /** Where the camera looks: follows the cube's centre, smoothly. */
  private focus: V3 = [0, 0.6, 0];
  private grabPlane: { point: V3; normal: V3 } | null = null;
  private size: [number, number] = [1, 1];
  private camera = { eye: [0, 0, 0] as V3, forward: [0, 0, -1] as V3, right: [1, 0, 0] as V3, up: [0, 1, 0] as V3, tanHalf: 0.41 };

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
    this.floor = this.mesh(new Float32Array([-8, 0, -8, 8, 0, -8, 8, 0, 8, -8, 0, 8]), new Uint32Array([0, 2, 1, 0, 3, 2]));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.floor.normal);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), gl.STATIC_DRAW);
    // A small octahedron marking the grabbed particle.
    const s = 0.03;
    this.marker = this.mesh(
      new Float32Array([s, 0, 0, -s, 0, 0, 0, s, 0, 0, -s, 0, 0, 0, s, 0, 0, -s]),
      new Uint32Array([0, 2, 4, 2, 1, 4, 1, 3, 4, 3, 0, 4, 2, 0, 5, 1, 2, 5, 3, 1, 5, 0, 3, 5]),
    );
  }

  private mesh(positions: Float32Array, indices: Uint32Array): Mesh {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const buffer = (data: Float32Array, location: number): WebGLBuffer => {
      const b = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 0, 0);
      return b;
    };
    const position = buffer(positions, 0);
    const normal = buffer(new Float32Array(positions.length), 1);
    const ib = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, position, normal, count: indices.length };
  }

  /** Smooth normals for the surface: face normals turned outwards (away
   * from the body's centre) and averaged at each particle. */
  private surfaceNormals(body: Body): void {
    if (this.normals.length !== body.x.length) this.normals = new Float32Array(body.x.length);
    const nrm = this.normals;
    nrm.fill(0);
    const x = body.x;
    let cx = 0, cy = 0, cz = 0;
    for (let p = 0; p < body.count; p++) {
      cx += x[p * 3]!;
      cy += x[p * 3 + 1]!;
      cz += x[p * 3 + 2]!;
    }
    const centre: V3 = [cx / body.count, cy / body.count, cz / body.count];
    const tri = body.surface;
    for (let t = 0; t < tri.length; t += 3) {
      const a = tri[t]! * 3, b = tri[t + 1]! * 3, c = tri[t + 2]! * 3;
      const pa: V3 = [x[a]!, x[a + 1]!, x[a + 2]!];
      const pb: V3 = [x[b]!, x[b + 1]!, x[b + 2]!];
      const pc: V3 = [x[c]!, x[c + 1]!, x[c + 2]!];
      let n = cross(sub(pb, pa), sub(pc, pa));
      const mid = scale(add(add(pa, pb), pc), 1 / 3);
      if (dot(n, sub(mid, centre)) < 0) n = scale(n, -1);
      for (const k of [a, b, c]) {
        nrm[k] = nrm[k]! + n[0];
        nrm[k + 1] = nrm[k + 1]! + n[1];
        nrm[k + 2] = nrm[k + 2]! + n[2];
      }
    }
  }

  /** The ray through a canvas pixel. */
  private ray(px: number, py: number): { origin: V3; dir: V3 } {
    const [w, h] = this.size;
    const nx = (px / w) * 2 - 1;
    const ny = 1 - (py / h) * 2;
    const c = this.camera;
    const dir = normalize(add(c.forward, add(scale(c.right, nx * c.tanHalf * (w / h)), scale(c.up, ny * c.tanHalf))));
    return { origin: c.eye, dir };
  }

  pointer(e: LabPointerEvent, body: Body): void {
    if (e.kind === "down") {
      // Grab the surface particle nearest the ray, if it passes close.
      const { origin, dir } = this.ray(e.x, e.y);
      let best = -1;
      let bestT = Infinity;
      for (let p = 0; p < body.count; p++) {
        const pos: V3 = [body.x[p * 3]!, body.x[p * 3 + 1]!, body.x[p * 3 + 2]!];
        const t = dot(sub(pos, origin), dir);
        const off = sub(pos, add(origin, scale(dir, t)));
        if (dot(off, off) < 0.12 * 0.12 && t < bestT) {
          bestT = t;
          best = p;
        }
      }
      if (best >= 0) {
        body.grabbed = best;
        const point: V3 = [body.x[best * 3]!, body.x[best * 3 + 1]!, body.x[best * 3 + 2]!];
        body.grabTarget = point;
        this.grabPlane = { point, normal: this.camera.forward };
      } else {
        this.orbiting = { x: e.x, y: e.y };
      }
    } else if (e.kind === "up" || e.kind === "leave") {
      body.grabbed = -1;
      this.grabPlane = null;
      this.orbiting = null;
    } else if (e.kind === "move") {
      if (this.grabPlane) {
        const { origin, dir } = this.ray(e.x, e.y);
        const denom = dot(dir, this.grabPlane.normal);
        if (Math.abs(denom) > 1e-6) {
          const t = dot(sub(this.grabPlane.point, origin), this.grabPlane.normal) / denom;
          body.grabTarget = add(origin, scale(dir, t));
        }
      } else if (this.orbiting) {
        this.yaw -= (e.x - this.orbiting.x) * 0.3;
        this.pitch = Math.max(-5, Math.min(85, this.pitch + (e.y - this.orbiting.y) * 0.3));
        this.orbiting = { x: e.x, y: e.y };
      }
    } else if (e.kind === "wheel") {
      this.distance = Math.max(1.5, Math.min(15, this.distance * (1 + (e.delta ?? 0) * 0.001)));
    }
  }

  draw(lab: Lab, body: Body, tint: V3): void {
    const gl = this.gl;
    this.size = [lab.width, lab.height];
    if (this.jellyFor !== body) {
      this.jelly = this.mesh(body.x, body.surface);
      this.jellyFor = body;
    }
    const jelly = this.jelly!;
    this.surfaceNormals(body);
    gl.bindBuffer(gl.ARRAY_BUFFER, jelly.position);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, body.x);
    gl.bindBuffer(gl.ARRAY_BUFFER, jelly.normal);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.normals);

    gl.viewport(0, 0, lab.width, lab.height);
    gl.clearColor(0.09, 0.1, 0.12, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(this.program);
    const yaw = (this.yaw * Math.PI) / 180;
    const pitch = (this.pitch * Math.PI) / 180;
    // Follow the cube (sideways only), so a throw does not leave the view.
    let cx = 0, cz = 0;
    for (let p = 0; p < body.count; p++) {
      cx += body.x[p * 3]!;
      cz += body.x[p * 3 + 2]!;
    }
    this.focus = [this.focus[0] + (cx / body.count - this.focus[0]) * 0.05, 0.6, this.focus[2] + (cz / body.count - this.focus[2]) * 0.05];
    const target: V3 = this.focus;
    const eye: V3 = add(target, scale([Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw)], this.distance));
    const forward = normalize(sub(target, eye));
    const right = normalize(cross(forward, [0, 1, 0]));
    const up = cross(right, forward);
    const fov = (45 * Math.PI) / 180;
    this.camera = { eye, forward, right, up, tanHalf: Math.tan(fov / 2) };
    const view = new Float32Array([
      right[0], up[0], -forward[0], 0,
      right[1], up[1], -forward[1], 0,
      right[2], up[2], -forward[2], 0,
      -dot(right, eye), -dot(up, eye), dot(forward, eye), 1,
    ]);
    const vp = multiply(perspective(fov, lab.width / Math.max(lab.height, 1), 0.05, 100), view);
    const loc = (name: string): WebGLUniformLocation | null => gl.getUniformLocation(this.program, name);
    gl.uniform3fv(loc("eye"), eye);
    gl.uniform3fv(loc("tint"), tint);
    const drawMesh = (mesh: Mesh, mode: number, offset: V3 = [0, 0, 0]): void => {
      const t = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, offset[0], offset[1], offset[2], 1]);
      gl.uniformMatrix4fv(loc("viewProjection"), false, multiply(vp, t));
      gl.uniform1i(loc("mode"), mode);
      gl.bindVertexArray(mesh.vao);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
    };
    drawMesh(this.floor, 1);
    drawMesh(jelly, 0);
    if (body.grabbed >= 0) drawMesh(this.marker, 2, [body.x[body.grabbed * 3]!, body.x[body.grabbed * 3 + 1]!, body.x[body.grabbed * 3 + 2]!]);
    gl.bindVertexArray(null);
  }
}
