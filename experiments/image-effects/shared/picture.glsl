// What every Image Effects shader shares: the pictures (three of the lab's
// own renders: Terrain and Erosion's mountains, Sky and Atmosphere's
// clouds, Black Holes' disk), fitting them to the pane, reading them, and
// the before/after divider.
//
// Filters work in the picture's own pixels (texels): a radius of 4 means 4
// pixels of the 960×600 picture, however large the pane.

const float PI = 3.14159265;

// The picture's coordinates for a pane pixel: scaled to cover the pane,
// centred (a little is cropped if the shapes differ).
vec2 pictureUV(vec2 pixel) {
    vec2 size = vec2(textureSize(mountains, 0));
    float scale = max(iResolution.x / size.x, iResolution.y / size.y);
    vec2 shown = size * scale;
    return (pixel - 0.5 * (iResolution.xy - shown)) / shown;
}

// One texel of the picture, in uv.
vec2 texel() {
    return 1.0 / vec2(textureSize(mountains, 0));
}

// The chosen picture at uv (display values, 0..1), at mip level `lod`.
vec3 pictureLod(vec2 uv, float lod) {
    if (picture == 1) {
        return textureLod(clouds, uv, lod).rgb;
    }
    if (picture == 2) {
        return textureLod(blackhole, uv, lod).rgb;
    }
    return textureLod(mountains, uv, lod).rgb;
}

vec3 source(vec2 uv) {
    return pictureLod(uv, 0.0);
}

float luminance(vec3 c) {
    return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

// Before on the left of the divider, after on the right, with a thin line.
// The divider's position is kept in the `divider` buffer (drag to move it).
vec4 beforeAfter(vec2 pixel, vec3 before, vec3 after) {
    float split = texelFetch(divider, ivec2(0), 0).x * iResolution.x;
    vec3 col = pixel.x < split ? before : after;
    float line = smoothstep(1.5, 0.5, abs(pixel.x - split));
    return vec4(mix(col, vec3(1.0), line * 0.8), 1.0);
}
