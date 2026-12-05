// Condensation: the image pass. How the glass looks follows from the age of
// its fog (the buffer `condensed`, see fog.frag):
//
// - Young fog is droplets too small to see: an even haze (window()'s fog).
// - As it ages, droplets grow and merge (coalescence): they become visible
//   as tiny lenses, each with a bright dot of the street in it, and clear
//   gaps open between them, so old fog is sparkly and a little see-through.
// - Water pushed to a wipe's edge sits there as a row of larger beads.
// - A fresh wipe is clear glass under a drying film with faint streaks.
//
// Droplets come from a jittered grid (each cell one droplet), its cell size
// growing with the fog's age; the window is ../shared/window.glsl.

// The fog buffer, bilinear (it is 32-bit float, so read texel by texel).
vec4 fogAt(vec2 uv) {
    ivec2 size = textureSize(condensed, 0);
    vec2 g = uv * vec2(size) - 0.5;
    ivec2 a = clamp(ivec2(floor(g)), ivec2(0), size - 1);
    ivec2 b = clamp(a + 1, ivec2(0), size - 1);
    vec2 f = fract(g);
    return mix(mix(texelFetch(condensed, a, 0), texelFetch(condensed, ivec2(b.x, a.y), 0), f.x),
        mix(texelFetch(condensed, ivec2(a.x, b.y), 0), texelFetch(condensed, b, 0), f.x), f.y);
}

// Droplets on a grid of `cell` pixels: each cell holds one, jittered, with
// radius `fill` of the cell (varied a little). Returns the slope of the
// lens under the pixel (zero between droplets) in z = 1 if in a droplet.
vec3 droplets(vec2 pixel, float cell, float fill, float salt) {
    vec2 q = pixel / cell;
    vec2 id = floor(q);
    vec3 best = vec3(0.0);
    float tallest = 0.0;
    for (int dy = -1; dy <= 1; dy++) {
        for (int dx = -1; dx <= 1; dx++) {
            vec2 n = id + vec2(dx, dy);
            vec2 centre = n + 0.5 + (hash2(n + salt) - 0.5) * 0.9;
            // Sizes vary a lot, and some cells hold no droplet at all.
            float size = hash(n + salt + 3.7);
            float r = fill * (0.35 + 0.75 * size * size) * step(0.15, hash(n + salt + 9.1));
            vec2 d = q - centre;
            float h = r * (1.0 - dot(d, d) / max(r * r, 1e-6));
            if (h > tallest) {
                tallest = h;
                best = vec3(-2.0 * d / r, 1.0);
            }
        }
    }
    return best;
}

void main() {
    vec2 uv = fragCoord / iResolution.xy;
    vec4 state = fogAt(uv);
    float age = state.x;
    float density = smoothstep(0.0, regrow, age);
    // How far droplets have grown, from fine haze to visible lenses.
    float coarse = smoothstep(regrow * 0.5, regrow * 4.0, age);
    float points = iResolution.z;
    float cell = mix(1.5, 5.0, coarse) * points;
    // Two overlapping grids of droplets at different scales, so the
    // pattern has no visible rows.
    vec3 micro = droplets(fragCoord, cell, 0.45, 0.0);
    vec3 second = droplets(fragCoord + 17.0, cell * 1.7, 0.4, 5.0);
    if (second.z > 0.0 && (micro.z == 0.0 || length(second.xy) < length(micro.xy))) {
        micro = second;
    }
    // Droplets show once they are big enough to see.
    float visible = density * coarse * micro.z;

    // Beads at the edge of a wipe: larger droplets where water was pushed.
    vec3 bead = droplets(fragCoord, 16.0 * points, 0.55 * sqrt(clamp(state.y, 0.0, 1.0)), 21.0);
    float beaded = step(0.05, state.y) * bead.z;

    // The film a wipe leaves: faint horizontal streaks from the hand.
    float streak = sin(fragCoord.y / points * 0.9 + sin(fragCoord.x / points * 0.03) * 3.0);
    vec2 slope = vec2(0.0, streak * 0.05 * state.z);
    slope += micro.xy * visible * 0.6;
    if (beaded > 0.0) {
        slope = bead.xy;
    }

    // The haze: everywhere fog is, less of it in the gaps of coarse fog.
    float haze = density * mix(1.0, 0.65, coarse) * (1.0 - 0.6 * visible) * (1.0 - beaded);
    if (show == 1) {
        fragColor = vec4(vec3(clamp(age / (regrow * 4.0), 0.0, 1.0)), 1.0);
        return;
    }
    fragColor = vec4(window(fragCoord, slope, haze * fog), 1.0);
}
