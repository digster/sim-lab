// Woven cloth: highlights that follow the yarns.
//
// Woven cloth is two sets of yarns at right angles: the warp (lengthwise)
// and the weft (across). A weave pattern says which is on top at each
// crossing:
//   - plain: over one, under one (a checkerboard; matte, even);
//   - twill: over two, under one, shifted each row (diagonal ribs: denim);
//   - satin: over four, under one, shifted by two (long "floats" of warp on
//     top: smooth, glossy).
// A yarn is a bundle of fibres, and a fibre reflects light into a cone
// around its own direction, so a yarn's highlight is a streak across it,
// not a spot (Kajiya-Kay: specular from sin(t, h), with t the yarn's
// direction). Satin's long floats line the fibres up over large areas, so
// its sheen is broad and strong and moves as you turn it. Warp and weft
// can be dyed differently: "shot" silk changes colour with the angle
// because the visible highlights switch between warp and weft. A simplified
// take on Irawan and Marschner's (2012) model; scene in ../shared/fabric.glsl.

const float FLOOR = -0.48;

int imod(int a, int b) {
    return ((a % b) + b) % b;
}

// Whether the warp is on top in cell (i, j) of the weave.
bool warpUp(ivec2 c) {
    if (weave == 0) {
        return imod(c.x + c.y, 2) == 0;
    }
    if (weave == 1) {
        return imod(c.x - c.y, 3) != 0;
    }
    return imod(c.x * 2 - c.y, 5) != 0;
}

void main() {
    Ray r = cameraRay(fragCoord);
    float t = traceCushion(r);
    if (t < 0.0) {
        fragColor = vec4(finish(room(r, FLOOR)), 1.0);
        return;
    }
    vec3 p = r.origin + r.dir * t;
    vec3 n = cushionNormal(p);
    vec3 v = -r.dir;
    // The cloth's directions on the surface: the warp runs along z, the
    // weft along x (projected onto the surface).
    vec3 weftDir = normalize(vec3(1.0, 0.0, 0.0) - n * n.x);
    vec3 warpDir = normalize(cross(weftDir, n));
    vec2 uv = vec2(dot(p, weftDir), dot(p, warpDir)) * threads;
    ivec2 cell = ivec2(floor(uv));
    vec2 f = fract(uv);
    bool warp = warpUp(cell);
    // Within the cell: across the visible yarn (−1..1) and along it.
    float across = warp ? f.x * 2.0 - 1.0 : f.y * 2.0 - 1.0;
    float along = warp ? f.y : f.x;
    ivec2 stepAlong = warp ? ivec2(0, 1) : ivec2(1, 0);
    // A yarn dips into the cloth where it goes under the other yarn: at the
    // ends of the cell, if the next cell along has the other yarn on top.
    bool continuesAfter = warpUp(cell + stepAlong) == warp;
    bool continuesBefore = warpUp(cell - stepAlong) == warp;
    float dip = (continuesBefore ? 0.0 : smoothstep(0.25, 0.0, along)) - (continuesAfter ? 0.0 : smoothstep(0.75, 1.0, along));
    vec3 yarnDir = warp ? warpDir : weftDir;
    vec3 acrossDir = warp ? weftDir : warpDir;
    // The yarn is round across, so its normal turns across it; and tilts
    // where it dips.
    vec3 yn = normalize(n + acrossDir * across * 0.9 + yarnDir * dip * 0.8);
    // The yarn's fibres twist a little round it.
    vec3 tangent = normalize(yarnDir + acrossDir * 0.15 * across);
    float groove = smoothstep(1.0, 0.75, abs(across));

    // Filtering: once a thread is smaller than about two pixels its detail
    // would only alias, so blend towards the cloth's average look: flat,
    // with warp and weft each lit in proportion to how much of the surface
    // the weave shows them on top (plain 1/2, twill 2/3, satin 4/5 warp).
    float footprint = max(fwidth(uv.x), fwidth(uv.y));
    float detail = smoothstep(0.7, 0.3, footprint);
    float warpShare = weave == 0 ? 0.5 : (weave == 1 ? 2.0 / 3.0 : 0.8);
    yn = normalize(mix(n, yn, detail));
    groove = mix(0.9, groove, detail);

    vec3 warpAlbedo = pow(warpColor, vec3(2.2)) * 0.7;
    vec3 weftAlbedo = pow(weftColor, vec3(2.2)) * 0.7;
    vec3 col = vec3(0.0);
    // Two layers: the yarn under this pixel, and the average cloth.
    for (int layer = 0; layer < 2; layer++) {
        float weight = layer == 0 ? detail : 1.0 - detail;
        if (weight <= 0.0) {
            continue;
        }
        for (int y = 0; y < 2; y++) {
            // In the detailed layer only the visible yarn; in the average
            // layer both, by their share.
            bool isWarp = y == 0;
            float share = layer == 0 ? (isWarp == warp ? 1.0 : 0.0) : (isWarp ? warpShare : 1.0 - warpShare);
            if (share <= 0.0) {
                continue;
            }
            vec3 albedo = isWarp ? warpAlbedo : weftAlbedo;
            vec3 dir = isWarp ? warpDir : weftDir;
            vec3 tan_ = layer == 0 ? tangent : dir;
            vec3 normal_ = layer == 0 ? yn : n;
            float g = layer == 0 ? groove : 0.9;
            vec3 c = albedo * ambient(normal_) * g;
            for (int i = 0; i < 2; i++) {
                vec3 l = i == 0 ? keyDirection() : rimDirection();
                vec3 lc = i == 0 ? keyColor() : rimColor();
                if (dot(n, l) <= 0.0) {
                    continue;
                }
                float shadow = i == 0 ? cushionShadow(p + n * 0.01, l) : 1.0;
                vec3 h = normalize(l + v);
                float th = dot(tan_, h);
                float spec = pow(sqrt(max(1.0 - th * th, 0.0)), shininess) * (shininess + 2.0) / (2.0 * PI);
                vec3 specColor = mix(vec3(0.04), albedo, 0.5) * gloss;
                c += (albedo / PI * max(dot(normal_, l), 0.0) + specColor * spec * g) * lc * shadow;
            }
            col += c * share * weight;
        }
    }
    fragColor = vec4(finish(col), 1.0);
}
