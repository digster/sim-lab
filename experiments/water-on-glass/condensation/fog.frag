// Condensation: the buffer pass. The buffer `condensed` (a quarter of the pane's
// resolution) remembers, for every spot of glass:
//
//   x  how long ago it was last wiped, in seconds (its fog's age)
//   y  water pushed there by a wipe, waiting at the edge of the stroke
//   z  the thin film a wipe leaves behind, drying in a few seconds
//
// Warm, humid air on cold glass condenses into droplets far too small to
// see: fog. Over time they grow and merge into larger ones, so how fog
// looks is a function of its age (see image.frag). Wiping clears a stroke
// back to age 0 and pushes the water it collects to the stroke's edge.

#define FOG(c) texelFetch(condensed, c, 0)

// A heart-shaped wipe someone left on the glass, for the opening picture:
// the distance to a heart curve (Quilez's heart SDF), in pane-height units.
float heart(vec2 p) {
    p.x = abs(p.x);
    if (p.y + p.x > 1.0) {
        return sqrt(dot(p - vec2(0.25, 0.75), p - vec2(0.25, 0.75))) - sqrt(2.0) / 4.0;
    }
    vec2 a = p - vec2(0.0, 1.0);
    vec2 b = p - 0.5 * max(p.x + p.y, 0.0);
    return sqrt(min(dot(a, a), dot(b, b))) * sign(p.x - p.y);
}

void main() {
    ivec2 c = ivec2(fragCoord);
    vec2 p = (fragCoord - 0.5 * iResolution.xy) / iResolution.y; // pane-height units, centred
    float brush = brushSize * iResolution.y;
    if (iStep == 0) {
        // Long-fogged glass, with a heart traced in it.
        float stroke = abs(heart(p * 3.2 + vec2(0.0, 0.55))) / 3.2;
        float wiped = smoothstep(0.022, 0.016, stroke);
        float rim = smoothstep(0.016, 0.022, stroke) * smoothstep(0.034, 0.024, stroke);
        fragColor = vec4(mix(regrow * 4.0, 0.0, wiped), rim * 0.8, wiped * 0.6, 0.0);
        return;
    }
    vec4 s = FOG(c);
    float dt = clamp(iTimeDelta, 0.0, 1.0 / 30.0);
    float age = s.x + dt;
    float edgeWater = s.y;
    float film = s.z * exp(-dt / 3.0);
    if (iMouse.z > 0.5 && iMouse.w > 0.5) {
        float d = distance(fragCoord, iMouse.xy);
        if (d < brush) {
            // Wiped: the fog and any beads are gathered up; a film remains.
            age = 0.0;
            edgeWater = 0.0;
            film = 1.0;
        } else if (d < brush * 1.35) {
            // The stroke's edge collects what was wiped, more from old fog.
            edgeWater = min(edgeWater + 0.05 * clamp(s.x / regrow, 0.0, 1.0), 1.5);
        }
    }
    fragColor = vec4(age, edgeWater, film, 0.0);
}
