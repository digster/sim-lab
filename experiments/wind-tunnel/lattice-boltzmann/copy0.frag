// Lattice Boltzmann: copy f0 as the last step left it, so that the update
// passes (which run after) read the previous step's populations.

void main() {
    fragColor = texelFetch(f0, ivec2(fragCoord), 0);
}
