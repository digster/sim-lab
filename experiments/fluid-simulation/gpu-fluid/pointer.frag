// Remembers the pointer for the next step (position normalised to 0..1,
// and whether it is pressed), so velocity.frag can see how far it moved.
// This 1×1 buffer's iMouse is already in 0..1: the pointer is scaled to
// each buffer's size.

void main() {
    fragColor = vec4(iMouse.xy, iMouse.z, 1.0);
}
