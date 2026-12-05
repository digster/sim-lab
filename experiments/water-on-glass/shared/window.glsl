// The window every Water on Glass algorithm shares: a pane of glass filling
// the view, with a night street behind it (the picture `street`,
// shared/street.png, drawn by shared/make_street.py). Each algorithm works
// out where the water is; `window()` turns that into a colour.
//
// The camera is focused on the glass, so the street is out of focus. Its
// blur comes for free from the picture's mip levels (Sim Lab uploads every
// level, averaged in linear light): `textureLod(street, uv, level)` reads a
// version 2^level times smaller, so fogged glass reads a high level.

const float PI = 3.14159265;

float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}

vec2 hash2(vec2 p) {
    float n = hash(p);
    return vec2(n, hash(p + n));
}

// Where the street is seen at a pane pixel: the picture covers the pane,
// cropped to keep its shape.
vec2 streetUV(vec2 pixel) {
    vec2 size = vec2(textureSize(street, 0));
    float pane = iResolution.x / iResolution.y;
    float picture = size.x / size.y;
    vec2 uv = pixel / iResolution.xy;
    if (pane > picture) {
        uv.y = (uv.y - 0.5) * picture / pane + 0.5;
    } else {
        uv.x = (uv.x - 0.5) * pane / picture + 0.5;
    }
    return uv;
}

// One mip level of the street, filtered with a cubic B-spline instead of
// bilinearly: a coarse level stretched bilinearly shows its texels as
// soft-edged squares; a B-spline is smooth. Four bilinear reads, placed so
// the hardware's own interpolation does most of the work (Sigg and
// Hadwiger, GPU Gems 2, ch. 20).
vec3 streetLevel(vec2 uv, float level) {
    vec2 size = vec2(textureSize(street, int(level)));
    vec2 p = uv * size - 0.5;
    vec2 i = floor(p);
    vec2 f = p - i;
    vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
    vec2 w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
    vec2 w2 = (1.0 + 3.0 * f + 3.0 * f * f - 3.0 * f * f * f) / 6.0;
    vec2 w3 = f * f * f / 6.0;
    vec2 g0 = w0 + w1;
    vec2 g1 = w2 + w3;
    vec2 h0 = (i + 0.5 + w1 / g0 - 1.0) / size;
    vec2 h1 = (i + 0.5 + w3 / g1 + 1.0) / size;
    return g0.y * (g0.x * textureLod(street, h0, level).rgb + g1.x * textureLod(street, vec2(h1.x, h0.y), level).rgb)
        + g1.y * (g0.x * textureLod(street, vec2(h0.x, h1.y), level).rgb + g1.x * textureLod(street, h1, level).rgb);
}

// The street at `uv`, blurred by `blur`: 0 is the picture itself, 1 its
// seventh mip level (a 10×6 texel version, so very soft), blending between
// the two nearest levels.
vec3 streetAt(vec2 uv, float blur) {
    float lod = clamp(blur, 0.0, 1.0) * 7.0;
    float below = floor(lod);
    return mix(streetLevel(uv, below), streetLevel(uv, min(below + 1.0, 7.0)), lod - below);
}

// The window's colour at `pixel`, where the water has surface slope `slope`
// (rise per unit across the pane, zero where there is no water) and the fog
// amount is `fogAmount` (0 clear glass .. 1 fully fogged).
//
// - Fog is countless droplets too small to see. They scatter light, so a
//   fogged pane shows the street very blurred and lifted by a veil of
//   scattered light.
// - Water lies on the glass as lenses. Light through a drop is bent by its
//   slope, so the street is read away from straight behind: across a round
//   drop the offset turns around, which shows the street upside down and
//   small in each drop, as real drops do. Drops are clear, so what they
//   show is sharp.
// - Where a drop is steep (its edge), light glances off and the edge looks
//   dark; a highlight marks the side towards the street lamps.
vec3 window(vec2 pixel, vec2 slope, float fogAmount) {
    vec2 uv = streetUV(pixel);
    float steep = length(slope);
    float wet = smoothstep(0.0, 0.05, steep);
    vec2 bent = uv - slope * refraction * 0.08;
    float blur = mix(mix(0.12, fogBlur, fogAmount), 0.05, wet);
    vec3 behind = streetAt(bent, blur);
    vec3 veil = streetAt(uv, 0.95) * 0.7 + vec3(0.025, 0.027, 0.035);
    vec3 col = mix(behind, veil, fogAmount * (1.0 - wet) * 0.55);
    // Edges of drops: dark where light glances off, then a small highlight.
    col *= 1.0 - 0.55 * smoothstep(0.9, 1.9, steep);
    vec3 n = normalize(vec3(-slope, 1.0));
    float highlight = pow(max(dot(n, normalize(vec3(-0.35, 0.55, 0.75))), 0.0), 40.0);
    col += vec3(1.0, 0.85, 0.65) * highlight * 0.35 * wet;
    return col;
}
