// Brute force: from every empty texel, send `rays` rays a frame in evenly
// spread directions (turned at random each frame) and march each one texel
// at a time until it meets a solid texel (whose light it brings back) or
// leaves the scene. Add the average to the `light` buffer's running sum;
// over many frames this converges to the true fluence. A long ray costs
// one read per texel crossed. Painting starts the sum over.

vec3 march(vec2 origin, vec2 dir) {
    vec2 size = vec2(textureSize(scene, 0));
    vec2 p = origin;
    for (int i = 0; i < 2048; i++) {
        p += dir;
        if (p.x < 0.0 || p.y < 0.0 || p.x >= size.x || p.y >= size.y) {
            return vec3(0.0);
        }
        vec4 s = SCENE(ivec2(p));
        if (s.a > 0.5) {
            return s.rgb;
        }
    }
    return vec3(0.0);
}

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
        found += march(fragCoord, vec2(cos(a), sin(a)));
    }
    fragColor = sum + vec4(found / float(rays), 1.0);
}
