// The distance field, by jump flooding (Rong and Tan, 2006): for every
// texel, the position of the nearest solid texel.
//
// Round 0 seeds it: a solid texel is its own nearest; others know none.
// Each later round, every texel looks at the nearest positions known by
// the eight texels `step` away (and itself) and keeps the closest. The
// step halves each round, 2048, 1024, … 1, so information spreads across
// the whole buffer in log₂(size) rounds; the result is the exact nearest
// for almost every texel. This pass runs 13 times per step (`repeat`),
// counting its rounds in w, so the field is rebuilt every step.

#define FIELD(c) texelFetch(field, c, 0)

const int ROUNDS = 13;

void main() {
    ivec2 c = ivec2(fragCoord);
    vec4 self = FIELD(c);
    int pass = int(self.w + 0.5);
    vec2 p = fragCoord;
    if (pass == 0) {
        fragColor = vec4(SCENE(c).a > 0.5 ? p : vec2(-1e6), 0.0, 1.0);
        return;
    }
    int jump = 1 << max(ROUNDS - 1 - pass, 0);
    vec2 best = self.xy;
    float bestD = distance(p, best);
    ivec2 size = ivec2(iResolution.xy);
    for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
            ivec2 n = c + ivec2(i, j) * jump;
            if (n.x < 0 || n.y < 0 || n.x >= size.x || n.y >= size.y) {
                continue;
            }
            vec2 seed = FIELD(n).xy;
            float d = distance(p, seed);
            if (d < bestD) {
                bestD = d;
                best = seed;
            }
        }
    }
    fragColor = vec4(best, 0.0, float((pass + 1) % ROUNDS));
}
