// Distance field: as Brute Force (rays from every empty texel, a running
// sum), but each ray is sphere traced through the jump-flood distance field
// (../shared/field.frag, ../shared/trace.glsl): it jumps by the distance to
// the nearest solid texel instead of crawling one texel at a time, so a ray
// across open space takes a handful of steps instead of hundreds.

void main() {
    ivec2 c = ivec2(fragCoord);
    vec4 sum = texelFetch(light, c, 0);
    if (iStep == 0 || (iMouse.z > 0.5 && iMouse.w > 0.5)) {
        sum = vec4(0.0);
    }
    if (SCENE(c).a > 0.5) {
        fragColor = vec4(0.0);
        return;
    }
    float turn = hash12(fragCoord + vec2(17.0, 59.0) * float(iStep % 4096));
    vec3 found = vec3(0.0);
    for (int k = 0; k < rays; k++) {
        float a = TAU * (float(k) + turn) / float(rays);
        found += traceField(fragCoord, vec2(cos(a), sin(a)), 0.0, 1e6).rgb;
    }
    fragColor = sum + vec4(found / float(rays), 1.0);
}
