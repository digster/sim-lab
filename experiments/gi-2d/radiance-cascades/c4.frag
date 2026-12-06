// Radiance Cascades, cascade 4 (the top): each texel traces its direction
// from 170 texels out to wherever the ray ends. Nothing above to merge.

void main() {
    fragColor = intervalRadiance(4, ivec2(fragCoord));
}
