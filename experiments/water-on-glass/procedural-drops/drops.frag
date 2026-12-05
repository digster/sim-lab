// Procedural drops: rain on a window with no memory at all. Every frame the
// water is worked out afresh from the time and a hash of position, the way
// rain-on-window shaders in games and demos do it.
//
// The pane is split into cells. In each cell of a coarse grid one drop
// slides down, stopping and starting (stick-slip: the surface pins a drop
// until enough water pushes it), wobbling sideways, and leaving a trail of
// droplets and a clear, wet path through the fog above it. A fine grid of
// small droplets sits still, appearing as rain lands and vanishing when a
// sliding drop's trail passes. Each drop is a paraboloid lens; the slope
// for window() comes from finite differences of the height. Nothing is
// remembered from one frame to the next, so nothing really merges: a drop
// that "collects" droplets just hides them. See README.md.

// Stick-slip: time to progress, with `k` pauses per life. Monotonic, since
// its derivative 1 − cos(2πk·t) is never negative.
float stickSlip(float t, float k) {
    return t - sin(2.0 * PI * k * t) / (2.0 * PI * k);
}

// A paraboloid lens of radius r at offset d from its centre: its height
// (r at the centre, 0 at the edge).
float lens(vec2 d, float r) {
    return max(r * (1.0 - dot(d, d) / (r * r)), 0.0);
}

// One layer of sliding drops. `p` is in pane units (height 1), `size` the
// cell width. Returns the water height (x) and how wet the glass is (y).
vec2 slidingLayer(vec2 p, float size, float t, float salt) {
    const vec2 CELL = vec2(1.0, 3.0); // cells three times taller than wide
    vec2 q = p / (size * CELL);
    vec2 id = floor(q);
    vec2 f = (fract(q) - 0.5) * CELL; // in cell widths, y up
    float n = hash(id + salt);
    // Fewer drops when it rains less.
    if (n > rain) {
        return vec2(0.0);
    }
    float life = fract(t * speed * (0.08 + 0.05 * n) + n * 7.0);
    // A drop is drawn only inside its own cell, so its whole path keeps it
    // clear of the cell's edges: at most 1.05 widths above or below the
    // centre, 0.19 to either side, with a radius of at most 0.29.
    float y = (0.5 - stickSlip(life, 3.0)) * 2.1;
    float wiggle = 0.06 * sin(y * 4.0 + n * 40.0) + 0.03 * sin(y * 11.0 + n * 13.0);
    float x = (n - 0.5) * 0.2 + wiggle;
    float r = 0.22 * (0.7 + 0.6 * hash(id + salt + 3.1));
    // A sliding drop is a little longer than wide, its tail at the top.
    vec2 d = f - vec2(x, y);
    d.y *= d.y > 0.0 ? 0.75 : 1.1;
    float height = lens(d, r);

    // The trail: above the drop, along the path it took.
    float above = f.y - y;
    float pathX = (n - 0.5) * 0.2 + 0.06 * sin(f.y * 4.0 + n * 40.0) + 0.03 * sin(f.y * 11.0 + n * 13.0);
    float inTrail = step(0.0, above) * smoothstep(2.1, 0.0, above);
    // Droplets left behind every 0.18 cell widths, smaller further up.
    float slot = floor(f.y / 0.18);
    vec2 dd = vec2(f.x - pathX, f.y - (slot + 0.5) * 0.18);
    float rd = 0.06 * hash(id + slot + salt) * inTrail * (1.0 - life * 0.6);
    height = max(height, lens(dd, rd) * step(0.1, above));
    float wet = inTrail * smoothstep(0.16, 0.06, abs(f.x - pathX)) * (1.0 - life);
    return vec2(height * size, max(wet, step(0.001, height)));
}

// Small still droplets on a fine grid: each appears, grows a little as more
// rain lands, and vanishes when `wiped` (a passing trail).
float stillDroplets(vec2 p, float size, float t, float wiped) {
    vec2 q = p / size;
    vec2 id = floor(q);
    vec2 f = fract(q) - 0.5;
    // Kept clear of the cell's edges, like the sliding drops.
    vec2 at = (hash2(id) - 0.5) * 0.4;
    float life = fract(t * 0.05 * speed + hash(id + 1.7));
    float r = 0.28 * hash(id + 2.3) * smoothstep(0.0, 0.25, life) * step(hash(id + 4.1), rain);
    return lens(f - at, r) * size * (1.0 - wiped);
}

// All the water: two layers of sliding drops and one of still droplets.
// Returns the height (x) and wetness (y).
vec2 water(vec2 p) {
    float t = iTime;
    vec2 big = slidingLayer(p, 0.11, t, 0.0);
    vec2 small = slidingLayer(p * 1.0 + vec2(0.37, 0.0), 0.06, t * 1.3, 11.0);
    float wet = max(big.y, small.y);
    float still = stillDroplets(p, 0.025, t, wet);
    return vec2(max(max(big.x, small.x), still), wet);
}

void main() {
    vec2 p = fragCoord / iResolution.y;
    float e = 1.0 / iResolution.y;
    vec2 w = water(p);
    // The surface's slope from two more height samples, one pixel away.
    vec2 slope = vec2(water(p + vec2(e, 0.0)).x - w.x, water(p + vec2(0.0, e)).x - w.x) / e;
    float fogAmount = fog * (1.0 - w.y);
    if (show == 1) {
        fragColor = vec4(vec3(w.x * 40.0), 1.0);
        return;
    }
    if (show == 2) {
        fragColor = vec4(0.5 + 0.25 * slope, 0.5, 1.0);
        return;
    }
    vec3 col = window(fragCoord, slope, fogAmount);
    fragColor = vec4(col, 1.0);
}
