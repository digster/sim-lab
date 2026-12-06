// Subtract the pressure gradient: what is left has (nearly) no divergence.

void main() {
    ivec3 c = voxelOf(fragCoord);
    vec3 grad = vec3(
        FETCH(pressure, c + ivec3(1, 0, 0)).x - FETCH(pressure, c - ivec3(1, 0, 0)).x,
        FETCH(pressure, c + ivec3(0, 1, 0)).x - FETCH(pressure, c - ivec3(0, 1, 0)).x,
        FETCH(pressure, c + ivec3(0, 0, 1)).x - FETCH(pressure, c - ivec3(0, 0, 1)).x) * 0.5;
    vec3 u = FETCH(velocity, c).xyz - grad;
    if (c.x == 0 || c.x == N - 1 || c.z == 0 || c.z == N - 1 || c.y == 0) u = vec3(0.0);
    fragColor = vec4(u, 0.0);
}
