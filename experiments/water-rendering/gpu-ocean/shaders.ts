// The ocean's shaders: the transform, and drawing the sea, its bed, the sky
// and what floats, from above the water or below it.

import { SKY } from "../shared/sky.ts";

export const FULL_VS = `#version 300 es
layout(location = 0) in vec3 position;
out vec2 uv;
void main() { uv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// The waves at time t, as four complex pictures: each holds two of the eight
// real fields wanted (f + i g transforms into f in the real part and g in
// the imaginary one, because both come out real).
export const EVOLVE_FS = `#version 300 es
precision highp float;
uniform sampler2D start;
uniform float tile;
uniform float time;
layout(location = 0) out vec4 a; // x-displacement + i z-displacement, height + i dDx/dz
layout(location = 1) out vec4 b; // slope x + i slope z, dDx/dx + i dDz/dz
vec2 times(vec2 p, vec2 q) { return vec2(p.x * q.x - p.y * q.y, p.x * q.y + p.y * q.x); }
vec2 i(vec2 p) { return vec2(-p.y, p.x); }
void main() {
    ivec2 n = textureSize(start, 0);
    ivec2 at = ivec2(gl_FragCoord.xy);
    ivec2 mirror = (n - at) % n;
    vec2 k = vec2(at - ivec2(greaterThanEqual(at, n / 2)) * n) * 6.28318530718 / tile;
    float len = max(length(k), 1e-6);
    float w = sqrt(9.81 * len) * time;
    vec2 e = vec2(cos(w), sin(w));
    vec2 p = texelFetch(start, at, 0).xy;
    vec2 q = texelFetch(start, mirror, 0).xy;
    vec2 h = times(p, e) + times(vec2(q.x, -q.y), vec2(e.x, -e.y));
    vec2 u = k / len;
    // Water moves sideways towards the crests, i k/|k| h, which sharpens them and widens the troughs.
    vec2 dx = i(h) * u.x;
    vec2 dz = i(h) * u.y;
    a = vec4(dx + i(dz), h - i(h * u.x * k.y));
    b = vec4(i(h) * k.x + i(i(h) * k.y), -h * u.x * k.x - i(h * u.y * k.y));
}`;

// One pass of a Stockham transform along x or y: pairs of values half a
// picture apart are combined with a twist, and written in order, so no
// shuffling is needed. log2(256) = 8 passes each way.
export const FFT_FS = `#version 300 es
precision highp float;
uniform sampler2D inA;
uniform sampler2D inB;
uniform int span;     // 2, 4, 8, … 256
uniform int across;   // 1: along x
layout(location = 0) out vec4 a;
layout(location = 1) out vec4 b;
vec4 twist(vec4 v, vec2 w) { return vec4(v.x * w.x - v.y * w.y, v.x * w.y + v.y * w.x, v.z * w.x - v.w * w.y, v.z * w.y + v.w * w.x); }
void main() {
    ivec2 at = ivec2(gl_FragCoord.xy);
    int n = textureSize(inA, 0).x;
    int k = across == 1 ? at.x : at.y;
    int from = (k / span) * (span / 2) + k % (span / 2);
    ivec2 p = across == 1 ? ivec2(from, at.y) : ivec2(at.x, from);
    ivec2 q = across == 1 ? ivec2(from + n / 2, at.y) : ivec2(at.x, from + n / 2);
    float angle = 6.28318530718 * float(k) / float(span);
    vec2 w = vec2(cos(angle), sin(angle));
    a = texelFetch(inA, p, 0) + twist(texelFetch(inA, q, 0), w);
    b = texelFetch(inB, p, 0) + twist(texelFetch(inB, q, 0), w);
}`;

// The transformed fields as the drawing wants them: how far each point of
// still water has moved; the surface's slopes; and foam. Where the sideways
// motion squeezes the surface to nothing (its Jacobian falls towards zero)
// a crest has folded over: a breaking wave. Foam appears there, and fades.
export const ASSEMBLE_FS = `#version 300 es
precision highp float;
uniform sampler2D inA;
uniform sampler2D inB;
uniform sampler2D before;
uniform float choppy;
uniform float breaking;
uniform float fade;
layout(location = 0) out vec4 moved;
layout(location = 1) out vec4 slopes;
void main() {
    ivec2 at = ivec2(gl_FragCoord.xy);
    vec4 a = texelFetch(inA, at, 0);
    vec4 b = texelFetch(inB, at, 0);
    float xx = 1.0 + choppy * b.z;
    float zz = 1.0 + choppy * b.w;
    float xz = choppy * a.w;
    float jacobian = xx * zz - xz * xz;
    moved = vec4(choppy * a.x, a.z, choppy * a.y, jacobian);
    float foam = clamp((breaking - jacobian) * 5.0, 0.0, 1.0);
    foam = max(foam, texelFetch(before, at, 0).z * fade);
    slopes = vec4(b.x / max(xx, 0.35), b.y / max(zz, 0.35), foam, 1.0);
}`;

/** What every drawing shader knows: the sky, the water's fields, and which side of the surface a pixel starts on. */
export const COMMON = `#version 300 es
precision highp float;
uniform vec3 eye;
uniform mat4 viewProjection;
uniform mat4 fromClip;
uniform sampler2D moved0;
uniform sampler2D moved1;
uniform sampler2D slopes0;
uniform sampler2D slopes1;
uniform vec2 tiles;
uniform float bed;       // depth of the sea bed (m)
uniform vec3 clarity;    // how far each colour of light goes in the water, as 1/m
uniform vec2 pane;
const vec3 DEEP = vec3(0.010, 0.066, 0.098);
${SKY}
vec3 movedAt(vec2 p, float lod) { return textureLod(moved0, p / tiles.x, lod).xyz + textureLod(moved1, p / tiles.y, lod + 3.0).xyz; }
// The surface above a point, with the sideways motion undone.
float surfaceAt(vec2 p) {
    vec2 q = p;
    for (int i = 0; i < 3; i++) q = p - movedAt(q, 0.0).xz;
    return movedAt(q, 0.0).y;
}
// Whether the light into this pixel comes through water: is the glass in front of the lens under?
bool under(vec2 pixel) {
    vec4 far = fromClip * vec4(pixel / pane * 2.0 - 1.0, 0.0, 1.0);
    vec3 p = eye + normalize(far.xyz / far.w - eye) * 0.35;
    if (abs(p.y) > 12.0) return p.y < 0.0;
    return p.y < surfaceAt(p.xz);
}
// Light on its way through d metres of water: some is lost, some of the sun's is added.
vec3 through(vec3 c, float d, vec3 dir) {
    vec3 lost = exp(-clarity * d);
    float to = 0.5 + 0.5 * dot(dir, sun);
    vec3 glow = DEEP * (1.2 + 2.2 * max(dir.y, 0.0) + 2.0 * pow(to, 6.0)) * (0.35 + 0.65 * smoothstep(-0.05, 0.4, sun.y));
    return c * lost + glow * (1.0 - lost);
}
// Sunlight gathered and spread by the waves above: bright where the surface bends it together.
float caustic(vec3 p, float lod) {
    vec3 down = refract(-sun, vec3(0.0, 1.0, 0.0), 0.75);
    vec2 q = p.xz + down.xz / max(-down.y, 0.2) * p.y;
    float e = 0.45;
    vec2 a = textureLod(slopes1, (q + vec2(e, 0.0)) / tiles.y, lod).xy - textureLod(slopes1, (q - vec2(e, 0.0)) / tiles.y, lod).xy;
    vec2 b = textureLod(slopes1, (q + vec2(0.0, e)) / tiles.y, lod).xy - textureLod(slopes1, (q - vec2(0.0, e)) / tiles.y, lod).xy;
    float reach = clamp(-p.y, 0.0, 9.0) * 0.25;
    float squeeze = (1.0 + reach * a.x / (2.0 * e)) * (1.0 + reach * b.y / (2.0 * e)) - reach * reach * a.y * b.x / (4.0 * e * e);
    return min(1.0 / max(abs(squeeze), 0.16), 6.0);
}
`;

export const BACK_VS = `#version 300 es
layout(location = 0) in vec3 position;
void main() { gl_Position = vec4(position.xy, 0.99999, 1.0); }`;

// Behind everything: the sky; or, for pixels under water, the sea bed and the
// shafts of light the waves let down.
export const BACK_FS = `${COMMON}
out vec4 colour;
void main() {
    vec4 far = fromClip * vec4(gl_FragCoord.xy / pane * 2.0 - 1.0, 0.0, 1.0);
    vec3 d = normalize(far.xyz / far.w - eye);
    if (!under(gl_FragCoord.xy)) {
        colour = vec4(display(sky(d) + disc(d)), 1.0);
        return;
    }
    vec3 c = vec3(0.0);
    float t = 400.0;
    if (d.y < -0.002) {
        t = (-bed - eye.y) / d.y;
        vec3 p = eye + d * t;
        float ripple = 0.5 + 0.5 * sin(p.x * 2.1 + 1.7 * sin(p.z * 0.33) + 0.6 * sin(p.x * 0.21));
        vec3 sand = vec3(0.52, 0.45, 0.32) * (0.78 + 0.22 * ripple);
        c = sand * exp(-clarity * bed) * (0.4 + 1.5 * SUNLIGHT() / 7.0 * max(sun.y, 0.05) * caustic(p, log2(max(t, 8.0) / 8.0)));
    }
    c = through(c, t, d);
    // Shafts: the same gathered light, met along the way through the water.
    float shafts = 0.0;
    float reach = min(t, 26.0);
    for (int i = 0; i < 12; i++) {
        float s = (float(i) + 0.5 + 0.4 * fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.5)) / 12.0 * reach;
        vec3 p = eye + d * s;
        if (p.y < 0.0) shafts += (caustic(p, 1.0) - 0.9) * exp(-0.12 * s + 0.1 * p.y);
    }
    c += max(shafts, 0.0) * SUNLIGHT() * vec3(0.05, 0.12, 0.13) * 0.09 * pow(0.5 + 0.5 * dot(d, sun), 3.0) * reach / 12.0;
    colour = vec4(display(c), 1.0);
}`;

export const WATER_VS = `${COMMON}
layout(location = 0) in vec3 position; // a ring's angle as cos and sin, and its number, 0..1
out vec3 vWorld;
out vec2 vStill;
void main() {
    // Rings round the camera, close together near it and far apart at the horizon.
    float r = 0.4 * exp(position.z * 9.2);
    vec2 p = eye.xz + position.xy * r;
    float lod = max(0.0, log2(r * 0.03 * 256.0 / tiles.x));
    vec3 d = movedAt(p, lod);
    float calm = 1.0 - smoothstep(900.0, 3000.0, r);
    vStill = p;
    vWorld = vec3(p.x, 0.0, p.y) + d * calm;
    gl_Position = viewProjection * vec4(vWorld, 1.0);
}`;

export const WATER_FS = `${COMMON}
in vec3 vWorld;
in vec2 vStill;
uniform float whiteness;
out vec4 colour;
float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
    vec3 to = vWorld - eye;
    float dist = length(to);
    vec3 v = -to / dist;
    vec4 s0 = texture(slopes0, vStill / tiles.x);
    vec4 s1 = texture(slopes1, vStill / tiles.y);
    // Small waves are lost to the eye with distance, and turn into roughness.
    float fine = exp(-dist / 160.0);
    vec2 slope = s0.xy + s1.xy * fine;
    slope *= 1.0 - 0.75 * smoothstep(300.0, 2500.0, dist);
    vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
    float rough = mix(0.22, 0.055, fine);
    if (under(gl_FragCoord.xy)) {
        // From below: a window on the sky straight up, a mirror of the deep further out (Snell's window).
        n = -n;
        float c = max(dot(n, v), 0.0);
        vec3 out_ = refract(-v, n, 1.333);
        vec3 r = reflect(-v, n);
        vec3 mirror = DEEP * (1.6 + 1.2 * max(-r.y, 0.0));
        vec3 light = mirror;
        if (dot(out_, out_) > 0.5) {
            float f = 0.02 + 0.98 * pow(1.0 - max(dot(-n, out_), 0.0), 5.0);
            light = mix(sky(out_) + 0.35 * disc(out_), mirror, f);
        }
        light = mix(light, vec3(0.7, 0.85, 0.85) * (0.3 + 0.5 * max(sun.y, 0.0)), 0.7 * clamp(s0.z + s1.z * 0.6, 0.0, 1.0) * whiteness);
        colour = vec4(display(through(light, dist, -v)), 1.0);
        return;
    }
    if (dot(n, v) < 0.02) n = normalize(n + v * (0.02 - dot(n, v)));
    float nv = max(dot(n, v), 0.02);
    // Rough water shows less of a mirror at a glance than a flat one (Bruneton et al., 2010).
    float fresnel = 0.02 + 0.98 * pow(1.0 - nv, 5.0 * exp(-2.69 * rough)) / (1.0 + 22.7 * pow(rough, 1.5));
    vec3 r = reflect(-v, n);
    r.y = abs(r.y);
    vec3 c = sky(normalize(r + vec3(0.0, rough * 0.35, 0.0))) * fresnel;
    // The sun's glitter: facets tilted just so.
    vec3 h = normalize(sun + v);
    float nh = max(dot(n, h), 0.0);
    float a2 = rough * rough;
    float facets = a2 / (3.14159 * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0));
    float hv = max(dot(h, v), 0.0);
    c += SUNLIGHT() * facets * (0.02 + 0.98 * pow(1.0 - hv, 5.0)) * max(dot(n, sun), 0.0) / (4.0 * nv + 0.1) * smoothstep(-0.02, 0.05, sun.y);
    // Light that went in and came out again: more through thin crests lit from behind.
    float crest = max(vWorld.y, 0.0);
    float behind = pow(max(dot(sun, -v), 0.0), 3.0);
    vec3 green = vec3(0.02, 0.17, 0.15);
    vec3 body = DEEP * (0.7 + 0.6 * max(dot(n, sun), 0.0)) + green * (0.28 * crest * behind + 0.05 * crest + 0.12 * pow(nv, 2.0)) * SUNLIGHT() / 7.0;
    c += body * (1.0 - fresnel);
    // Foam, broken up into lace as it ages.
    float foam = clamp(s0.z * 1.15 + s1.z * 0.35 * fine, 0.0, 1.0) * whiteness;
    float lace = 0.55 * noise(vStill * 2.3) + 0.3 * noise(vStill * 6.1) + 0.15 * noise(vStill * 15.0);
    foam = smoothstep(lace * 0.95, lace * 0.95 + 0.35, foam);
    vec3 white = vec3(0.86, 0.9, 0.92) * (0.42 * sky(vec3(0.0, 1.0, 0.0)) + 0.3 + 0.1 * SUNLIGHT() * max(dot(n, sun), 0.0));
    c = mix(c, white, foam * (0.35 + 0.65 * fine + 0.2));
    // Haze towards the horizon.
    vec3 haze = sky(normalize(vec3(to.x, 0.0, to.z)));
    c = mix(haze, c, exp(-dist / 1900.0));
    colour = vec4(display(c), 1.0);
}`;

export const THING_VS = `${COMMON}
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec3 tint;
uniform mat4 model;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vTint;
void main() {
    vec4 w = model * vec4(position, 1.0);
    vWorld = w.xyz;
    vNormal = mat3(model) * normal;
    vTint = tint;
    gl_Position = viewProjection * w;
}`;

export const THING_FS = `${COMMON}
in vec3 vWorld;
in vec3 vNormal;
in vec3 vTint;
out vec4 colour;
void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(eye - vWorld);
    if (dot(n, v) < 0.0) n = -n;
    vec3 base = pow(vTint, vec3(1.8));
    float depth = surfaceAt(vWorld.xz) - vWorld.y;
    bool wet = depth > -0.12;
    if (wet) base *= 0.55;
    vec3 light = 0.75 * mix(vec3(0.22, 0.28, 0.3), 0.6 * sky(vec3(0.0, 1.0, 0.0)) + 0.4 * sky(vec3(n.x, 0.1, n.z)), 0.5 + 0.5 * n.y) + 0.42 * SUNLIGHT() * max(dot(n, sun), 0.0);
    if (depth > 0.0) light = light * exp(-clarity * depth) * (depth > 0.0 ? mix(1.0, caustic(vWorld, 0.0), 0.4) : 1.0);
    vec3 c = base * light;
    vec3 h = normalize(sun + v);
    c += SUNLIGHT() * (wet ? 0.35 : 0.06) * pow(max(dot(n, h), 0.0), 70.0) * step(depth, 0.0);
    float dist = length(eye - vWorld);
    if (under(gl_FragCoord.xy)) c = through(c, dist, -v);
    else if (depth > 0.0) c = through(c, depth * 1.6, -v);
    colour = vec4(display(c), 1.0);
}`;
