// The pressure that removes the divergence: solve ∇²p = ∇ · u by Jacobi
// iterations (repeated 20 times a step, starting from last step's answer).
// At the walls the outside neighbour is the voxel itself (zero gradient);
// at the open top the pressure is held at zero, so smoke can leave.

void main() {
    ivec3 c = voxelOf(fragCoord);
    if (c.y == N - 1) {
        fragColor = vec4(0.0);
        return;
    }
    float sum = FETCH(pressure, c + ivec3(1, 0, 0)).x + FETCH(pressure, c - ivec3(1, 0, 0)).x
              + FETCH(pressure, c + ivec3(0, 1, 0)).x + FETCH(pressure, c - ivec3(0, 1, 0)).x
              + FETCH(pressure, c + ivec3(0, 0, 1)).x + FETCH(pressure, c - ivec3(0, 0, 1)).x;
    fragColor = vec4((sum - FETCH(divergence, c).x) / 6.0, 0.0, 0.0, 0.0);
}
