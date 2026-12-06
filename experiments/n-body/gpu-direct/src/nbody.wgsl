// The direct sum on the GPU: one invocation per body, each adding up the
// pull of every other body. The bodies are visited in tiles of 256: the
// workgroup first copies a tile's positions into its shared memory (each
// invocation copies one), waits, and then every invocation reads all 256
// from there. Each position is fetched from main memory once per workgroup
// instead of once per invocation, which is what makes N² affordable.
//
// One leapfrog step is two dispatches:
//   kick_drift:       v += a dt/2 (a from the end of the last step); x += v dt
//   accelerate_kick:  a = the pull at the new positions; v += a dt/2
// Neither writes what another invocation of the same dispatch reads
// (kick_drift touches only its own body; accelerate_kick reads every
// position but writes only its own velocity and acceleration).

struct Body {
    // xyz, mass
    position: vec4<f32>,
    // xyz, galaxy (0 or 1)
    velocity: vec4<f32>,
    // xyz, potential (for the energy)
    acceleration: vec4<f32>,
}

struct Params {
    count: u32,
    dt: f32,
    // Softening ε², so two stars passing close do not fling each other away.
    eps2: f32,
    pad: f32,
}

@group(0) @binding(0) var<storage, read_write> bodies: array<Body>;
@group(0) @binding(1) var<uniform> params: Params;

const TILE: u32 = 256u;
var<workgroup> tile: array<vec4<f32>, 256>;

@compute @workgroup_size(256)
fn kick_drift(@builtin(global_invocation_id) id: vec3<u32>) {
    let i = id.x;
    if i >= params.count {
        return;
    }
    let b = bodies[i];
    let v = b.velocity.xyz + 0.5 * params.dt * b.acceleration.xyz;
    bodies[i].velocity = vec4<f32>(v, b.velocity.w);
    bodies[i].position = vec4<f32>(b.position.xyz + params.dt * v, b.position.w);
}

@compute @workgroup_size(256)
fn accelerate_kick(@builtin(global_invocation_id) id: vec3<u32>, @builtin(local_invocation_index) local: u32) {
    let i = id.x;
    // Invocations past the last body still help fill the tiles (every
    // invocation must reach every barrier), but write nothing.
    let me = bodies[min(i, params.count - 1u)].position;
    var acc = vec3<f32>(0.0);
    var phi = 0.0;
    let tiles = (params.count + TILE - 1u) / TILE;
    for (var t = 0u; t < tiles; t++) {
        let j = t * TILE + local;
        // Past the end: a body of no mass, which pulls on nothing.
        tile[local] = select(vec4<f32>(0.0), bodies[min(j, params.count - 1u)].position, j < params.count);
        workgroupBarrier();
        for (var k = 0u; k < TILE; k++) {
            let other = tile[k];
            let d = other.xyz - me.xyz;
            let inv = inverseSqrt(dot(d, d) + params.eps2);
            let pull = other.w * inv;
            // a += m d / (r² + ε²)^(3/2); itself contributes d = 0.
            acc += d * (pull * inv * inv);
            phi -= pull;
        }
        workgroupBarrier();
    }
    if i >= params.count {
        return;
    }
    // The sum above included the body itself in the potential (−m/ε).
    phi += me.w * inverseSqrt(params.eps2);
    let v = bodies[i].velocity.xyz + 0.5 * params.dt * acc;
    bodies[i].velocity = vec4<f32>(v, bodies[i].velocity.w);
    bodies[i].acceleration = vec4<f32>(acc, phi);
}
