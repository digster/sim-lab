// Flowing lava, pass 2 of 2: move the lava and its heat (the buffer `lava`:
// x thickness in world units, y temperature in °C).
//
// Each cell loses what its pipes send out (`flux`, this step's) and gains
// what its neighbours' pipes send in. Temperature mixes by volume: the
// heat that stays plus the heat that arrives, over the new volume. Lava
// cools by radiating from its top: in a step it loses a share of its
// excess heat that grows as it gets thinner (a thin sheet has less heat
// under each patch of surface), so flow fronts and edges freeze first. The
// vent erupts fresh lava at 1150 °C, and pressing the pointer on the flow
// heats it back up (re-melting a crust) and adds a little lava there.

#define LAVA(c) texelFetch(lava, c, 0)
#define FLUX(c) texelFetch(flux, c, 0)

const float DT = 0.05;
const float ERUPTION = 1150.0;

// The point of the lava or ground under the pointer, as uv, or −1.
vec2 pointerUV() {
    if (iMouse.z < 0.5 || iMouse.w < 0.5) {
        return vec2(-1.0);
    }
    Ray r = cameraRay(iMouse.xy);
    for (int i = 0; i < 300; i++) {
        vec3 p = r.origin + r.dir * (float(i) * 0.15);
        vec2 uv = p.xz / SIZE + 0.5;
        if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) {
            continue;
        }
        if (p.y < ground(uv) + textureLod(lava, uv, 0.0).x) {
            return uv;
        }
    }
    return vec2(-1.0);
}

void main() {
    ivec2 c = ivec2(fragCoord);
    vec2 uv = (vec2(c) + 0.5) / float(CELLS);
    if (iStep == 0) {
        fragColor = vec4(0.0, 20.0, 0.0, 0.0);
        return;
    }
    vec4 s = LAVA(c);
    vec4 sending = FLUX(c);
    float leaving = (sending.x + sending.y + sending.z + sending.w) * DT;
    float volume = s.x - leaving;
    float heat = s.y * volume;
    ivec2 from[4] = ivec2[4](ivec2(-1, 0), ivec2(1, 0), ivec2(0, -1), ivec2(0, 1));
    for (int k = 0; k < 4; k++) {
        ivec2 n = c + from[k];
        if (n.x < 0 || n.y < 0 || n.x >= CELLS || n.y >= CELLS) {
            continue;
        }
        vec4 nf = FLUX(n);
        // The left neighbour sends right (x), the right one left (z), the
        // one below up (y), the one above down (w).
        float sent = (k == 0 ? nf.x : k == 1 ? nf.z : k == 2 ? nf.y : nf.w) * DT;
        volume += sent;
        heat += sent * LAVA(n).y;
    }
    // The vent.
    if (distance(uv, ventUV()) < 0.02) {
        float added = eruption * DT * 0.08;
        volume += added;
        heat += added * ERUPTION;
    }
    // The pointer: heat (and a little lava) where it presses.
    vec2 p = pointerUV();
    if (p.x >= 0.0 && distance(uv, p) < 0.03) {
        volume += DT * 0.05;
        heat = max(heat, volume * ERUPTION);
    }
    float T = volume > 1e-5 ? heat / volume : 20.0;
    // Radiative cooling, faster where the lava is thin.
    T -= (T - 20.0) * cooling * 0.0002 * DT / max(volume, 0.02);
    fragColor = vec4(max(volume, 0.0), clamp(T, 20.0, 1300.0), 0.0, 0.0);
}
