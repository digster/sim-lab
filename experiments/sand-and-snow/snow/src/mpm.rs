//! The Material Point Method on the GPU: buffers and passes for
//! `mpm.wgsl`, and the materials' parameters.
//!
//! Particles carry everything that moves (position, velocity, the affine
//! velocity field C, the deformation gradient F, the stress); the grid is
//! scratch space rebuilt every step, where momentum is exchanged and walls
//! are enforced. That split is what makes MPM good at snow and sand: the
//! grid handles contact and collisions for free, and the particles remember
//! how the material has been deformed.

use bytemuck::{Pod, Zeroable};
use glam::Vec3;

/// Grid nodes per side; the box is one unit (a metre) across.
pub const N: u32 = 64;
/// Particles per cell, two along each axis.
pub const PER_CELL: f32 = 8.0;
pub const GRAVITY: f32 = 9.81;
/// Nodes this close to the box's sides are walls (as `BOUND` in the shader).
pub const BOUND: u32 = 3;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Material {
    Snow,
    Sand,
    Jelly,
}

/// One particle, as `Particle` in `mpm.wgsl` (11 vec4s).
#[repr(C)]
#[derive(Clone, Copy, Debug, Pod, Zeroable)]
pub struct Particle {
    pub x: [f32; 4],
    pub v: [f32; 4],
    pub c: [[f32; 4]; 3],
    pub f: [[f32; 4]; 3],
    pub tau: [[f32; 4]; 3],
}

impl Particle {
    /// A particle at rest shape (F = I, no stress), moving at `v`; `seed`
    /// (0..1) varies its colour.
    pub fn new(x: Vec3, v: Vec3, seed: f32) -> Self {
        let mut f = [[0.0; 4]; 3];
        for (k, col) in f.iter_mut().enumerate() {
            col[k] = 1.0;
        }
        Self {
            x: [x.x, x.y, x.z, 1.0],
            v: [v.x, v.y, v.z, seed],
            c: [[0.0; 4]; 3],
            f,
            tau: [[0.0; 4]; 3],
        }
    }
}

#[repr(C)]
#[derive(Clone, Copy, Debug, Pod, Zeroable)]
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
    wall: f32,
    grain_radius: f32,
}

/// What a material is made of: Young's modulus E and Poisson's ratio ν
/// (stiffness and how much it bulges when squeezed), and its plasticity.
#[derive(Clone, Copy, Debug)]
pub struct Recipe {
    pub material: Material,
    /// Young's modulus with density 1 (so √(E) is roughly the speed of sound).
    pub youngs: f32,
    pub poisson: f32,
    /// Snow: critical compression and stretch (θc, θs) and hardening ξ.
    pub compress: f32,
    pub stretch: f32,
    pub hardening: f32,
    /// Sand: friction angle, degrees.
    pub friction_angle: f32,
}

impl Recipe {
    /// Stomakhin et al.'s reference snow (θc 2.5%, θs 0.75%, ξ 10), with
    /// E scaled to density 1 (theirs: 1.4·10⁵ Pa at 400 kg/m³).
    pub fn snow() -> Self {
        Self {
            material: Material::Snow,
            youngs: 350.0,
            poisson: 0.2,
            compress: 0.025,
            stretch: 0.0075,
            hardening: 10.0,
            friction_angle: 0.0,
        }
    }

    /// Dry sand: a friction angle of 30° (Klár et al. 2016).
    pub fn sand() -> Self {
        Self {
            material: Material::Sand,
            youngs: 350.0,
            poisson: 0.3,
            compress: 0.0,
            stretch: 0.0,
            hardening: 0.0,
            friction_angle: 30.0,
        }
    }

    /// A soft elastic solid that springs back.
    pub fn jelly() -> Self {
        Self {
            material: Material::Jelly,
            youngs: 120.0,
            poisson: 0.3,
            compress: 0.0,
            stretch: 0.0,
            hardening: 0.0,
            friction_angle: 0.0,
        }
    }
}

/// How the box behaves this step.
#[derive(Clone, Copy, Debug)]
pub struct Step {
    pub dt: f32,
    pub gravity: f32,
    /// The wall's x in the box (0..1), if there is one.
    pub wall: Option<f32>,
    /// Coulomb friction between the material and the floor.
    pub floor_friction: f32,
}

pub struct Mpm {
    params: wgpu::Buffer,
    particles: wgpu::Buffer,
    grid: wgpu::Buffer,
    /// The particles as the view draws them (`Grain`s), written by g2p.
    pub grains: wgpu::Buffer,
    group: wgpu::BindGroup,
    p2g: wgpu::ComputePipeline,
    grid_update: wgpu::ComputePipeline,
    g2p: wgpu::ComputePipeline,
    pub count: u32,
}

impl Mpm {
    pub fn new(device: &wgpu::Device, particles: &[Particle]) -> Self {
        use wgpu::util::DeviceExt;
        let module = device.create_shader_module(wgpu::include_wgsl!("mpm.wgsl"));
        let nodes = u64::from(N * N * N);
        let params = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("mpm params"),
            size: std::mem::size_of::<Params>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let particle_buffer = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("mpm particles"),
            contents: bytemuck::cast_slice(particles),
            usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC | wgpu::BufferUsages::COPY_DST,
        });
        let grid = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("mpm grid (fixed point)"),
            size: nodes * 16,
            usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let velocity = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("mpm grid velocity"),
            size: nodes * 16,
            usage: wgpu::BufferUsages::STORAGE,
            mapped_at_creation: false,
        });
        let grains = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("mpm grains"),
            size: (particles.len().max(1) * 32) as u64,
            usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_SRC,
            mapped_at_creation: false,
        });
        let storage = |binding| wgpu::BindGroupLayoutEntry {
            binding,
            visibility: wgpu::ShaderStages::COMPUTE,
            ty: wgpu::BindingType::Buffer {
                ty: wgpu::BufferBindingType::Storage { read_only: false },
                has_dynamic_offset: false,
                min_binding_size: None,
            },
            count: None,
        };
        let layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("mpm"),
            entries: &[
                wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::COMPUTE,
                    ty: wgpu::BindingType::Buffer {
                        ty: wgpu::BufferBindingType::Uniform,
                        has_dynamic_offset: false,
                        min_binding_size: None,
                    },
                    count: None,
                },
                storage(1),
                storage(2),
                storage(3),
                storage(4),
            ],
        });
        let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("mpm"),
            layout: &layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: params.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: particle_buffer.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: grid.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 3,
                    resource: velocity.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 4,
                    resource: grains.as_entire_binding(),
                },
            ],
        });
        let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("mpm"),
            bind_group_layouts: &[Some(&layout)],
            immediate_size: 0,
        });
        let pipeline = |entry: &str| {
            device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
                label: Some(entry),
                layout: Some(&pipeline_layout),
                module: &module,
                entry_point: Some(entry),
                compilation_options: Default::default(),
                cache: None,
            })
        };
        Self {
            params,
            p2g: pipeline("p2g"),
            grid_update: pipeline("grid_update"),
            g2p: pipeline("g2p"),
            particles: particle_buffer,
            grid,
            grains,
            group,
            count: particles.len() as u32,
        }
    }

    /// Sets the material and the step for the next `run`.
    pub fn configure(&self, queue: &wgpu::Queue, recipe: &Recipe, step: &Step) {
        let dx = 1.0 / N as f32;
        let volume = dx * dx * dx / PER_CELL;
        let mass = volume; // density 1
        let (e, nu) = (recipe.youngs, recipe.poisson);
        let s = recipe.friction_angle.to_radians().sin();
        let params = Params {
            n: N,
            count: self.count,
            material: recipe.material as u32,
            _pad0: 0,
            dx,
            inv_dx: N as f32,
            dt: step.dt,
            volume,
            mass,
            mu: e / (2.0 * (1.0 + nu)),
            lambda: e * nu / ((1.0 + nu) * (1.0 - 2.0 * nu)),
            // One particle's mass is 2^16 in the fixed-point grid.
            fixed: 65536.0 / mass,
            gravity: step.gravity,
            hardening: recipe.hardening,
            compress: recipe.compress,
            stretch: recipe.stretch,
            friction_alpha: (2.0f32 / 3.0).sqrt() * 2.0 * s / (3.0 - s),
            floor_friction: step.floor_friction,
            wall: step.wall.unwrap_or(-1.0),
            grain_radius: dx * 0.5,
        };
        queue.write_buffer(&self.params, 0, bytemuck::bytes_of(&params));
    }

    /// Records `steps` steps.
    pub fn run(&self, encoder: &mut wgpu::CommandEncoder, steps: u32) {
        let groups = self.count.div_ceil(64);
        for _ in 0..steps {
            encoder.clear_buffer(&self.grid, 0, None);
            let mut pass = encoder.begin_compute_pass(&Default::default());
            pass.set_bind_group(0, &self.group, &[]);
            pass.set_pipeline(&self.p2g);
            pass.dispatch_workgroups(groups, 1, 1);
            pass.set_pipeline(&self.grid_update);
            pass.dispatch_workgroups(N / 4, N / 4, N / 4);
            pass.set_pipeline(&self.g2p);
            pass.dispatch_workgroups(groups, 1, 1);
        }
    }

    /// Reads the particles back (for tests and measurements).
    pub fn read(&self, device: &wgpu::Device, queue: &wgpu::Queue) -> Vec<Particle> {
        let size = u64::from(self.count) * std::mem::size_of::<Particle>() as u64;
        let staging = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("mpm readback"),
            size,
            usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let mut encoder = device.create_command_encoder(&Default::default());
        encoder.copy_buffer_to_buffer(&self.particles, 0, &staging, 0, size);
        queue.submit([encoder.finish()]);
        let slice = staging.slice(..);
        slice.map_async(wgpu::MapMode::Read, |_| {});
        device.poll(wgpu::PollType::wait_indefinitely()).expect("readback");
        let out = bytemuck::cast_slice(&slice.get_mapped_range().expect("mapped")).to_vec();
        staging.unmap();
        out
    }
}

/// Particles filling a ball, two per cell along each axis, jittered.
pub fn ball(out: &mut Vec<Particle>, centre: Vec3, radius: f32, velocity: Vec3, rng: &mut impl FnMut() -> f32) {
    fill(out, centre - Vec3::splat(radius), centre + Vec3::splat(radius), velocity, rng, |p| {
        p.distance_squared(centre) <= radius * radius
    });
}

/// Particles filling an upright cylinder standing on `base`.
pub fn cylinder(out: &mut Vec<Particle>, base: Vec3, radius: f32, height: f32, rng: &mut impl FnMut() -> f32) {
    let lo = base - Vec3::new(radius, 0.0, radius);
    let hi = base + Vec3::new(radius, height, radius);
    fill(out, lo, hi, Vec3::ZERO, rng, |p| {
        let d = p - base;
        d.x * d.x + d.z * d.z <= radius * radius
    });
}

fn fill(
    out: &mut Vec<Particle>,
    lo: Vec3,
    hi: Vec3,
    velocity: Vec3,
    rng: &mut impl FnMut() -> f32,
    inside: impl Fn(Vec3) -> bool,
) {
    let step = 1.0 / (N as f32 * 2.0);
    let count = ((hi - lo) / step).ceil();
    for k in 0..count.z as i32 {
        for j in 0..count.y as i32 {
            for i in 0..count.x as i32 {
                let jitter = Vec3::new(rng(), rng(), rng()) * step;
                let p = lo + Vec3::new(i as f32, j as f32, k as f32) * step + jitter;
                if inside(p) {
                    out.push(Particle::new(p, velocity, rng()));
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rng() -> impl FnMut() -> f32 {
        let mut s = 7u64;
        move || {
            s ^= s << 13;
            s ^= s >> 7;
            s ^= s << 17;
            (s >> 40) as f32 / (1u64 << 24) as f32
        }
    }

    fn gpu() -> sand_snow_view::simlab::gpu::Gpu {
        sand_snow_view::simlab::gpu::Gpu::new_headless("mpm test").expect("a GPU")
    }

    fn run(gpu: &sand_snow_view::simlab::gpu::Gpu, mpm: &Mpm, steps: u32) {
        let mut encoder = gpu.device.create_command_encoder(&Default::default());
        mpm.run(&mut encoder, steps);
        gpu.queue.submit([encoder.finish()]);
    }

    fn momentum(particles: &[Particle]) -> Vec3 {
        particles.iter().map(|p| Vec3::new(p.v[0], p.v[1], p.v[2])).sum::<Vec3>() / particles.len() as f32
    }

    #[test]
    fn colliding_balls_keep_their_momentum_without_gravity_or_walls() {
        // Two snowballs meet head on, one twice as fast: whatever they do
        // to each other, the total momentum (all particles have equal mass)
        // stays what it was, as long as nothing touches the box.
        let gpu = gpu();
        let mut r = rng();
        let mut particles = Vec::new();
        ball(&mut particles, Vec3::new(0.35, 0.5, 0.5), 0.07, Vec3::new(2.0, 0.0, 0.0), &mut r);
        ball(&mut particles, Vec3::new(0.65, 0.5, 0.5), 0.07, Vec3::new(-1.0, 0.0, 0.0), &mut r);
        let mpm = Mpm::new(&gpu.device, &particles);
        let step = Step {
            dt: 1e-4,
            gravity: 0.0,
            wall: None,
            floor_friction: 0.0,
        };
        mpm.configure(&gpu.queue, &Recipe::snow(), &step);
        let before = momentum(&particles);
        for _ in 0..3 {
            run(&gpu, &mpm, 500);
        }
        let after = mpm.read(&gpu.device, &gpu.queue);
        let m = momentum(&after);
        assert!(after.iter().all(|p| p.x.iter().all(|v| v.is_finite())), "NaN");
        assert!((m - before).length() < 0.01, "momentum per particle {before} became {m}");
        // They met: the gap between the balls' facing sides closed.
        let left = after[..after.len() / 2].iter().map(|p| p.x[0]).fold(0.0, f32::max);
        let right = after[after.len() / 2..].iter().map(|p| p.x[0]).fold(1.0, f32::min);
        assert!(left > right - 0.02, "the balls never met: {left} vs {right}");
    }

    #[test]
    fn a_dropped_ball_comes_to_rest_on_the_floor() {
        for recipe in [Recipe::snow(), Recipe::sand(), Recipe::jelly()] {
            let gpu = gpu();
            let mut r = rng();
            let mut particles = Vec::new();
            ball(&mut particles, Vec3::new(0.5, 0.3, 0.5), 0.08, Vec3::ZERO, &mut r);
            let mpm = Mpm::new(&gpu.device, &particles);
            let step = Step {
                dt: 2e-4,
                gravity: GRAVITY,
                wall: None,
                floor_friction: 0.5,
            };
            mpm.configure(&gpu.queue, &recipe, &step);
            // Four seconds.
            for _ in 0..20 {
                run(&gpu, &mpm, 1000);
            }
            let after = mpm.read(&gpu.device, &gpu.queue);
            let floor = BOUND as f32 / N as f32;
            let lowest = after.iter().map(|p| p.x[1]).fold(1.0, f32::min);
            let fastest = after.iter().map(|p| Vec3::new(p.v[0], p.v[1], p.v[2]).length()).fold(0.0, f32::max);
            assert!(after.iter().all(|p| p.x.iter().all(|v| v.is_finite())), "{:?}: NaN", recipe.material);
            assert!(lowest > floor - 2.0 / N as f32, "{:?}: fell through the floor to {lowest}", recipe.material);
            assert!(fastest < 0.2, "{:?}: still moving at {fastest}", recipe.material);
        }
    }
}
