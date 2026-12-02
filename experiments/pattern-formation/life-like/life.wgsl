// Life-like cellular automata on a torus, as a stateful shader.
//
// fs_cells is the buffer pass (the buffer `cells`): one generation per
// run. Every cell counts its eight live neighbours, then lives or dies by
// the rule's two lists: the counts at which a dead cell is born (B) and at
// which a live one survives (S). Conway's Life is B3/S23. A rule is stored
// as two bit masks: bit n set means "n neighbours". fs_main draws the
// cells. See README.md.
//
// Provided by Sim Lab: `frame` (resolution: the buffer's size in fs_cells,
// the pane's in fs_main; mouse; time; step count in time.w), `params`,
// and the buffer `cells` with `cells_sampler`.

// The rules, in the order the `rule` dropdown lists them.
const BIRTH = array<u32, 8>(
    (1u << 3u),                                      // Life        B3
    (1u << 3u) | (1u << 6u),                         // HighLife    B36
    (1u << 3u) | (1u << 6u) | (1u << 7u) | (1u << 8u), // Day & Night B3678
    (1u << 2u),                                      // Seeds       B2
    (1u << 3u),                                      // Maze        B3
    (1u << 3u),                                      // Coral       B3
    (1u << 4u) | (1u << 6u) | (1u << 7u) | (1u << 8u), // Anneal      B4678
    (1u << 3u) | (1u << 5u) | (1u << 6u) | (1u << 7u) | (1u << 8u), // Diamoeba B35678
);
const SURVIVE = array<u32, 8>(
    (1u << 2u) | (1u << 3u),                                          // S23
    (1u << 2u) | (1u << 3u),                                          // S23
    (1u << 3u) | (1u << 4u) | (1u << 6u) | (1u << 7u) | (1u << 8u),     // S34678
    0u,                                                               // S (none)
    (1u << 1u) | (1u << 2u) | (1u << 3u) | (1u << 4u) | (1u << 5u),     // S12345
    (1u << 4u) | (1u << 5u) | (1u << 6u) | (1u << 7u) | (1u << 8u),     // S45678
    (1u << 3u) | (1u << 5u) | (1u << 6u) | (1u << 7u) | (1u << 8u),     // S35678
    (1u << 5u) | (1u << 6u) | (1u << 7u) | (1u << 8u),                // S5678
);

fn hash(p: vec2<u32>) -> f32 {
    var h = p.x * 1664525u + p.y * 1013904223u + 374761393u;
    h = (h ^ (h >> 15u)) * 2246822519u;
    h = (h ^ (h >> 13u)) * 3266489917u;
    h = h ^ (h >> 16u);
    return f32(h) / 4294967295.0;
}

// A cell's state, wrapping around the edges.
fn cell(p: vec2<i32>) -> vec4<f32> {
    let size = vec2<i32>(textureDimensions(cells));
    return textureLoad(cells, (p + size) % size, 0);
}

@fragment
fn fs_cells(@builtin(position) position: vec4<f32>) -> @location(0) vec4<f32> {
    let p = vec2<i32>(position.xy);
    let step = u32(frame.time.w);
    // The first step: a random soup at the chosen density.
    if (step == 0u) {
        let alive = select(0.0, 1.0, hash(vec2<u32>(p)) < params.density);
        return vec4<f32>(alive, 0.0, 0.0, 1.0);
    }
    let me = cell(p);
    // Drawing with the pointer brings cells to life.
    let pressed = frame.mouse.z > 0.5 && distance(position.xy, frame.mouse.xy) < 2.5;
    // Slow motion: only every `every`-th frame is a new generation.
    if (u32(frame.time.z) % u32(max(params.every, 1)) != 0u) {
        return select(me, vec4<f32>(1.0, 0.0, me.b, 1.0), pressed);
    }
    var n = 0u;
    for (var dy = -1; dy <= 1; dy++) {
        for (var dx = -1; dx <= 1; dx++) {
            if (dx != 0 || dy != 0) {
                n += u32(cell(p + vec2<i32>(dx, dy)).r > 0.5);
            }
        }
    }
    let rule = u32(params.rule);
    let wasAlive = me.r > 0.5;
    let mask = select(BIRTH[rule], SURVIVE[rule], wasAlive);
    let alive = ((mask >> n) & 1u) == 1u || pressed;
    // Age counts up while alive; the trail is full at death and fades.
    let age = select(0.0, min(me.g + 1.0 / 64.0, 1.0), alive && wasAlive);
    let trail = select(me.b * 0.94, 1.0, wasAlive && !alive);
    return vec4<f32>(select(0.0, 1.0, alive), age, select(trail, 0.0, alive), 1.0);
}

@fragment
fn fs_main(@builtin(position) position: vec4<f32>) -> @location(0) vec4<f32> {
    let size = vec2<f32>(textureDimensions(cells));
    // Sample by position in 0..1 (top-left origin, as the buffer pass wrote it).
    let uv = position.xy / frame.resolution.xy;
    let c = textureSampleLevel(cells, cells_sampler, uv, 0.0);
    // Newborn cells are pale gold; old ones settle into teal.
    let alive = mix(vec3<f32>(1.0, 0.92, 0.6), vec3<f32>(0.15, 0.75, 0.7), sqrt(c.g));
    var col = vec3<f32>(0.035, 0.035, 0.06);
    if (params.trails != 0) {
        col += vec3<f32>(0.35, 0.1, 0.45) * c.b * c.b;
    }
    col = mix(col, alive, c.r);
    // A faint grid when cells are big enough to see.
    let cellPixels = frame.resolution.x / size.x;
    let f = fract(uv * size);
    let edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)) * cellPixels;
    col *= mix(0.8, 1.0, smoothstep(0.0, 1.0, edge));
    return vec4<f32>(col, 1.0);
}
