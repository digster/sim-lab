// First pass: pigment settling onto the paper and lifting off it again.
// `settled` is what lies on the sheet, for each of the palette's four paints.

void main() {
    if (iStep == 0) {
        fragColor = vec4(0.0);
        return;
    }
    ivec2 p = ivec2(fragCoord);
    vec4 w = washAt(p);
    vec4 g = texelFetch(afloat, p, 0);
    if (w.z <= WET && g == vec4(0.0)) {
        fragColor = texelFetch(settled, p, 0);
        return;
    }
    float high = texelFetch(sheet, p, 0).x * 1.25;
    vec4 d = texelFetch(settled, p, 0);
    vec4 up, down;
    exchange(high, w.z, up, down);
    fragColor = d + down * g - up * d;
}
