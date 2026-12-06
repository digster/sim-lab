// Ordered and random dithering: showing a picture with only a few levels
// per colour channel (here `levels`, 2 = black or white per channel).
//
// Rounding each pixel to the nearest level (threshold, the first method)
// makes flat bands and loses everything between. Dithering adds a pattern
// to the value before rounding, so a mid grey becomes a mix of light and
// dark pixels whose average is right:
// - random noise (white noise): right on average, but grainy;
// - a Bayer matrix (Bayer, 1973): a fixed 8×8 pattern of thresholds,
//   arranged so that every level turns on pixels spread as evenly as
//   possible: the cross-hatched look of early computer graphics, regular
//   and cheap (each pixel needs only its own value).
// Pixels are drawn `cell` screen pixels wide, so the patterns can be seen.
// (Error diffusion, which needs each pixel's neighbours to be done first,
// is the Python algorithm in this experiment.)

float bayer(ivec2 p) {
    // The 8×8 Bayer matrix built from the 2×2 one by recursion:
    // M(2n) = [4M + 0, 4M + 2; 4M + 3, 4M + 1].
    int v = 0;
    for (int bit = 0; bit < 3; bit++) {
        int x = (p.x >> bit) & 1;
        int y = (p.y >> bit) & 1;
        int m = (x == 0 ? (y == 0 ? 0 : 3) : (y == 0 ? 2 : 1));
        v = v | (m << (2 * (2 - bit)));
    }
    return (float(v) + 0.5) / 64.0;
}

float hash12(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}

void main() {
    vec2 cellPixel = floor(fragCoord / cell);
    vec2 uv = pictureUV((cellPixel + 0.5) * cell);
    vec3 c = source(uv);
    if (colour == 0) {
        c = vec3(luminance(c));
    }
    float n = float(levels) - 1.0;
    float offset = 0.5;
    if (method == 1) {
        offset = hash12(cellPixel);
    } else if (method == 2) {
        offset = bayer(ivec2(cellPixel) & ivec2(7));
    }
    vec3 dithered = floor(c * n + offset) / n;
    fragColor = beforeAfter(fragCoord, source(pictureUV(fragCoord)), clamp(dithered, 0.0, 1.0));
}
