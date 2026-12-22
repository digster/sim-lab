// Water in absorbent paper, as Chu and Tai had it ("MoXi", 2005): a lattice of
// places, and in each of them nine portions of water, one at rest and eight on
// their way to a neighbour. In every step the portions of a place are evened
// out a little (`gives`), and each goes to the place it is headed for. What the
// fibres are in the way of turns round.
//
// `water` holds how much there is (x), how it moves (y, z) and the portion at
// rest (w); `lines` those heading right, up, left and down; `diagonals` those
// between them.
//
// `fibres` says of every place how much fibre there is (x), and how much water
// its neighbours must hold before any crosses to it while it is dry (y).

const float DRY = 0.004;

ivec2 lineWay(int i) {
    return i == 0 ? ivec2(1, 0) : i == 1 ? ivec2(0, 1) : i == 2 ? ivec2(-1, 0) : ivec2(0, -1);
}
ivec2 diagonalWay(int i) {
    return i == 0 ? ivec2(1, 1) : i == 1 ? ivec2(-1, 1) : i == 2 ? ivec2(-1, -1) : ivec2(1, -1);
}
bool onSheet(ivec2 p) {
    return p.x >= 0 && p.y >= 0 && p.x < int(SHEET.x) && p.y < int(SHEET.y);
}
/** Four portions after evening out, all at once; `ex`, `ey` their directions, `share` how large each is at rest. */
vec4 gives(vec4 f, vec4 w, vec4 ex, vec4 ey, float share) {
    vec4 eu = ex * w.y + ey * w.z;
    // With little water about, it creeps rather than flows.
    float flows = smoothstep(0.0, 0.5, w.x);
    vec4 even = share * (w.x + flows * (3.0 * eu + 4.5 * eu * eu - 1.5 * dot(w.yz, w.yz)));
    return mix(f, even, 0.6);
}
vec4 linesFrom(ivec2 p, vec4 w) {
    return gives(texelFetch(lines, p, 0), w, vec4(1.0, 0.0, -1.0, 0.0), vec4(0.0, 1.0, 0.0, -1.0), 1.0 / 9.0);
}
vec4 diagonalsFrom(ivec2 p, vec4 w) {
    return gives(texelFetch(diagonals, p, 0), w, vec4(1.0, -1.0, -1.0, 1.0), vec4(1.0, 1.0, -1.0, -1.0), 1.0 / 36.0);
}
/** How freely water crosses between two neighbouring places: 0 not at all, 1 unhindered. */
float passes(vec4 fa, vec4 wa, vec4 fb, vec4 wb, float far) {
    // A dry place lets water in only when there is enough at its door. Where fibres lie
    // it is drawn in sooner, and so a blot grows whiskers.
    if (wa.x < DRY && wb.x < fa.y * far) return 0.0;
    if (wb.x < DRY && wa.x < fb.y * far) return 0.0;
    return 0.5 * (fa.z + fb.z);
}
