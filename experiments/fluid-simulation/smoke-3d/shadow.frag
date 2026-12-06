// How much light reaches each voxel: march towards the light through the
// smoke and add up its density. Done once a step for the whole volume, so
// the image pass needs a single read per sample instead of a ray of its own.

void main() {
    ivec3 c = voxelOf(fragCoord);
    vec3 p = vec3(c) + 0.5;
    float sum = 0.0;
    for (int i = 1; i <= 24; i++) {
        vec3 q = p + LIGHT * (2.0 * float(i));
        if (any(lessThan(q, vec3(0.0))) || any(greaterThan(q, vec3(float(N))))) break;
        Slices s = slices(q);
        sum += SAMPLE(smoke, s).r * 2.0;
    }
    fragColor = vec4(exp(-0.35 * thickness * sum), 0.0, 0.0, 0.0);
}
