// Shell fur: a ball of fur by marching through stacked shells.
//
// Games draw fur as a stack of transparent shells over the skin, each with
// a pattern of dots where strands cross it (Lengyel et al., 2001). Here the
// shells are continuous: the ray is marched through the fur layer (radius 1
// to 1 + length), and at each step the point is tested against the strands
// near it. Strand roots are scattered over the sphere (jittered on a 3D
// grid, projected onto the sphere, so there is no seam or pole); a strand
// tapers from root to tip, and bends under gravity and the wind the higher
// up it is (proportional to height squared, as a cantilever bends). The
// first strand the ray meets is lit with Kajiya and Kay's fibre model and
// darkened the deeper it is in the fur (less light gets down there), which
// is most of what makes fur look soft. Scene in ../shared/fabric.glsl.

const float SKIN = 1.0;

vec3 hash33(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
}

// The direction a strand rooted at `root` (unit vector) points at height h
// (0 root .. 1 tip): bent down by gravity and sideways by the wind.
vec3 strandAt(vec3 root, float h) {
    vec3 gravity = vec3(0.0, -1.0, 0.0) - root * (-root.y);
    vec3 wind = vec3(1.0, 0.0, 0.3) * (0.6 + 0.4 * sin(iTime * 1.7 + root.x * 3.0)) * breeze;
    return normalize(root + (gravity * droop + wind - root * dot(wind, root)) * h * h);
}

// Distance (in strand radii, < 1 inside) from the point at direction d and
// height h to the nearest strand, and that strand's root.
float nearestStrand(vec3 d, float h, out vec3 rootOut) {
    float cell = 1.0 / density;
    vec3 g = floor(d / cell);
    float best = 1e9;
    rootOut = d;
    for (int z = -1; z <= 1; z++) {
        for (int y = -1; y <= 1; y++) {
            for (int x = -1; x <= 1; x++) {
                vec3 c = g + vec3(x, y, z);
                vec3 root = normalize((c + hash33(c)) * cell);
                // Only roots near the sphere's surface belong to this cell.
                if (abs(length((c + hash33(c)) * cell) - 1.0) > cell) {
                    continue;
                }
                vec3 s = strandAt(root, h);
                float radius = cell * 0.35 * (1.0 - 0.85 * h);
                float dist = length(d - s) / radius;
                if (dist < best) {
                    best = dist;
                    rootOut = root;
                }
            }
        }
    }
    return best;
}

void main() {
    Ray r = cameraRay(fragCoord);
    float outer = SKIN + furLength;
    float b = dot(r.origin, r.dir);
    float disc = b * b - (dot(r.origin, r.origin) - outer * outer);
    if (disc < 0.0) {
        fragColor = vec4(finish(backdrop(r.dir)), 1.0);
        return;
    }
    float t0 = -b - sqrt(disc);
    float t1 = -b + sqrt(disc);
    float inner = b * b - (dot(r.origin, r.origin) - SKIN * SKIN);
    if (inner > 0.0) {
        t1 = -b - sqrt(inner);
    }
    vec3 col = backdrop(r.dir);
    float dt = (t1 - t0) / float(steps);
    bool hit = false;
    for (int i = 0; i < 256; i++) {
        if (i >= steps) {
            break;
        }
        vec3 p = r.origin + r.dir * (t0 + dt * (float(i) + 0.5));
        float radius = length(p);
        float h = clamp((radius - SKIN) / furLength, 0.0, 1.0);
        vec3 root;
        float d = nearestStrand(p / radius, h, root);
        if (d < 1.0) {
            vec3 tangent = normalize(strandAt(root, min(h + 0.05, 1.0)) - strandAt(root, max(h - 0.05, 0.0)) + root * 0.02);
            vec3 albedo = pow(furColor, vec3(2.2)) * (0.85 + 0.3 * hash33(root * 91.0).x);
            // Deeper in the fur, less light reaches.
            float occlusion = mix(0.15, 1.0, h * h);
            vec3 c = albedo * ambient(root) * occlusion;
            for (int k = 0; k < 2; k++) {
                vec3 l = k == 0 ? keyDirection() : rimDirection();
                vec3 lc = k == 0 ? keyColor() : rimColor();
                float tl = dot(tangent, l);
                float tv = dot(tangent, -r.dir);
                float sinTL = sqrt(max(1.0 - tl * tl, 0.0));
                float sinTV = sqrt(max(1.0 - tv * tv, 0.0));
                float spec = pow(max(sinTL * sinTV - tl * tv, 0.0), 30.0);
                float facing = smoothstep(-0.4, 0.4, dot(root, l));
                c += (albedo / PI * sinTL + vec3(0.06) * spec) * lc * facing * occlusion;
            }
            col = c;
            hit = true;
            break;
        }
    }
    if (!hit && inner > 0.0) {
        // Down to the skin.
        col = pow(furColor, vec3(2.2)) * 0.05;
    }
    fragColor = vec4(finish(col), 1.0);
}
