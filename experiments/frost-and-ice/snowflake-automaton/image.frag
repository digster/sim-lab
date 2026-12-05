// Reiter's automaton, the picture: each pixel finds its hexagonal cell
// (rows of cells √3/2 apart, odd rows shifted half a cell), and ice is
// shaded by how much water it has gathered since it froze: older ice has
// gathered more, so the crystal's history shows as ridges and plates, much
// as light shows the structure inside a real snowflake.

#define S(c) texelFetch(snow, c, 0)

void main() {
    int n = textureSize(snow, 0).x;
    // The hexagonal grid spans n cells across and n·√3/2 rows' height;
    // fit it into the pane.
    vec2 extent = vec2(float(n), float(n) * 0.8660254);
    float scale = min(iResolution.x / extent.x, iResolution.y / extent.y);
    vec2 p = (fragCoord - 0.5 * iResolution.xy) / scale + 0.5 * extent;
    // The nearest cell centre among the candidates in two rows.
    float row = p.y / 0.8660254;
    ivec2 best = ivec2(0);
    float nearest = 1e9;
    for (int dy = 0; dy <= 1; dy++) {
        int y = int(floor(row)) + dy;
        float shift = (y & 1) == 1 ? 0.5 : 0.0;
        for (int dx = 0; dx <= 1; dx++) {
            int x = int(floor(p.x - shift)) + dx;
            vec2 centre = vec2(float(x) + shift + 0.5, float(y) * 0.8660254 + 0.4330127);
            float d = distance(p, centre);
            if (d < nearest) {
                nearest = d;
                best = ivec2(x, y);
            }
        }
    }
    vec3 sky = vec3(0.02, 0.04, 0.09);
    if (best.x < 0 || best.y < 0 || best.x >= n || best.y >= n) {
        fragColor = vec4(sky, 1.0);
        return;
    }
    vec4 s = S(best);
    if (s.x < 1.0) {
        // Vapour: a faint glow where it is plentiful.
        fragColor = vec4(sky + vec3(0.03, 0.05, 0.08) * clamp((s.x - 0.0) * 1.5, 0.0, 1.0), 1.0);
        return;
    }
    // Ice: how much it has gathered beyond freezing, banded.
    float gathered = s.x - 1.0;
    float band = 0.5 + 0.5 * cos(gathered * 40.0);
    vec3 ice = mix(vec3(0.55, 0.75, 0.98), vec3(1.0), 0.4 + 0.6 * band * exp(-gathered * 2.0));
    fragColor = vec4(ice, 1.0);
}
