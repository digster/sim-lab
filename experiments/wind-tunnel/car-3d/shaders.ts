// The tunnel's shaders: one step of the air, the force on the car, smoke,
// and drawing. The air's box is cut into slices across the car, tiled side
// by side in a texture; `slot` finds a cell's texel.

import { C19, W19 } from "./lattice.ts";

const f = (v: number): string => (Number.isInteger(v) ? `${v}.0` : String(v));

export const FULL_VS = `#version 300 es
layout(location = 0) in vec3 position;
out vec2 uv;
void main() { uv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const AIR = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D s0; // density, velocity
uniform sampler2D s1; // out-of-balance stress: xx, yy, zz, xy
uniform sampler2D s2; // xz, yz
uniform highp usampler2D solid; // 0 air, 1 the car being weighed, 2 another
uniform ivec3 cells;
uniform ivec2 tiles;
uniform float wind;
ivec2 slot(ivec3 c) { return ivec2(c.z % tiles.x, c.z / tiles.x) * cells.xy + c.xy; }
// The air's speed at a point (in cells), between cells: the smooth mix of eight.
vec4 airAt(vec3 p) {
    p = clamp(p - 0.5, vec3(0.0), vec3(cells) - 1.001);
    ivec3 i = ivec3(p);
    vec3 t = p - vec3(i);
    vec4 r = vec4(0.0);
    for (int k = 0; k < 8; k++) {
        ivec3 o = ivec3(k & 1, (k >> 1) & 1, k >> 2);
        vec3 w = mix(1.0 - t, t, vec3(o));
        r += w.x * w.y * w.z * texelFetch(s0, slot(i + o), 0);
    }
    return r;
}
`;
const LATTICE = `
const ivec3 C[19] = ivec3[19](${C19.map((c) => `ivec3(${c.join(", ")})`).join(", ")});
const float W[19] = float[19](${W19.map(f).join(", ")});
// Population i of a cell with this state (lattice.ts has the formula).
float population(int i, vec4 a, vec4 b, vec4 c) {
    vec3 e = vec3(C[i]);
    float cu = dot(e, a.yzw);
    float stress = dot(e * e, b.xyz) + 2.0 * (e.x * e.y * b.w + e.x * e.z * c.x + e.y * e.z * c.y) - (b.x + b.y + b.z) / 3.0;
    return W[i] * (a.x * (1.0 + 3.0 * cu + 4.5 * cu * cu - 1.5 * dot(a.yzw, a.yzw)) + 4.5 * stress);
}
`;

// One step for one cell: gather what arrives from its neighbours, bouncing
// back off anything solid, then relax towards balance. tests/reference/tunnel.c is
// the same step in C.
export const STEP_FS = `${AIR}${LATTICE}
uniform float tau;      // relaxation time, from the air's thickness
uniform float belt;     // the road's speed
uniform int start;      // 1: fill the tunnel with wind
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
layout(location = 2) out vec4 o2;
void main() {
    ivec2 at = ivec2(gl_FragCoord.xy);
    ivec2 tile = at / cells.xy;
    ivec3 c = ivec3(at - tile * cells.xy, tile.y * tiles.x + tile.x);
    vec4 calm = vec4(1.0, wind, 0.0, 0.0);
    o1 = vec4(0.0);
    o2 = vec4(0.0);
    if (c.z >= cells.z) { o0 = calm; return; }
    if (start == 1) {
        // A whisper of a cross-wind, so that a perfectly even wake can start to swing.
        o0 = calm + vec4(0.0, 0.0, 0.0, 0.002 * sin(float(c.x) * 0.31) * sin(float(c.y) * 0.4 + 1.0));
        return;
    }
    if (texelFetch(solid, at, 0).x > 0u) { o0 = vec4(1.0, 0.0, 0.0, 0.0); return; }
    if (c.x == 0) { o0 = calm; return; }
    vec4 a = texelFetch(s0, at, 0);
    vec4 b = texelFetch(s1, at, 0);
    vec4 d = texelFetch(s2, at, 0);
    ivec3 inner = ivec3(min(c.x, cells.x - 2), min(c.y, cells.y - 2), clamp(c.z, 1, cells.z - 2));
    if (inner != c) {
        // The outlet, the top and the sides are open: whatever comes, goes, at the pressure outside.
        ivec2 near = slot(inner);
        o0 = vec4(1.0, texelFetch(s0, near, 0).yzw);
        // A wake that crosses the outlet may be drawing air back in, and there is none out there to draw.
        if (c.x == cells.x - 1) o0.y = max(o0.y, 0.0);
        o1 = texelFetch(s1, near, 0);
        o2 = texelFetch(s2, near, 0);
        return;
    }
    float rho = 0.0;
    vec3 j = vec3(0.0);
    vec3 p = vec3(0.0);
    vec3 q = vec3(0.0);
    vec3 beside[7]; // the six nearest neighbours' velocities, by direction
    for (int i = 0; i < 19; i++) {
        ivec3 n = c - C[i];
        float fi;
        int back = i == 0 ? 0 : (i & 1) == 1 ? i + 1 : i - 1;
        if (n.y < 0) {
            // The road, which carries the air with it if it moves.
            fi = population(back, a, b, d) + 6.0 * W[i] * a.x * float(C[i].x) * belt;
            if (i < 7) beside[i] = vec3(belt, 0.0, 0.0);
        } else {
            ivec2 from = slot(n);
            if (texelFetch(solid, from, 0).x > 0u) {
                fi = population(back, a, b, d);
                if (i < 7) beside[i] = vec3(0.0);
            } else {
                vec4 there = texelFetch(s0, from, 0);
                fi = population(i, there, texelFetch(s1, from, 0), texelFetch(s2, from, 0));
                if (i < 7) beside[i] = there.yzw;
            }
        }
        vec3 e = vec3(C[i]);
        rho += fi;
        j += fi * e;
        p += fi * e * e;
        q += fi * vec3(e.x * e.y, e.x * e.z, e.y * e.z);
    }
    vec3 u = j / rho;
    p -= rho * (u * u + 1.0 / 3.0);
    q -= rho * vec3(u.x * u.y, u.x * u.z, u.y * u.z);
    // Eddies too small for the cells thicken the air where it is sheared hard (Smagorinsky, 1963).
    float strain = sqrt(dot(p, p) + 2.0 * dot(q, q));
    float t = 0.5 * (tau + sqrt(tau * tau + 18.0 * 1.41421356 * 0.0225 * strain / rho));
    // Close to the open sides the air is thicker, so that eddies die down before they cross.
    float edge = min(float(cells.x - 1 - c.x), min(float(cells.y - 1 - c.y), min(float(c.z), float(cells.z - 1 - c.z))));
    float open = pow(1.0 - min(edge / 10.0, 1.0), 2.0);
    t += 0.3 * open;
    float keep = 1.0 - 1.0 / t;
    // A little of the stress is taken from the neighbours' velocities instead
    // (Jacob, Malaspina and Sagaut, 2018): at these thin airs the lattice
    // would otherwise ring like a checkerboard, which differences do not see.
    vec3 dx = 0.5 * (beside[2] - beside[1]), dy = 0.5 * (beside[4] - beside[3]), dz = 0.5 * (beside[6] - beside[5]);
    float mu = -2.0 / 3.0 * rho * t;
    p = mix(p, mu * vec3(dx.x, dy.y, dz.z), 0.08);
    q = mix(q, mu * 0.5 * vec3(dx.y + dy.x, dx.z + dz.x, dy.z + dz.y), 0.08);
    // There, too, everything is eased towards the calm outside, which soaks up sound.
    float inflow = 0.12 * pow(1.0 - min(float(c.x) / 10.0, 1.0), 2.0);
    float level = max(inflow, 0.12 * open);
    rho = mix(rho, 1.0, level);
    u = mix(u, vec3(wind, 0.0, 0.0), inflow);
    o0 = vec4(rho, u);
    o1 = vec4(p, q.x) * keep;
    o2 = vec4(q.yz * keep, 0.0, 0.0);
}`;

// The push of each cell's air on the car: whatever turns round at its
// surface gives twice its momentum (Ladd, 1994).
export const FORCE_FS = `${AIR}${LATTICE}
out vec4 force;
void main() {
    ivec2 at = ivec2(gl_FragCoord.xy);
    ivec2 tile = at / cells.xy;
    ivec3 c = ivec3(at - tile * cells.xy, tile.y * tiles.x + tile.x);
    force = vec4(0.0);
    if (c.z >= cells.z || c.x == 0 || c.x >= cells.x - 1 || c.y >= cells.y - 1 || c.z == 0 || c.z == cells.z - 1 || texelFetch(solid, at, 0).x > 0u) return;
    vec4 a = texelFetch(s0, at, 0), b = texelFetch(s1, at, 0), d = texelFetch(s2, at, 0);
    for (int i = 1; i < 19; i++) {
        ivec3 n = c + C[i];
        if (n.y < 0 || texelFetch(solid, slot(n), 0).x != 1u) continue;
        // Less the still air's own pressure, which cancels round a closed body but costs digits.
        force.xyz += 2.0 * (population(i, a, b, d) - W[i]) * vec3(C[i]);
        force.w += 1.0;
    }
}`;

// Adds up blocks of 8 × 8 texels.
export const SUM_FS = `#version 300 es
precision highp float;
uniform sampler2D source;
out vec4 sum;
void main() {
    ivec2 size = textureSize(source, 0);
    ivec2 at = ivec2(gl_FragCoord.xy) * 8;
    sum = vec4(0.0);
    for (int j = 0; j < 8; j++) for (int i = 0; i < 8; i++) {
        ivec2 p = at + ivec2(i, j);
        if (p.x < size.x && p.y < size.y) sum += texelFetch(source, p, 0);
    }
}`;

// Smoke: each dot drifts with the air, and starts again at its nozzle when it
// leaves. Dots leave a nozzle one after another, so together they draw the
// line smoke would.
export const DRIFT_FS = `${AIR}
uniform sampler2D dots;   // place (cells), age
uniform vec4 rake;        // first nozzle's height and sideways place, and the spaces between them
uniform ivec2 nozzles;
uniform float steps;
uniform float life;
uniform int start;
out vec4 dot_;
void main() {
    ivec2 at = ivec2(gl_FragCoord.xy);
    ivec2 size = textureSize(dots, 0);
    int n = at.y * size.x + at.x;
    int k = n % (nozzles.x * nozzles.y);
    vec3 home = vec3(1.5, rake.x + rake.z * float(k % nozzles.x), rake.y + rake.w * float(k / nozzles.x));
    float turn = float(n / (nozzles.x * nozzles.y)) / float(size.x * size.y / (nozzles.x * nozzles.y));
    if (start == 1) { dot_ = vec4(home, -turn * life); return; }
    vec4 p = texelFetch(dots, at, 0);
    p.w += steps;
    if (p.w < 0.0) { dot_ = vec4(home, p.w); return; }
    for (int i = 0; i < 2; i++) {
        vec3 half_ = p.xyz + airAt(p.xyz).yzw * steps * 0.25;
        p.xyz += airAt(half_).yzw * steps * 0.5;
    }
    if (p.w > life || p.x > float(cells.x) - 2.0) p = vec4(home, p.w - life);
    dot_ = p;
}`;

const PLACE = `
uniform mat4 viewProjection;
uniform float scale;    // cells to the car's length
uniform vec3 origin;    // the car's nose, in cells
vec3 world(vec3 cell) { return (cell - origin) / scale; }
vec3 ramp(float t) {
    t = clamp(t, 0.0, 1.0);
    vec3 a = vec3(0.16, 0.22, 0.55), b = vec3(0.10, 0.58, 0.60), c = vec3(0.98, 0.87, 0.30), d = vec3(0.95, 0.36, 0.20);
    return t < 0.4 ? mix(a, b, t / 0.4) : t < 0.75 ? mix(b, c, (t - 0.4) / 0.35) : mix(c, d, (t - 0.75) / 0.25);
}
vec3 signed_(float t) {
    t = clamp(t, -1.0, 1.0);
    vec3 mid = vec3(0.42, 0.44, 0.50);
    return t < 0.0 ? mix(mid, vec3(0.16, 0.45, 1.0), -t) : mix(mid, vec3(1.0, 0.33, 0.22), t);
}`;

export const DOT_VS = `${AIR}${PLACE}
uniform sampler2D dots;
uniform float pixels;
out vec4 vColour;
void main() {
    ivec2 size = textureSize(dots, 0);
    vec4 p = texelFetch(dots, ivec2(gl_VertexID % size.x, gl_VertexID / size.x), 0);
    gl_Position = viewProjection * vec4(world(p.xyz), 1.0);
    gl_PointSize = p.w < 0.0 ? 0.0 : max(1.6, 0.0095 * pixels / gl_Position.w);
    if (p.w < 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vColour = vec4(ramp(length(airAt(p.xyz).yzw) / wind * 0.62), 0.8);
}`;
export const DOT_FS = `#version 300 es
precision highp float;
in vec4 vColour;
out vec4 colour;
void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float a = vColour.a * smoothstep(1.0, 0.4, r);
    colour = vec4(vColour.rgb * a, a);
}`;

export const BODY_VS = `${AIR}${PLACE}
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
uniform vec3 offset;   // which car, in car lengths
uniform int painted;
out vec3 vNormal;
out vec3 vWorld;
out vec3 vTint;
void main() {
    vWorld = position + offset;
    vNormal = normal;
    // The pressure a cell or so off the surface: in a lattice gas it is a third of the density.
    vec3 p = vWorld * scale + origin + normal * 1.3;
    float cp = (airAt(p).x - 1.0) / 3.0 / (0.5 * wind * wind);
    vTint = painted == 1 ? signed_(cp * 0.9) : vec3(0.30, 0.32, 0.37);
    gl_Position = viewProjection * vec4(vWorld, 1.0);
}`;
export const BODY_FS = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vWorld;
in vec3 vTint;
uniform vec3 eye;
out vec4 colour;
void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(eye - vWorld);
    if (dot(n, v) < 0.0) n = -n;
    vec3 sun = normalize(vec3(-0.4, 0.85, 0.5));
    vec3 c = pow(vTint, vec3(2.2)) * (0.5 + 0.25 * n.y + 0.75 * max(dot(n, sun), 0.0));
    c += 0.25 * pow(max(dot(normalize(sun + v), n), 0.0), 60.0) + 0.05 * pow(1.0 - max(dot(n, v), 0.0), 4.0);
    colour = vec4(pow(c, vec3(1.0 / 2.2)), 1.0);
}`;

// A pane through the tunnel's middle, showing what the air is doing there.
export const SLICE_VS = `${AIR}${PLACE}
layout(location = 0) in vec3 position; // 0..1 along and up
out vec3 vCell;
void main() {
    vCell = vec3(position.xy * (vec2(cells.xy) - 1.0) + 0.5, float(cells.z) * 0.5);
    gl_Position = viewProjection * vec4(world(vCell), 1.0);
}`;
export const SLICE_FS = `${AIR}${PLACE}
in vec3 vCell;
uniform int show;
out vec4 colour;
void main() {
    ivec3 c = ivec3(vCell);
    if (texelFetch(solid, slot(c), 0).x > 0u) discard;
    vec4 a = airAt(vCell);
    vec3 t;
    float strong;
    if (show == 1) {
        float speed = length(a.yzw) / wind;
        t = ramp(speed * 0.62);
        strong = smoothstep(0.02, 0.3, abs(speed - 1.0));
    } else if (show == 2) {
        float cp = (a.x - 1.0) / 3.0 / (0.5 * wind * wind);
        t = signed_(cp * 1.2);
        strong = smoothstep(0.02, 0.4, abs(cp));
    } else {
        // Spin about the line across the car.
        float curl = (airAt(vCell + vec3(1, 0, 0)).z - airAt(vCell - vec3(1, 0, 0)).z - airAt(vCell + vec3(0, 1, 0)).y + airAt(vCell - vec3(0, 1, 0)).y) * 0.5 / wind;
        t = signed_(curl * 7.0);
        strong = smoothstep(0.01, 0.12, abs(curl));
    }
    float alpha = 0.15 + 0.75 * strong;
    colour = vec4(t * alpha, alpha);
}`;
