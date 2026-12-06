// Fractal noise terrain: the height function, shared by the vertex stage
// (which lifts the grid) and the fragment stage (which needs the slope).
//
// Fractional Brownian motion (fBm) sums noise at rising frequencies (each
// `lacunarity` times the last) and falling amplitudes (each `gain` times the
// last): big hills with smaller bumps on them, and smaller on those. Four
// kinds:
//   0  value noise fBm: random heights at grid points, blobby;
//   1  gradient noise fBm (Perlin's idea): random slopes, smoother;
//   2  ridged multifractal (Musgrave): 1 − |noise| squared, so every zero
//      crossing becomes a sharp crest; each octave is weighted by the one
//      before, so detail gathers on the ridges and valleys stay smooth;
//   3  domain warping (Quilez): fBm read at a point pushed around by two
//      smooth, three-octave fBms, which folds the hills into flowing,
//      swirled shapes.
// Each kind is scaled so its range is about the same (0..1.1 × height).

float octaveNoise(vec2 p) {
    return kind == 0 ? valueNoise(p) : gradientNoise(p);
}

// `count` octaves of fBm.
float fbm(vec2 p, int count) {
    float h = 0.0;
    float amp = 1.0;
    float norm = 0.0;
    for (int i = 0; i < 10; i++) {
        if (i >= count) {
            break;
        }
        h += amp * octaveNoise(p);
        norm += amp;
        p = p * lacunarity + vec2(13.1, 7.7);
        amp *= gain;
    }
    return h / norm;
}

float ridged(vec2 p) {
    float h = 0.0;
    float amp = 1.0;
    float weight = 1.0;
    float norm = 0.0;
    for (int i = 0; i < 10; i++) {
        if (i >= octaves) {
            break;
        }
        float r = 1.0 - abs(gradientNoise(p));
        r *= r * weight;
        weight = clamp(r * 2.0, 0.0, 1.0);
        h += amp * r;
        norm += amp;
        p = p * lacunarity + vec2(13.1, 7.7);
        amp *= gain;
    }
    return h / norm;
}

// Terrain height (world units) at a grid uv.
float terrainHeight(vec2 uv) {
    vec2 p = uv * scale;
    float h;
    if (kind == 2) {
        h = 1.3 * ridged(p) - 0.65;
    } else if (kind == 3) {
        vec2 q = vec2(fbm(p * 0.5, 3), fbm(p * 0.5 + vec2(5.2, 1.3), 3));
        h = 1.4 * fbm(p + 3.0 * q, octaves);
    } else {
        h = kind == 0 ? fbm(p, octaves) : 1.4 * fbm(p, octaves);
    }
    // A gentle dome so the range sits in the middle of the square.
    float dome = 1.0 - 1.6 * dot(uv - 0.5, uv - 0.5);
    return max(height * (0.8 * h + 0.6 * dome), 0.0);
}
