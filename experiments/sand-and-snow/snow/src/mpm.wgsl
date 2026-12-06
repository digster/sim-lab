// The Material Point Method on the GPU (MLS-MPM, Hu et al. 2018), in a box
// one unit across, on an n×n×n grid. Each step runs three passes:
//
// 1. p2g: every particle spreads its mass and momentum (with its affine
//    velocity field C and the force from its stress) onto the 27 grid nodes
//    around it, weighted by quadratic B-splines. Many particles add to the
//    same node at once, so the grid holds 32-bit integers (fixed point,
//    FIXED units per particle mass) added with atomicAdd: WGSL has no
//    atomic float addition.
// 2. grid: each node turns momentum into velocity, adds gravity, and
//    enforces the walls (the floor with friction, the box's sides).
// 3. g2p: every particle reads its new velocity and C back from the same 27
//    nodes, moves, updates its deformation gradient F ← (I + dt C) F, applies
//    its material's plasticity, works out its stress for the next p2g, and
//    writes itself out for drawing.

struct Params {
    n: u32,
    count: u32,
    material: u32,
    _pad0: u32,
    dx: f32,
    inv_dx: f32,
    dt: f32,
    volume: f32,
    mass: f32,
    mu: f32,
    lambda: f32,
    fixed: f32,
    gravity: f32,
    hardening: f32,
    compress: f32,
    stretch: f32,
    friction_alpha: f32,
    floor_friction: f32,
    // The wall (sim x; material stays at larger x), or < 0 for none.
    wall: f32,
    grain_radius: f32,
};

struct Particle {
    // xyz position; w: Jp (snow: how much volume it has lost to plastic
    // compaction; sand: unused).
    x: vec4<f32>,
    // xyz velocity; w: a random number, for colour.
    v: vec4<f32>,
    // The affine velocity field C, the deformation gradient F and the
    // Kirchhoff stress tau, by columns (w unused).
    c0: vec4<f32>,
    c1: vec4<f32>,
    c2: vec4<f32>,
    f0: vec4<f32>,
    f1: vec4<f32>,
    f2: vec4<f32>,
    t0: vec4<f32>,
    t1: vec4<f32>,
    t2: vec4<f32>,
};

struct Grain {
    centre_radius: vec4<f32>,
    colour: vec4<f32>,
};

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> particles: array<Particle>;
@group(0) @binding(2) var<storage, read_write> grid: array<atomic<i32>>;
@group(0) @binding(3) var<storage, read_write> velocity: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read_write> grains: array<Grain>;

const SNOW: u32 = 0u;
const SAND: u32 = 1u;
const JELLY: u32 = 2u;
// Nodes this close to the box's sides are walls.
const BOUND: i32 = 3;

fn node_index(c: vec3<i32>) -> u32 {
    let n = i32(params.n);
    return u32((c.z * n + c.y) * n + c.x);
}

// Quadratic B-spline weights for the three nodes along each axis, from the
// particle's offset fx (in cells) from the first of them.
fn weights(fx: vec3<f32>) -> array<vec3<f32>, 3> {
    return array<vec3<f32>, 3>(
        0.5 * (1.5 - fx) * (1.5 - fx),
        0.75 - (fx - 1.0) * (fx - 1.0),
        0.5 * (fx - 0.5) * (fx - 0.5));
}

fn outer(a: vec3<f32>, b: vec3<f32>) -> mat3x3<f32> {
    return mat3x3<f32>(a * b.x, a * b.y, a * b.z);
}

@compute @workgroup_size(64)
fn p2g(@builtin(global_invocation_id) id: vec3<u32>) {
    let i = id.x;
    if (i >= params.count) {
        return;
    }
    let p = particles[i];
    let xp = p.x.xyz * params.inv_dx;
    let base = vec3<i32>(floor(xp - 0.5));
    let fx = xp - vec3<f32>(base);
    let w = weights(fx);
    let tau = mat3x3<f32>(p.t0.xyz, p.t1.xyz, p.t2.xyz);
    let C = mat3x3<f32>(p.c0.xyz, p.c1.xyz, p.c2.xyz);
    // MLS-MPM's force: −dt · V · 4/dx² · τ, folded into the affine term.
    let affine = tau * (-params.dt * params.volume * 4.0 * params.inv_dx * params.inv_dx) + C * params.mass;
    let momentum = p.v.xyz * params.mass;
    for (var a = 0; a < 3; a++) {
        for (var b = 0; b < 3; b++) {
            for (var c = 0; c < 3; c++) {
                let offset = vec3<i32>(a, b, c);
                let dpos = (vec3<f32>(offset) - fx) * params.dx;
                let weight = w[a].x * w[b].y * w[c].z;
                let mv = (momentum + affine * dpos) * weight * params.fixed;
                let k = node_index(base + offset) * 4u;
                atomicAdd(&grid[k], i32(round(mv.x)));
                atomicAdd(&grid[k + 1u], i32(round(mv.y)));
                atomicAdd(&grid[k + 2u], i32(round(mv.z)));
                atomicAdd(&grid[k + 3u], i32(round(weight * params.mass * params.fixed)));
            }
        }
    }
}

@compute @workgroup_size(4, 4, 4)
fn grid_update(@builtin(global_invocation_id) id: vec3<u32>) {
    let n = i32(params.n);
    let c = vec3<i32>(id);
    if (any(c >= vec3<i32>(n))) {
        return;
    }
    let k = node_index(c);
    let m = f32(atomicLoad(&grid[k * 4u + 3u]));
    if (m <= 0.0) {
        velocity[k] = vec4<f32>(0.0);
        return;
    }
    var v = vec3<f32>(f32(atomicLoad(&grid[k * 4u])), f32(atomicLoad(&grid[k * 4u + 1u])), f32(atomicLoad(&grid[k * 4u + 2u]))) / m;
    v.y -= params.dt * params.gravity;
    // The box's sides and ceiling: nothing moves out through them.
    if (c.x < BOUND && v.x < 0.0) { v.x = 0.0; }
    if (c.x > n - BOUND && v.x > 0.0) { v.x = 0.0; }
    if (c.z < BOUND && v.z < 0.0) { v.z = 0.0; }
    if (c.z > n - BOUND && v.z > 0.0) { v.z = 0.0; }
    if (c.y > n - BOUND && v.y > 0.0) { v.y = 0.0; }
    // The wall: like a side, at the wall's x.
    if (f32(c.x) * params.dx < params.wall && v.x < 0.0) { v.x = 0.0; }
    // The floor, with Coulomb friction: sliding slows by the friction
    // coefficient times the speed into the floor that was stopped.
    if (c.y < BOUND && v.y < 0.0) {
        let into = -v.y;
        v.y = 0.0;
        let slide = length(v.xz);
        if (slide > 0.0) {
            v = vec3<f32>(v.x, 0.0, v.z) * (max(slide - params.floor_friction * into, 0.0) / slide);
        }
    }
    velocity[k] = vec4<f32>(v, m / params.fixed);
}

// Eigen-decomposition of a symmetric 3×3 matrix by cyclic Jacobi
// rotations: returns the eigenvectors as columns of V and the eigenvalues.
struct Eigen {
    vectors: mat3x3<f32>,
    values: vec3<f32>,
};

fn jacobi(m: mat3x3<f32>) -> Eigen {
    var a = m;
    var v = mat3x3<f32>(vec3<f32>(1.0, 0.0, 0.0), vec3<f32>(0.0, 1.0, 0.0), vec3<f32>(0.0, 0.0, 1.0));
    for (var sweep = 0; sweep < 6; sweep++) {
        for (var pair = 0; pair < 3; pair++) {
            let p = select(select(1, 0, pair == 1), 0, pair == 0);
            let q = select(select(2, 2, pair == 1), 1, pair == 0);
            let apq = a[q][p];
            if (abs(apq) < 1e-12) {
                continue;
            }
            let theta = (a[q][q] - a[p][p]) / (2.0 * apq);
            let t = sign(theta) / (abs(theta) + sqrt(theta * theta + 1.0)) + select(0.0, 1.0, theta == 0.0);
            let cs = 1.0 / sqrt(t * t + 1.0);
            let sn = t * cs;
            // J: identity with a rotation in the (p, q) plane.
            var j = mat3x3<f32>(vec3<f32>(1.0, 0.0, 0.0), vec3<f32>(0.0, 1.0, 0.0), vec3<f32>(0.0, 0.0, 1.0));
            j[p][p] = cs;
            j[q][q] = cs;
            j[q][p] = sn;
            j[p][q] = -sn;
            a = transpose(j) * a * j;
            v = v * j;
        }
    }
    return Eigen(v, vec3<f32>(a[0][0], a[1][1], a[2][2]));
}

// F = U Σ Vᵀ, from the eigen-decomposition of FᵀF (Σ² its eigenvalues, V
// its eigenvectors) and U = F V Σ⁻¹. Good for the near-identity F of snow
// and sand, whose plasticity keeps Σ close to 1.
struct Svd {
    u: mat3x3<f32>,
    sigma: vec3<f32>,
    v: mat3x3<f32>,
};

fn svd(f: mat3x3<f32>) -> Svd {
    let e = jacobi(transpose(f) * f);
    let sigma = sqrt(max(e.values, vec3<f32>(1e-12)));
    let fv = f * e.vectors;
    let u = mat3x3<f32>(fv[0] / sigma.x, fv[1] / sigma.y, fv[2] / sigma.z);
    return Svd(u, sigma, e.vectors);
}

fn diag(d: vec3<f32>) -> mat3x3<f32> {
    return mat3x3<f32>(vec3<f32>(d.x, 0.0, 0.0), vec3<f32>(0.0, d.y, 0.0), vec3<f32>(0.0, 0.0, d.z));
}

const IDENTITY = mat3x3<f32>(vec3<f32>(1.0, 0.0, 0.0), vec3<f32>(0.0, 1.0, 0.0), vec3<f32>(0.0, 0.0, 1.0));

@compute @workgroup_size(64)
fn g2p(@builtin(global_invocation_id) id: vec3<u32>) {
    let i = id.x;
    if (i >= params.count) {
        return;
    }
    var p = particles[i];
    let xp = p.x.xyz * params.inv_dx;
    let base = vec3<i32>(floor(xp - 0.5));
    let fx = xp - vec3<f32>(base);
    let w = weights(fx);
    var v = vec3<f32>(0.0);
    var C = mat3x3<f32>(vec3<f32>(0.0), vec3<f32>(0.0), vec3<f32>(0.0));
    var density = 0.0;
    for (var a = 0; a < 3; a++) {
        for (var b = 0; b < 3; b++) {
            for (var c = 0; c < 3; c++) {
                let offset = vec3<i32>(a, b, c);
                let dpos = vec3<f32>(offset) - fx;
                let weight = w[a].x * w[b].y * w[c].z;
                let g = velocity[node_index(base + offset)];
                v += g.xyz * weight;
                C += outer(g.xyz, dpos) * (4.0 * params.inv_dx * weight);
                density += g.w * weight;
            }
        }
    }
    // Move, staying inside the box.
    let lo = params.dx * f32(BOUND - 1);
    let x = clamp(p.x.xyz + v * params.dt, vec3<f32>(lo), vec3<f32>(1.0 - lo));

    // Deformation: F ← (I + dt C) F.
    var F = (IDENTITY + C * params.dt) * mat3x3<f32>(p.f0.xyz, p.f1.xyz, p.f2.xyz);
    var jp = p.x.w;
    var tau: mat3x3<f32>;
    let J = determinant(F);
    if (params.material == JELLY) {
        // Neo-Hookean, purely elastic: τ = μ(FFᵀ − I) + λ ln(J) I.
        tau = (F * transpose(F) - IDENTITY) * params.mu + IDENTITY * (params.lambda * log(max(J, 1e-4)));
    } else if (params.material == SNOW) {
        // Stomakhin et al. 2013: stretch or squeeze beyond the critical
        // amounts becomes permanent (clamping Σ), compaction hardens the snow
        // (hardening^(1 − Jp)), and the stress is fixed corotated.
        let s = svd(F);
        let clamped = clamp(s.sigma, vec3<f32>(1.0 - params.compress), vec3<f32>(1.0 + params.stretch));
        jp = clamp(jp * (s.sigma.x * s.sigma.y * s.sigma.z) / (clamped.x * clamped.y * clamped.z), 0.6, 20.0);
        F = s.u * diag(clamped) * transpose(s.v);
        let h = clamp(exp(params.hardening * (1.0 - jp)), 0.1, 5.0);
        let je = clamped.x * clamped.y * clamped.z;
        let R = s.u * transpose(s.v);
        tau = (F - R) * transpose(F) * (2.0 * params.mu * h) + IDENTITY * (params.lambda * h * je * (je - 1.0));
    } else {
        // Sand (Klár et al. 2016): Drucker-Prager plasticity in log strain.
        // Pulled apart, sand has no strength (Σ → 1); squeezed and sheared
        // beyond the friction cone, the shear part is projected back onto
        // the cone. The stress is St. Venant-Kirchhoff in log strain.
        let s = svd(F);
        var e = log(max(s.sigma, vec3<f32>(1e-4)));
        let tr = e.x + e.y + e.z;
        if (tr >= 0.0) {
            e = vec3<f32>(0.0);
        } else {
            let dev = e - vec3<f32>(tr / 3.0);
            let norm = length(dev);
            let dgamma = norm + (3.0 * params.lambda + 2.0 * params.mu) / (2.0 * params.mu) * tr * params.friction_alpha;
            if (dgamma > 0.0 && norm > 1e-9) {
                e = e - dev * (dgamma / norm);
            }
        }
        F = s.u * diag(exp(e)) * transpose(s.v);
        let te = e.x + e.y + e.z;
        tau = s.u * diag(e * (2.0 * params.mu) + vec3<f32>(params.lambda * te)) * transpose(s.u);
    }

    p.x = vec4<f32>(x, jp);
    p.v = vec4<f32>(v, p.v.w);
    p.c0 = vec4<f32>(C[0], 0.0);
    p.c1 = vec4<f32>(C[1], 0.0);
    p.c2 = vec4<f32>(C[2], 0.0);
    p.f0 = vec4<f32>(F[0], 0.0);
    p.f1 = vec4<f32>(F[1], 0.0);
    p.f2 = vec4<f32>(F[2], 0.0);
    p.t0 = vec4<f32>(tau[0], 0.0);
    p.t1 = vec4<f32>(tau[1], 0.0);
    p.t2 = vec4<f32>(tau[2], 0.0);
    particles[i] = p;

    // For drawing: world position (the box's floor at y = 0, centred on
    // x = z = 0), colour by material, and how open to the sky (a particle
    // deep inside has about 8 particles' mass around it, one on the surface
    // about half that).
    let ground = params.dx * f32(BOUND);
    let world = vec3<f32>(x.x - 0.5, x.y - ground, x.z - 0.5);
    let seed = p.v.w;
    var colour: vec3<f32>;
    if (params.material == SNOW) {
        // Packed snow is a little greyer and bluer than fresh.
        colour = mix(vec3<f32>(0.86, 0.88, 0.92), vec3<f32>(0.62, 0.68, 0.78), clamp((1.0 - jp) * 3.0, 0.0, 1.0)) * (0.94 + 0.06 * seed);
    } else if (params.material == SAND) {
        colour = vec3<f32>(0.62, 0.47, 0.29) * (0.8 + 0.3 * seed);
    } else {
        colour = vec3<f32>(0.75, 0.12, 0.16) * (0.85 + 0.2 * seed);
    }
    let crowd = density / (8.0 * params.mass);
    grains[i] = Grain(vec4<f32>(world, params.grain_radius), vec4<f32>(colour, clamp(1.6 - crowd, 0.3, 1.0)));
}
