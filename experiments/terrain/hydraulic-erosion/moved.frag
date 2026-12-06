// Hydraulic erosion, pass 3 of 4: carry the sediment and evaporate.
//
// Ground: it lost what the water dissolved and gained what it dropped, the
// change in sediment at this cell in pass 2, so b + s is conserved there.
// Sediment then moves with the water: what is here now is what was a
// step's travel upstream (semi-Lagrangian advection: look back along the
// velocity and interpolate between the four cells around that point).
// Water evaporates by a fixed fraction per step; its sediment stays and,
// once the water is still, settles.

float sedimentAt(vec2 p) {
    p = clamp(p, vec2(0.0), vec2(float(N - 1)));
    ivec2 i = ivec2(floor(p));
    vec2 f = p - vec2(i);
    ivec2 j = min(i + 1, ivec2(N - 1));
    float a = WATER(i).y;
    float b = WATER(ivec2(j.x, i.y)).y;
    float c = WATER(ivec2(i.x, j.y)).y;
    float d = WATER(j).y;
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void main() {
    ivec2 c = ivec2(fragCoord);
    if (iStep == 0) {
        fragColor = vec4(startingHeight(fragCoord / iResolution.xy), 0.0, 0.0, 0.0);
        return;
    }
    vec4 g = GROUND(c);
    vec4 w = WATER(c);
    float height = g.x + g.z - w.y;
    float carried = sedimentAt(vec2(c) - w.zw * DT / CELL);
    float depth = w.x * (1.0 - evaporation * DT);
    fragColor = vec4(height, depth, carried, 0.0);
}
