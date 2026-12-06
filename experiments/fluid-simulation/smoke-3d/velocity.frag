// The velocity, step one: carried along by itself (semi-Lagrangian: look
// back along the flow and take what was there), then pushed by buoyancy
// (hot smoke rises, its weight pulls down), by vorticity confinement
// (which feeds back the small swirls that interpolation smooths away),
// and by the source. Walls and floor stop it.

void main() {
    ivec3 c = voxelOf(fragCoord);
    if (iStep == 0) {
        fragColor = vec4(0.0);
        return;
    }
    vec3 p = vec3(c) + 0.5;
    vec3 v = FETCH(projected, c).xyz;
    Slices back = slices(p - DT * v);
    vec3 u = SAMPLE(projected, back).xyz;

    // Buoyancy: temperature (g) up, density (r) down.
    vec4 smoke0 = FETCH(smoke, c);
    u.y += DT * (25.0 * buoyancy * smoke0.g - 4.0 * smoke0.r);

    // Vorticity confinement: push across the gradient of |ω|, round ω.
    vec3 w = FETCH(curl, c).xyz;
    vec3 grad = vec3(
        FETCH(curl, c + ivec3(1, 0, 0)).w - FETCH(curl, c - ivec3(1, 0, 0)).w,
        FETCH(curl, c + ivec3(0, 1, 0)).w - FETCH(curl, c - ivec3(0, 1, 0)).w,
        FETCH(curl, c + ivec3(0, 0, 1)).w - FETCH(curl, c - ivec3(0, 0, 1)).w) * 0.5;
    float g = length(grad);
    if (g > 1e-5) u += DT * swirl * cross(grad / g, w);

    // The source, with a little noise so the plume does not stay symmetric.
    float t = float(iStep) * DT;
    vec4 s = source(p, t, scene);
    vec3 jitter = vec3(hash(p + t), hash(p.zxy - t), hash(p.yzx + 2.0 * t)) - 0.5;
    u += DT * (s.xyz * 3.0 + min(s.w, 1.0) * jitter * 120.0);

    // Side walls and floor: no flow through or along them. The top is open.
    if (c.x == 0 || c.x == N - 1 || c.z == 0 || c.z == N - 1 || c.y == 0) u = vec3(0.0);
    fragColor = vec4(u, 0.0);
}
