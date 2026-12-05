// Reiter's snowflake automaton (Chaos, Solitons & Fractals, 2005): the
// buffer pass. The buffer `snow` is a hexagonal grid (odd rows shifted half
// a cell right) holding, per cell,
//
//   x  s, the amount of water: ice once s ≥ 1, vapour below
//
// Each step:
// 1. A cell is *receptive* if it is ice or touches ice.
// 2. Split s into what receptive cells hold (v = s there, else 0) and
//    what is free to diffuse (u = s elsewhere, 0 on receptive cells).
// 3. Receptive cells gain a constant γ from the air (vapour freezing on).
// 4. The free water diffuses: u ← u + (α/2)(ū − u), ū the mean of the six
//    neighbours' u (receptive neighbours count as 0: they absorb vapour).
// 5. s = u + v.
// The edge of the grid stays at the background vapour level β. Ice grows
// where vapour arrives fastest, at tips, which is again the instability
// that makes dendrites; the hexagonal grid gives six arms. β, γ and α
// choose between plates, stars, ferns and dendrites, as humidity and
// temperature do for real snow.

#define S(c) texelFetch(snow, c, 0).x

int size() {
    return int(iResolution.x);
}

bool inside(ivec2 c) {
    return c.x >= 0 && c.y >= 0 && c.x < size() && c.y < size();
}

// The six neighbours of a cell, for its row's parity.
ivec2 neighbour(ivec2 c, int k) {
    bool odd = (c.y & 1) == 1;
    if (k == 0) return c + ivec2(1, 0);
    if (k == 1) return c + ivec2(-1, 0);
    if (k == 2) return c + ivec2(odd ? 0 : -1, 1);
    if (k == 3) return c + ivec2(odd ? 1 : 0, 1);
    if (k == 4) return c + ivec2(odd ? 0 : -1, -1);
    return c + ivec2(odd ? 1 : 0, -1);
}

float stateAt(ivec2 c) {
    return inside(c) ? S(c) : beta;
}

bool receptive(ivec2 c) {
    if (stateAt(c) >= 1.0) {
        return true;
    }
    for (int k = 0; k < 6; k++) {
        if (stateAt(neighbour(c, k)) >= 1.0) {
            return true;
        }
    }
    return false;
}

void main() {
    ivec2 c = ivec2(fragCoord);
    if (iStep == 0) {
        ivec2 centre = ivec2(size() / 2);
        fragColor = vec4(c == centre ? 1.0 : beta, 0.0, 0.0, 0.0);
        return;
    }
    // The grid's edge is held at the background level.
    if (c.x == 0 || c.y == 0 || c.x == size() - 1 || c.y == size() - 1) {
        fragColor = vec4(beta, 0.0, 0.0, 0.0);
        return;
    }
    float s = S(c);
    bool here = receptive(c);
    float v = here ? s + gamma : 0.0;
    float u = here ? 0.0 : s;
    float mean = 0.0;
    for (int k = 0; k < 6; k++) {
        ivec2 n = neighbour(c, k);
        mean += receptive(n) ? 0.0 : stateAt(n);
    }
    mean /= 6.0;
    u += alpha * 0.5 * (mean - u);
    // The pointer plants a speck of ice.
    if (iMouse.z > 0.5 && iMouse.w > 0.5 && distance(vec2(c), iMouse.xy) < 2.0) {
        v = max(v, 1.0);
    }
    float frozenAt = texelFetch(snow, c, 0).y;
    float next = u + v;
    // Remember when the cell became ice, for the picture.
    if (next >= 1.0 && s < 1.0) {
        frozenAt = float(iStep);
    }
    fragColor = vec4(next, frozenAt, 0.0, 0.0);
}
