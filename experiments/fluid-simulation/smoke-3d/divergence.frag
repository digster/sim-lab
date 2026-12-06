// How much flow leaves each voxel (∇ · u): zero for an incompressible fluid.
// The pressure solve makes it so.

void main() {
    ivec3 c = voxelOf(fragCoord);
    float d = (FETCH(velocity, c + ivec3(1, 0, 0)).x - FETCH(velocity, c - ivec3(1, 0, 0)).x
             + FETCH(velocity, c + ivec3(0, 1, 0)).y - FETCH(velocity, c - ivec3(0, 1, 0)).y
             + FETCH(velocity, c + ivec3(0, 0, 1)).z - FETCH(velocity, c - ivec3(0, 0, 1)).z) * 0.5;
    fragColor = vec4(d, 0.0, 0.0, 0.0);
}
