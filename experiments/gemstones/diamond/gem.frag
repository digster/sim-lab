// Diamond: a round brilliant traced through its facets, once per
// wavelength.
//
// A diamond's look has three parts, and each comes from the optics:
// - **Brilliance**: its index (2.42) gives a critical angle of only 24°, so
//   light entering the crown is totally reflected by the pavilion facets
//   and sent back up out of the top, instead of leaking out of the bottom.
//   That is what the cut's angles are for.
// - **Fire**: its dispersion (Abbe number 55) splits that returned light
//   into colours, more visibly the longer the path inside.
// - **Scintillation**: as the stone or the viewer moves, small bright
//   reflections of the lights flash on and off.
//
// Each pixel traces the stone (traceStone in ../shared/facets.glsl) once
// for each of `wavelengths` wavelengths spread over 380–720 nm (jittered
// per pixel), with that wavelength's index from Cauchy's equation around the
// d-line (as in Glass' Dispersion), and sums them through the wavelengths'
// colours. The studio and turntable are in ../shared/gem.glsl.

void main() {
    buildCut();
    Ray world = cameraRay(fragCoord);
    Ray r = toStone(world);
    float t;
    vec3 n;
    if (!enterStone(r, t, n)) {
        fragColor = vec4(finish(studio(world.dir)), 1.0);
        return;
    }
    vec3 col = vec3(0.0);
    float leaked = 0.0;
    float jitter = hash12(fragCoord);
    int count = max(wavelengths, 1);
    for (int i = 0; i < 16; i++) {
        if (i >= count) {
            break;
        }
        float nm = mix(380.0, 720.0, (float(i) + jitter) / float(count));
        float um = nm / 1000.0;
        float eta = ior + dispersion * (1.0 / (um * um) - 1.0 / (0.5876 * 0.5876));
        float leak;
        col += traceStone(r, t, n, eta, vec3(0.0), bounces, leak) * wavelengthColor(nm);
        leaked += leak;
    }
    col /= float(count);
    if (show == 1) {
        // The share of the light entering here that leaks out through the
        // pavilion instead of coming back up: white is all of it.
        fragColor = vec4(vec3(leaked / float(count)), 1.0);
        return;
    }
    fragColor = vec4(finish(col), 1.0);
}
