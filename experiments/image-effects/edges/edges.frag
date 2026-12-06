// Edge detection, three ways, drawn as ink on paper.
//
// Sobel (1968): estimate the brightness gradient with two 3×3 kernels (a
// difference across, smoothed along); edges are where it is large. Fast,
// thin, noisy where the picture is.
//
// Difference of Gaussians (Marr and Hildreth, 1980): blur twice, with σ and
// 1.6σ, and subtract. That keeps a band of detail sizes (a band-pass
// filter), and edges sit where it crosses zero; here, where it is clearly
// negative (just on the dark side of an edge). σ picks the scale of edges
// you get: large σ, only the big ones.
//
// XDoG (Winnemöller, Kyprianidis and Olsen, 2012): sharpen the difference
// into (1 + p)·G_σ − p·G_1.6σ, then threshold it softly:
//   1 where D ≥ ε, else 1 + tanh(φ (D − ε)).
// With large p the result is a pen-and-ink drawing with filled shadows,
// not just outlines.

float blurredLuminance(vec2 uv, float sigma) {
    int r = min(int(ceil(3.0 * sigma)), 12);
    float sum = 0.0;
    float weights = 0.0;
    for (int j = -r; j <= r; j++) {
        for (int i = -r; i <= r; i++) {
            float w = exp(-float(i * i + j * j) / (2.0 * sigma * sigma));
            sum += luminance(source(uv + vec2(i, j) * texel())) * w;
            weights += w;
        }
    }
    return sum / weights;
}

void main() {
    vec2 uv = pictureUV(fragCoord);
    float ink;
    if (method == 0) {
        float gx = 0.0;
        float gy = 0.0;
        for (int j = -1; j <= 1; j++) {
            for (int i = -1; i <= 1; i++) {
                float l = luminance(source(uv + vec2(i, j) * texel()));
                float wx = float(i) * (j == 0 ? 2.0 : 1.0);
                float wy = float(j) * (i == 0 ? 2.0 : 1.0);
                gx += l * wx;
                gy += l * wy;
            }
        }
        ink = 1.0 - smoothstep(threshold * 0.5, threshold, length(vec2(gx, gy)));
    } else {
        float a = blurredLuminance(uv, sigma);
        float b = blurredLuminance(uv, sigma * 1.6);
        if (method == 1) {
            float d = a - b;
            // Differences of blurs are small (a few hundredths), so the
            // threshold is scaled down for this method.
            ink = 1.0 - smoothstep(threshold * 0.01, threshold * 0.03, -d);
        } else {
            float d = (1.0 + sharpen) * a - sharpen * b;
            float eps = threshold;
            ink = d >= eps ? 1.0 : 1.0 + tanh(phi * (d - eps));
        }
    }
    vec3 paper = vec3(0.96, 0.94, 0.88);
    vec3 after = paper * clamp(ink, 0.0, 1.0);
    fragColor = beforeAfter(fragCoord, source(uv), after);
}
