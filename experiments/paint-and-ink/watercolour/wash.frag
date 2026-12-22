// Third pass: the water. It runs downhill (over its own surface and the
// paper's), is slowed by the sheet, soaks in and dries. All the while it runs
// outwards, up to dry paper, which it does not cross. The pigment it brings there
// is the dark line round a dried wash.

void main() {
    if (iStep == 0) {
        fragColor = vec4(0.0);
        return;
    }
    ivec2 p = ivec2(fragCoord);
    vec4 w = washAt(p);
    vec4 r = washAt(p + ivec2(1, 0));
    vec4 l = washAt(p - ivec2(1, 0));
    vec4 t = washAt(p + ivec2(0, 1));
    vec4 b = washAt(p - ivec2(0, 1));
    vec4 under = texelFetch(sheet, p, 0);
    vec4 paint;
    float water;
    brushes(p, under.x, paint, water);
    if (water == 0.0 && w.w + r.w + l.w + t.w + b.w + w.z == 0.0) {
        fragColor = vec4(0.0);
        return;
    }
    float deep = w.z - (crossing(w, r, 0) - crossing(l, w, 0)) - (crossing(w, t, 1) - crossing(b, w, 1));

    // Dampness of the sheet: soaked up from what stands on it, and creeping sideways.
    float soak = deep > WET ? min(0.0025 * (1.0 - w.w), deep) : 0.0;
    float damp = w.w + soak * 3.5 + 0.05 * (r.w + l.w + t.w + b.w - 4.0 * w.w) - 0.0009 * drying;
    deep -= soak;
    if (deep > 0.0) deep -= min(0.00055 * drying, deep);

    deep = clamp(deep + 0.32 * water, 0.0, 1.5);
    damp = clamp(damp + 0.8 * water, 0.0, 1.0);
    if (deep < WET) deep = 0.0;

    // How it moves: down the slope of water and paper together, dragged by the sheet, smoothed by its own thickness.
    vec2 slope = 0.5 * vec2(r.z - l.z, t.z - b.z);
    vec2 rough = 0.10 * grain * under.yz;
    vec2 v = w.xy;
    vec2 mean = 0.25 * (r.xy + l.xy + t.xy + b.xy);
    v = mix(v, mean, 0.35);
    v += -0.42 * slope - 0.12 * rough + vec2(0.0, -0.0016 * tilt);
    v *= 1.0 - 0.055 - 0.02 / (deep + 0.05) * 0.1;
    v = clamp(v, vec2(-0.45), vec2(0.45));
    if (deep <= 0.0) v = vec2(0.0);
    fragColor = vec4(v, deep, damp);
}
