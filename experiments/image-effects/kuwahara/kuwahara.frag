// The Kuwahara filter (Kuwahara et al., 1976) and its generalised form
// (Papari, Petkov and Campisi, 2007): smoothing that keeps edges and turns
// photographs into something like paintings.
//
// Classic: around each pixel, four overlapping square regions (above-left,
// above-right, below-left, below-right). Compute each one's mean colour
// and variance, and output the mean of the region that varies least: the
// one that does not straddle an edge. Edges stay sharp, flat areas flatten,
// but the square regions leave blocky artefacts.
//
// Generalised: eight sectors of a disk instead of four squares, each
// weighted smoothly (a Gaussian in distance times a smooth bump around the
// sector's direction), and instead of picking one, a blend: each sector's
// mean weighted by 1 / (1 + σₖ^q) (σₖ its standard deviation), so calm
// sectors dominate and q (sharpness) sets how strongly. No blocks, and
// brush-like strokes.

void classic(vec2 uv, int r, out vec3 result) {
    vec3 means[4];
    float variances[4];
    for (int k = 0; k < 4; k++) {
        ivec2 dir = ivec2(k % 2 == 0 ? -1 : 1, k < 2 ? 1 : -1);
        vec3 m = vec3(0.0);
        vec3 m2 = vec3(0.0);
        float n = 0.0;
        for (int j = 0; j <= r; j++) {
            for (int i = 0; i <= r; i++) {
                vec3 c = source(uv + vec2(ivec2(i, j) * dir) * texel());
                m += c;
                m2 += c * c;
                n += 1.0;
            }
        }
        m /= n;
        means[k] = m;
        variances[k] = dot(m2 / n - m * m, vec3(1.0));
    }
    result = means[0];
    float best = variances[0];
    for (int k = 1; k < 4; k++) {
        if (variances[k] < best) {
            best = variances[k];
            result = means[k];
        }
    }
}

vec3 generalised(vec2 uv, int r) {
    const int SECTORS = 8;
    vec3 m[8];
    vec3 m2[8];
    float w[8];
    for (int k = 0; k < SECTORS; k++) {
        m[k] = vec3(0.0);
        m2[k] = vec3(0.0);
        w[k] = 0.0;
    }
    float sigma = float(r) / 2.0;
    for (int j = -r; j <= r; j++) {
        for (int i = -r; i <= r; i++) {
            float d2 = float(i * i + j * j);
            if (d2 > float(r * r)) {
                continue;
            }
            vec3 c = source(uv + vec2(i, j) * texel());
            float radial = exp(-d2 / (2.0 * sigma * sigma));
            if (d2 == 0.0) {
                // The centre pixel belongs equally to all sectors.
                for (int k = 0; k < SECTORS; k++) {
                    m[k] += c * radial / float(SECTORS);
                    m2[k] += c * c * radial / float(SECTORS);
                    w[k] += radial / float(SECTORS);
                }
                continue;
            }
            // A smooth bump around each sector's direction, zero beyond 45°
            // from it: (cos 2θ)², θ the angle from the sector's centre.
            // Sectors are 45° apart, so a sample lies within reach of
            // exactly two of them: update only those. (A first version used
            // cos(2θ) over the whole circle, which is 1 again at 180°: each
            // sector also took the pixels opposite it, straddled every edge,
            // and blurred.)
            float position = atan(float(j), float(i)) / (2.0 * PI / float(SECTORS));
            int below = int(floor(position));
            float frac = position - float(below);
            for (int side = 0; side < 2; side++) {
                int k = (below + side + SECTORS) % SECTORS;
                float theta = (side == 0 ? frac : 1.0 - frac) * (2.0 * PI / float(SECTORS));
                float bump = pow(cos(2.0 * theta), 2.0);
                float wk = radial * bump;
                m[k] += c * wk;
                m2[k] += c * c * wk;
                w[k] += wk;
            }
        }
    }
    vec3 sum = vec3(0.0);
    float total = 0.0;
    for (int k = 0; k < SECTORS; k++) {
        vec3 mean = m[k] / w[k];
        // The sector's standard deviation in 0–255 units (summed over
        // channels' variances). Raising the variance instead made every
        // sector count almost equally: a plain blur.
        float deviation = sqrt(dot(abs(m2[k] / w[k] - mean * mean), vec3(1.0))) * 255.0;
        float alpha = 1.0 / (1.0 + pow(deviation, sharpness));
        sum += mean * alpha;
        total += alpha;
    }
    return sum / total;
}

void main() {
    vec2 uv = pictureUV(fragCoord);
    int r = int(radius);
    vec3 result;
    if (variant == 0) {
        classic(uv, r, result);
    } else {
        result = generalised(uv, r);
    }
    fragColor = beforeAfter(fragCoord, source(uv), result);
}
