// The smoke: density (r) and temperature (g), carried along by the new
// velocity. The source adds both; heat fades quickly, smoke slowly, and
// near the open top the smoke thins out as it leaves.

void main() {
    ivec3 c = voxelOf(fragCoord);
    if (iStep == 0) {
        fragColor = vec4(0.0);
        return;
    }
    vec3 p = vec3(c) + 0.5;
    vec3 v = FETCH(projected, c).xyz;
    Slices back = slices(p - DT * v);
    vec2 s = SAMPLE(smoke, back).rg;
    float density = s.r * (1.0 - 0.04 * DT);
    float heat = s.g * exp(-1.2 * DT);
    vec4 src = source(p, float(iStep) * DT, scene);
    density = min(density + 1.5 * DT * src.w, 1.0);
    heat = max(heat, min(src.w, 1.0));
    density *= 1.0 - 0.15 * smoothstep(float(N) - 8.0, float(N), p.y);
    fragColor = vec4(density, heat, 0.0, 0.0);
}
