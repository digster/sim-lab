// Halftone printing: a printing press can only put ink down or not, so
// shades are made of dots on a grid, larger where the picture is darker.
// Colour printing uses four inks, cyan, magenta, yellow and black (CMYK),
// each on its own grid turned to a different angle (here 15°, 75°, 0° and
// 45°), so the grids do not line up into moiré.
//
// For each ink: turn the pixel into that ink's rotated grid, find the
// centre of its cell, read the picture there, work out how much of that ink
// it needs (RGB to CMYK, black taking the common part), and draw a dot of
// that area (radius ∝ √coverage, so area tracks the ink). Inks multiply on
// white paper, as transparent inks do.

vec4 cmyk(vec3 rgb) {
    float k = 1.0 - max(max(rgb.r, rgb.g), rgb.b);
    vec3 cmy = (1.0 - rgb - k) / max(1.0 - k, 1e-4);
    return vec4(cmy, k);
}

// Coverage (0..1) of the ink whose grid is turned by `angle` degrees, at
// `pixel`; `channel` picks C, M, Y or K.
float inkDot(vec2 pixel, float angle, int channel) {
    float a = radians(angle);
    mat2 turn = mat2(cos(a), sin(a), -sin(a), cos(a));
    vec2 p = turn * pixel / cell;
    vec2 centre = (floor(p) + 0.5);
    vec2 back = transpose(turn) * centre * cell;
    float amount = cmyk(source(pictureUV(back)))[channel];
    if (mono == 1) {
        amount = channel == 3 ? 1.0 - luminance(source(pictureUV(back))) : 0.0;
    }
    float r = sqrt(amount / PI) * 1.0;
    float d = length(p - centre);
    // Antialiased edge, a pixel wide.
    float px = 1.0 / cell;
    return smoothstep(r + px, r - px, d);
}

void main() {
    vec3 paper = vec3(0.97, 0.96, 0.92);
    float c = inkDot(fragCoord, 15.0, 0);
    float m = inkDot(fragCoord, 75.0, 1);
    float y = inkDot(fragCoord, 0.0, 2);
    float k = inkDot(fragCoord, 45.0, 3);
    vec3 ink = paper;
    ink *= mix(vec3(1.0), vec3(0.0, 0.62, 0.9), c);
    ink *= mix(vec3(1.0), vec3(0.9, 0.0, 0.5), m);
    ink *= mix(vec3(1.0), vec3(1.0, 0.92, 0.0), y);
    ink *= mix(vec3(1.0), vec3(0.08), k);
    fragColor = beforeAfter(fragCoord, source(pictureUV(fragCoord)), ink);
}
