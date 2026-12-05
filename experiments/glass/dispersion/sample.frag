// Dispersion: the buffer pass. Each step traces one path per pixel, for one
// wavelength of light, and adds it to `accum` (the image is
// ../shared/display.frag, the scene ../shared/scene.glsl).
//
// Glass bends short wavelengths more than long ones: its index falls with
// wavelength. Cauchy's equation, written around the index at the yellow
// helium d-line (587.6 nm) that glass catalogues quote,
//
//     n(λ) = ior + B · (1/λ² − 1/λd²),     λ in micrometres,
//
// with B the `dispersion` slider. So each sample picks a wavelength, traces
// the path of ray-traced glass with that wavelength's index, and adds what
// it sees, filtered through that wavelength's colour. Averaged over many
// wavelengths white light comes back white where the glass does not split
// it, and as a spectrum where it does.

// The colour of one wavelength (nm) in linear sRGB: the CIE 1931 colour
// matching functions (Wyman, Sloan and Shirley's multi-lobe fit), turned
// into sRGB, clipped at 0 and divided by their average over 380–720 nm, so
// that an even mix of every wavelength is exactly white.
float lobe(float x, float mu, float below, float above) {
    float s = x < mu ? below : above;
    float u = (x - mu) / s;
    return exp(-0.5 * u * u);
}

vec3 wavelengthColor(float nm) {
    float X = 1.056 * lobe(nm, 599.8, 37.9, 31.0) + 0.362 * lobe(nm, 442.0, 16.0, 26.7)
        - 0.065 * lobe(nm, 501.1, 20.4, 26.2);
    float Y = 0.821 * lobe(nm, 568.8, 46.9, 40.5) + 0.286 * lobe(nm, 530.9, 16.3, 31.1);
    float Z = 1.217 * lobe(nm, 437.0, 11.8, 36.0) + 0.681 * lobe(nm, 459.0, 26.0, 13.8);
    vec3 rgb = vec3(3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z,
        0.0557 * X - 0.2040 * Y + 1.0570 * Z);
    // The clipped curves' averages over 380–720 nm, measured numerically.
    return max(rgb, 0.0) / vec3(0.51817, 0.33934, 0.32146);
}

// Ray-traced glass (see ../ray-traced/glass.frag) with index `eta`.
vec3 trace(Ray ray, float eta) {
    float t = traceGlass(ray);
    if (t < 0.0) {
        return scene(ray);
    }
    vec3 p = ray.origin + ray.dir * t;
    vec3 n = glassNormal(p);
    float F = fresnel(clamp(-dot(ray.dir, n), 0.0, 1.0), 1.0 / eta);
    vec3 col = F * scene(Ray(p + n * EPS, reflect(ray.dir, n)));
    vec3 through = vec3(1.0 - F);
    vec3 dir = refract(ray.dir, n, 1.0 / eta);
    vec3 pos = p - n * EPS;
    for (int i = 0; i < bounces; i++) {
        float d = traceInside(pos, dir);
        vec3 q = pos + dir * d;
        through *= absorption(d);
        vec3 outward = glassNormal(q);
        float Fi = fresnel(clamp(dot(dir, outward), 0.0, 1.0), eta);
        if (Fi < 1.0) {
            col += through * (1.0 - Fi) * scene(Ray(q + outward * EPS, refract(dir, -outward, eta)));
        }
        through *= Fi;
        dir = reflect(dir, outward);
        pos = q - outward * EPS;
    }
    return col;
}

void main() {
    uint seed = seedFor(fragCoord, iStep);
    // Stratified wavelengths: step k of every 16 takes the k-th sixteenth of
    // the spectrum, jittered, so a few steps already cover all colours.
    float slot = (float(iStep % 16) + random(seed)) / 16.0;
    float nm = mix(380.0, 720.0, slot);
    float um = nm / 1000.0;
    float eta = ior + dispersion * (1.0 / (um * um) - 1.0 / (0.5876 * 0.5876));
    vec2 jitter = vec2(random(seed), random(seed)) - 0.5;
    vec3 L = trace(cameraRay(fragCoord + jitter), eta) * wavelengthColor(nm);
    // A sample that blew up (a NaN from a degenerate normal) is skipped.
    if (any(isnan(L)) || any(isinf(L))) {
        L = vec3(0.0);
    }
    fragColor = texelFetch(accum, ivec2(fragCoord), 0) + vec4(L, 1.0);
}
