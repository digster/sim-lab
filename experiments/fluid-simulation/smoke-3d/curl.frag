// The curl of last step's velocity (its rotation, ω = ∇ × u), and its
// length, for vorticity confinement in velocity.frag.

void main() {
    ivec3 c = voxelOf(fragCoord);
    vec3 dx = (FETCH(projected, c + ivec3(1, 0, 0)).xyz - FETCH(projected, c - ivec3(1, 0, 0)).xyz) * 0.5;
    vec3 dy = (FETCH(projected, c + ivec3(0, 1, 0)).xyz - FETCH(projected, c - ivec3(0, 1, 0)).xyz) * 0.5;
    vec3 dz = (FETCH(projected, c + ivec3(0, 0, 1)).xyz - FETCH(projected, c - ivec3(0, 0, 1)).xyz) * 0.5;
    vec3 w = vec3(dy.z - dz.y, dz.x - dx.z, dx.y - dy.x);
    fragColor = vec4(w, length(w));
}
