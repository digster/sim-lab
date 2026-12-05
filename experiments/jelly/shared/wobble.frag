// The jelly's wobble: the buffer pass every jelly algorithm shares. The
// buffer `wobble` is 2×1 texels: texel 0 holds the top's sideways
// displacement (xy, world units) and velocity (zw); texel 1 remembers the
// input: whether the pointer was down last step, where it went down (as a
// fraction of the pane) and whether Space was down.
//
// A poke is a click (pointer down and up without moving, so a drag only
// orbits the camera) or Space going down.
//
// The jelly's top is a damped spring pulled back to rest, `a = −ω² x − 2ζω v`,
// stepped with semi-implicit Euler: 3.2 wobbles a second (ω = 2π · 3.2),
// losing about half its swing every 0.35 s (damping ratio ζ = 0.1). It is
// dropped onto the plate when it starts, so it settles from a wobble.

const float FREQUENCY = 3.2;
const float DAMPING = 0.1;

void main() {
    vec4 state = texelFetch(wobble, ivec2(0, 0), 0);
    vec4 memory = texelFetch(wobble, ivec2(1, 0), 0);
    bool wasDown = memory.x > 0.5;
    vec2 pressedAt = memory.yz;
    bool keyWasDown = memory.w > 0.5;
    // This pass's pointer is in its own 2×1 texels; as a fraction of the
    // buffer it is the same fraction of the pane.
    vec2 pointer = iMouse.xy / iResolution.xy;
    bool down = iMouse.z > 0.5;
    bool key = keyDown(KEY_SPACE);
    if (int(fragCoord.x) == 1) {
        vec2 at = down && !wasDown ? pointer : pressedAt;
        fragColor = vec4(down ? 1.0 : 0.0, at, key ? 1.0 : 0.0);
        return;
    }

    vec2 offset = state.xy;
    vec2 velocity = state.zw;
    if (iStep == 0) {
        // Just set down on the plate.
        offset = vec2(0.0);
        velocity = vec2(2.6, -1.2);
    }
    bool click = wasDown && !down && distance(pointer, pressedAt) < 0.01;
    if (click || (key && !keyWasDown)) {
        // A click on one side of the pane pushes the top towards the other
        // side, and a little away from the camera; Space pushes it away.
        vec3 right = vec3(view[0][0], view[1][0], view[2][0]);
        vec3 forward = -vec3(view[0][2], view[1][2], view[2][2]);
        float side = click ? pressedAt.x * 2.0 - 1.0 : 0.0;
        vec2 push = -right.xz * side * 1.5 + forward.xz * 0.5;
        velocity += normalize(push) * 3.0;
    }
    float dt = clamp(iTimeDelta, 0.0, 1.0 / 30.0);
    float omega = 2.0 * PI * FREQUENCY;
    velocity += (-omega * omega * offset - 2.0 * DAMPING * omega * velocity) * dt;
    offset += velocity * dt;
    // Jelly tears beyond a point; this one just stops bending.
    float swing = length(offset);
    if (swing > 0.35) {
        offset *= 0.35 / swing;
    }
    fragColor = vec4(offset, velocity);
}
