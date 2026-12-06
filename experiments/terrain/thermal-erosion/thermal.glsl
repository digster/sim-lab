// What the pointer's ray can hit (for ../shared/aim.frag): the land.

float surfaceAt(vec2 uv) {
    return textureLod(land, uv, 0.0).x;
}
