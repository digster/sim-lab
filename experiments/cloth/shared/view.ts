/// <reference path="../../../sdk/web/simlab.d.ts" />
// Drawing the cloth with WebGL2: an orbit camera (drag to turn, wheel to
// zoom), the cloth as a lit, two-sided mesh with a check pattern (red on
// the front, cream on the back), the ball, and a floor with a grid.

import type { Cloth } from "./cloth.ts";

const CLOTH_VS = `#version 300 es
in vec3 position;
in vec3 normal;
in vec2 uv;
uniform mat4 viewProjection;
out vec3 vNormal;
out vec2 vUV;
out vec3 vWorld;
void main() {
    vNormal = normal;
    vUV = uv;
    vWorld = position;
    gl_Position = viewProjection * vec4(position, 1.0);
}`;

const CLOTH_FS = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec2 vUV;
in vec3 vWorld;
uniform vec3 eye;
uniform int mode; // 0 cloth, 1 ball, 2 floor
out vec4 colour;
const vec3 SUN = normalize(vec3(-0.45, 0.8, 0.4));
vec3 finish(vec3 c) {
    c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
    return pow(c, vec3(1.0 / 2.2));
}
void main() {
    vec3 n = normalize(vNormal);
    vec3 albedo;
    if (mode == 0) {
        bool front = gl_FrontFacing;
        if (!front) n = -n;
        vec2 cell = floor(vUV * 8.0);
        float check = mod(cell.x + cell.y, 2.0);
        albedo = front ? mix(vec3(0.55, 0.06, 0.05), vec3(0.75, 0.2, 0.12), check)
                       : mix(vec3(0.75, 0.7, 0.6), vec3(0.6, 0.55, 0.47), check);
    } else if (mode == 1) {
        albedo = vec3(0.35, 0.37, 0.42);
    } else {
        vec2 g = abs(fract(vWorld.xz * 2.0 + 0.5) - 0.5);
        float line = 1.0 - 0.15 * smoothstep(0.03, 0.0, min(g.x, g.y));
        albedo = vec3(0.16, 0.155, 0.145) * line;
    }
    float sun = max(dot(n, SUN), 0.0);
    vec3 light = vec3(1.5, 1.42, 1.3) * sun + vec3(0.25, 0.3, 0.38) * (0.55 + 0.45 * n.y);
    vec3 c = albedo * light;
    if (mode == 1) {
        vec3 v = normalize(eye - vWorld);
        c += vec3(0.6) * pow(max(dot(reflect(-SUN, n), v), 0.0), 40.0);
    }
    if (mode == 2) {
        // Fade the floor's far edge into the background.
        c = mix(c, vec3(0.09, 0.1, 0.12), smoothstep(5.0, 8.0, length(vWorld.xz)));
    }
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

function lookAt(eye: number[], target: number[]): Mat4 {
  const zx = eye[0]! - target[0]!;
  const zy = eye[1]! - target[1]!;
  const zz = eye[2]! - target[2]!;
  const zl = Math.hypot(zx, zy, zz);
  const z = [zx / zl, zy / zl, zz / zl];
  // x = up × z, y = z × x.
  let x = [z[2]!, 0, -z[0]!];
  const xl = Math.hypot(x[0]!, x[1]!, x[2]!) || 1;
  x = [x[0]! / xl, x[1]! / xl, x[2]! / xl];
  const y = [z[1]! * x[2]! - z[2]! * x[1]!, z[2]! * x[0]! - z[0]! * x[2]!, z[0]! * x[1]! - z[1]! * x[0]!];
  const m = new Float32Array(16);
  m.set([x[0]!, y[0]!, z[0]!, 0, x[1]!, y[1]!, z[1]!, 0, x[2]!, y[2]!, z[2]!, 0]);
  m[12] = -(x[0]! * eye[0]! + x[1]! * eye[1]! + x[2]! * eye[2]!);
  m[13] = -(y[0]! * eye[0]! + y[1]! * eye[1]! + y[2]! * eye[2]!);
  m[14] = -(z[0]! * eye[0]! + z[1]! * eye[1]! + z[2]! * eye[2]!);
  m[15] = 1;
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

interface Mesh {
  vao: WebGLVertexArrayObject;
  position: WebGLBuffer;
  normal: WebGLBuffer;
  count: number;
}

export class View {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private cloth: Mesh | null = null;
  private clothN = 0;
  private normals = new Float32Array(0);
  private ball: Mesh;
  private floor: Mesh;
  yaw = 35;
  pitch = 14;
  distance = 6.2;
  private dragging: { x: number; y: number } | null = null;

  constructor(lab: Lab) {
    const gl = lab.canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: true });
    if (!gl) throw new Error("WebGL2 is not available here");
    this.gl = gl;
    this.program = this.compile(CLOTH_VS, CLOTH_FS);
    this.ball = this.sphereMesh(32, 16);
    this.floor = this.staticMesh(
      new Float32Array([-8, 0, -8, 8, 0, -8, 8, 0, 8, -8, 0, 8]),
      new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
      new Uint32Array([0, 2, 1, 0, 3, 2]),
    );
  }

  private compile(vs: string, fs: string): WebGLProgram {
    const gl = this.gl;
    const shader = (type: number, source: string): WebGLShader => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader error");
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, shader(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, "position");
    gl.bindAttribLocation(p, 1, "normal");
    gl.bindAttribLocation(p, 2, "uv");
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link error");
    return p;
  }

  private staticMesh(positions: Float32Array, normals: Float32Array, indices: Uint32Array, uvs?: Float32Array): Mesh {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const buffer = (data: Float32Array, location: number, size: number, usage: number): WebGLBuffer => {
      const b = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, usage);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
      return b;
    };
    const position = buffer(positions, 0, 3, gl.DYNAMIC_DRAW);
    const normal = buffer(normals, 1, 3, gl.DYNAMIC_DRAW);
    buffer(uvs ?? new Float32Array((positions.length / 3) * 2), 2, 2, gl.STATIC_DRAW);
    const ib = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, position, normal, count: indices.length };
  }

  private sphereMesh(slices: number, stacks: number): Mesh {
    const p: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= stacks; j++) {
      const t = (j / stacks) * Math.PI;
      for (let i = 0; i <= slices; i++) {
        const f = (i / slices) * 2 * Math.PI;
        p.push(Math.sin(t) * Math.cos(f), Math.cos(t), Math.sin(t) * Math.sin(f));
      }
    }
    for (let j = 0; j < stacks; j++) {
      for (let i = 0; i < slices; i++) {
        const a = j * (slices + 1) + i;
        const b = a + slices + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const unit = new Float32Array(p);
    return this.staticMesh(unit, unit, new Uint32Array(idx));
  }

  private clothMesh(cloth: Cloth): Mesh {
    const n = cloth.n;
    const uvs = new Float32Array(n * n * 2);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        uvs[(j * n + i) * 2] = i / (n - 1);
        uvs[(j * n + i) * 2 + 1] = j / (n - 1);
      }
    }
    const idx: number[] = [];
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        const a = j * n + i;
        idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
      }
    }
    return this.staticMesh(cloth.x, new Float32Array(cloth.x.length), new Uint32Array(idx), uvs);
  }

  pointer(e: LabPointerEvent): void {
    if (e.kind === "down") this.dragging = { x: e.x, y: e.y };
    else if (e.kind === "up" || e.kind === "leave") this.dragging = null;
    else if (e.kind === "move" && this.dragging) {
      this.yaw -= (e.x - this.dragging.x) * 0.3;
      this.pitch = Math.max(-5, Math.min(85, this.pitch + (e.y - this.dragging.y) * 0.3));
      this.dragging = { x: e.x, y: e.y };
    } else if (e.kind === "wheel") {
      this.distance = Math.max(1.5, Math.min(15, this.distance * (1 + (e.delta ?? 0) * 0.001)));
    }
  }

  draw(lab: Lab, cloth: Cloth): void {
    const gl = this.gl;
    if (!this.cloth || this.clothN !== cloth.n) {
      this.cloth = this.clothMesh(cloth);
      this.clothN = cloth.n;
      this.normals = new Float32Array(cloth.x.length);
    }
    cloth.normals(this.normals);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cloth.position);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, cloth.x);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cloth.normal);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.normals);

    gl.viewport(0, 0, lab.width, lab.height);
    gl.clearColor(0.09, 0.1, 0.12, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.program);
    const yaw = (this.yaw * Math.PI) / 180;
    const pitch = (this.pitch * Math.PI) / 180;
    const target = [0, 1.3, 0];
    const eye = [
      target[0]! + Math.cos(pitch) * Math.sin(yaw) * this.distance,
      target[1]! + Math.sin(pitch) * this.distance,
      target[2]! + Math.cos(pitch) * Math.cos(yaw) * this.distance,
    ];
    const vp = multiply(perspective((45 * Math.PI) / 180, lab.width / Math.max(lab.height, 1), 0.05, 100), lookAt(eye, target));
    const loc = (name: string): WebGLUniformLocation | null => gl.getUniformLocation(this.program, name);
    gl.uniform3fv(loc("eye"), eye);
    const drawMesh = (mesh: Mesh, mode: number, transform: Mat4): void => {
      gl.uniformMatrix4fv(loc("viewProjection"), false, multiply(vp, transform));
      gl.uniform1i(loc("mode"), mode);
      gl.bindVertexArray(mesh.vao);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
    };
    const identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    drawMesh(this.floor, 2, identity);
    if (cloth.ball) {
      const r = cloth.ball.radius;
      const [cx, cy, cz] = cloth.ball.centre;
      // Scale and move the unit sphere (its normals stay unit: uniform scale).
      drawMesh(this.ball, 1, new Float32Array([r, 0, 0, 0, 0, r, 0, 0, 0, 0, r, 0, cx, cy, cz, 1]));
    }
    drawMesh(this.cloth, 0, identity);
    gl.bindVertexArray(null);
  }
}
