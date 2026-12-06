// The bilateral filter (Tomasi and Manduchi, 1998): a blur that does not
// cross edges.
//
// A Gaussian blur replaces each pixel by a weighted average of its
// neighbours, weighted by distance. The bilateral filter multiplies each
// weight by a second Gaussian, of how different the neighbour's colour is:
//   w = exp(−|Δx|² / 2σs²) · exp(−|ΔI|² / 2σr²).
// Within a smooth region colours are alike, so it blurs; across an edge the
// other side's colours are far off, so they barely count and the edge
// stays sharp. Large σr turns it back into a plain blur; small σr leaves the
// picture almost untouched. Applied strongly, it flattens shading into
// smooth patches: a cartoon look, or skin smoothing in photographs.

void main() {
    vec2 uv = pictureUV(fragCoord);
    vec3 centre = source(uv);
    int radius = min(int(ceil(2.0 * spatial)), 16);
    vec3 sum = vec3(0.0);
    float weights = 0.0;
    for (int j = -radius; j <= radius; j++) {
        for (int i = -radius; i <= radius; i++) {
            vec3 c = source(uv + vec2(i, j) * texel());
            vec3 d = c - centre;
            float w = exp(-float(i * i + j * j) / (2.0 * spatial * spatial)) * exp(-dot(d, d) / (2.0 * range * range));
            sum += c * w;
            weights += w;
        }
    }
    fragColor = beforeAfter(fragCoord, centre, sum / weights);
}
