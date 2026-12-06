//! The bodies on the GPU and the two compute passes of a leapfrog step
//! (`nbody.wgsl`): set up from the recipe's stars, stepped a frame at a
//! time, and read back now and then for the energy.

use crate::galaxies::Star;

/// One body as the GPU sees it (and as the renderer reads it, as an
/// instance buffer).
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, bytemuck::Pod, bytemuck::Zeroable)]
pub struct Body {
    /// xyz, mass.
    pub position: [f32; 4],
    /// xyz, galaxy.
    pub velocity: [f32; 4],
    /// xyz, potential.
    pub acceleration: [f32; 4],
}

#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct Params {
    count: u32,
    dt: f32,
    eps2: f32,
    pad: f32,
}

const WORKGROUP: u32 = 256;

pub struct Gravity {
    pub bodies: wgpu::Buffer,
    pub count: u32,
    params: wgpu::Buffer,
    group: wgpu::BindGroup,
    kick_drift: wgpu::ComputePipeline,
    accelerate_kick: wgpu::ComputePipeline,
    eps: f32,
}

impl Gravity {
    /// Uploads the stars and computes their first accelerations.
    pub fn new(device: &wgpu::Device, queue: &wgpu::Queue, stars: &[Star], eps: f64) -> Self {
        let initial: Vec<Body> = stars
            .iter()
            .map(|s| Body {
                position: [
                    s.position.x as f32,
                    s.position.y as f32,
                    s.position.z as f32,
                    s.mass as f32,
                ],
                velocity: [
                    s.velocity.x as f32,
                    s.velocity.y as f32,
                    s.velocity.z as f32,
                    s.galaxy as f32,
                ],
                acceleration: [0.0; 4],
            })
            .collect();
        let bodies = wgpu::util::DeviceExt::create_buffer_init(
            device,
            &wgpu::util::BufferInitDescriptor {
                label: Some("bodies"),
                contents: bytemuck::cast_slice(&initial),
                usage: wgpu::BufferUsages::STORAGE
                    | wgpu::BufferUsages::VERTEX
                    | wgpu::BufferUsages::COPY_SRC
                    | wgpu::BufferUsages::COPY_DST,
            },
        );
        let params = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("step"),
            size: std::mem::size_of::<Params>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let module = device.create_shader_module(wgpu::include_wgsl!("nbody.wgsl"));
        // One layout for both entry points (layouts derived from each
        // pipeline would not accept each other's bind groups).
        let entry = |binding, ty| wgpu::BindGroupLayoutEntry {
            binding,
            visibility: wgpu::ShaderStages::COMPUTE,
            ty: wgpu::BindingType::Buffer {
                ty,
                has_dynamic_offset: false,
                min_binding_size: None,
            },
            count: None,
        };
        let layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("bodies"),
            entries: &[
                entry(0, wgpu::BufferBindingType::Storage { read_only: false }),
                entry(1, wgpu::BufferBindingType::Uniform),
            ],
        });
        let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("n-body"),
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
        let kick_drift = pipeline("kick_drift");
        let accelerate_kick = pipeline("accelerate_kick");
        let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("bodies"),
            layout: &layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: bodies.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: params.as_entire_binding(),
                },
            ],
        });
        let gravity = Self {
            bodies,
            count: stars.len() as u32,
            params,
            group,
            kick_drift,
            accelerate_kick,
            eps: eps as f32,
        };
        // The first accelerations: the second pass with no time step.
        gravity.configure(queue, 0.0);
        let mut encoder = device.create_command_encoder(&Default::default());
        {
            let mut pass = encoder.begin_compute_pass(&Default::default());
            gravity.dispatch(&mut pass, &gravity.accelerate_kick);
        }
        queue.submit([encoder.finish()]);
        gravity
    }

    /// Sets the time step for the passes recorded next.
    pub fn configure(&self, queue: &wgpu::Queue, dt: f32) {
        let params = Params {
            count: self.count,
            dt,
            eps2: self.eps * self.eps,
            pad: 0.0,
        };
        queue.write_buffer(&self.params, 0, bytemuck::bytes_of(&params));
    }

    fn dispatch(&self, pass: &mut wgpu::ComputePass<'_>, pipeline: &wgpu::ComputePipeline) {
        pass.set_pipeline(pipeline);
        pass.set_bind_group(0, &self.group, &[]);
        pass.dispatch_workgroups(self.count.div_ceil(WORKGROUP), 1, 1);
    }

    /// Records `steps` leapfrog steps (two dispatches each).
    pub fn run(&self, encoder: &mut wgpu::CommandEncoder, steps: u32) {
        let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
            label: Some("leapfrog"),
            timestamp_writes: None,
        });
        for _ in 0..steps {
            self.dispatch(&mut pass, &self.kick_drift);
            self.dispatch(&mut pass, &self.accelerate_kick);
        }
    }

    /// Copies the bodies back (waits for the GPU).
    pub fn read(&self, device: &wgpu::Device, queue: &wgpu::Queue) -> Vec<Body> {
        let size = u64::from(self.count) * std::mem::size_of::<Body>() as u64;
        let staging = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("readback"),
            size,
            usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
            mapped_at_creation: false,
        });
        let mut encoder = device.create_command_encoder(&Default::default());
        encoder.copy_buffer_to_buffer(&self.bodies, 0, &staging, 0, size);
        queue.submit([encoder.finish()]);
        let slice = staging.slice(..);
        slice.map_async(wgpu::MapMode::Read, |_| {});
        device.poll(wgpu::PollType::wait_indefinitely()).expect("readback");
        let bodies = bytemuck::cast_slice(&slice.get_mapped_range().expect("mapped bodies")).to_vec();
        staging.unmap();
        bodies
    }
}

/// Total energy, kinetic plus potential, in f64 from the GPU's per-body
/// potentials (each pair is in two bodies' potentials, hence the half).
pub fn energy(bodies: &[Body]) -> f64 {
    bodies
        .iter()
        .map(|b| {
            let m = f64::from(b.position[3]);
            let v2: f64 = b.velocity[..3].iter().map(|&v| f64::from(v) * f64::from(v)).sum();
            0.5 * m * v2 + 0.5 * m * f64::from(b.acceleration[3])
        })
        .sum()
}

/// Total momentum, in f64.
#[cfg(test)]
pub fn momentum(bodies: &[Body]) -> [f64; 3] {
    let mut p = [0.0; 3];
    for b in bodies {
        for (k, out) in p.iter_mut().enumerate() {
            *out += f64::from(b.position[3]) * f64::from(b.velocity[k]);
        }
    }
    p
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::galaxies::{Encounter, colliding_galaxies, direct};
    use simlab::gpu::Gpu;

    #[test]
    fn gpu_forces_match_the_f64_direct_sum() {
        let gpu = Gpu::new_headless("n-body test").expect("a GPU");
        let eps = 0.1;
        // Not a multiple of the workgroup: the last tile is partly empty.
        let stars = colliding_galaxies(1000, eps, &Encounter::default());
        let gravity = Gravity::new(&gpu.device, &gpu.queue, &stars, eps);
        let bodies = gravity.read(&gpu.device, &gpu.queue);
        let exact = direct(&stars, eps);
        let mut worst: f64 = 0.0;
        let mut worst_phi: f64 = 0.0;
        for (b, (a, phi)) in bodies.iter().zip(&exact) {
            let got = glam::DVec3::new(
                b.acceleration[0].into(),
                b.acceleration[1].into(),
                b.acceleration[2].into(),
            );
            worst = worst.max((got - *a).length() / a.length());
            worst_phi = worst_phi.max((f64::from(b.acceleration[3]) - phi).abs() / phi.abs());
        }
        println!("f32 on the GPU against f64: worst force error {worst:.2e}, worst potential error {worst_phi:.2e}");
        assert!(worst < 1e-4, "worst relative force error {worst}");
        assert!(worst_phi < 1e-5, "worst relative potential error {worst_phi}");
    }

    #[test]
    fn momentum_and_energy_over_a_collision() {
        let gpu = Gpu::new_headless("n-body test").expect("a GPU");
        let eps = 0.1;
        let stars = colliding_galaxies(4096, eps, &Encounter::default());
        let gravity = Gravity::new(&gpu.device, &gpu.queue, &stars, eps);
        let start = gravity.read(&gpu.device, &gpu.queue);
        let (e0, p0) = (energy(&start), momentum(&start));
        let scale: f64 = start
            .iter()
            .map(|b| {
                f64::from(b.position[3])
                    * b.velocity[..3]
                        .iter()
                        .map(|&v| f64::from(v).powi(2))
                        .sum::<f64>()
                        .sqrt()
            })
            .sum();
        gravity.configure(&gpu.queue, 0.01);
        let mut worst: f64 = 0.0;
        // t = 12, through the closest approach and out, in submissions of
        // 100 steps (see LEARNINGS: a few hundred passes per submission).
        for _ in 0..12 {
            let mut encoder = gpu.device.create_command_encoder(&Default::default());
            gravity.run(&mut encoder, 100);
            gpu.queue.submit([encoder.finish()]);
            let now = gravity.read(&gpu.device, &gpu.queue);
            worst = worst.max(((energy(&now) - e0) / e0).abs());
        }
        let p1 = momentum(&gravity.read(&gpu.device, &gpu.queue));
        let drift = (0..3).map(|k| (p1[k] - p0[k]).powi(2)).sum::<f64>().sqrt() / scale;
        println!(
            "over t = 12: momentum change {drift:.2e} of Σm|v|, worst energy error {:.3}%",
            worst * 100.0
        );
        assert!(drift < 1e-4, "momentum drifted by {drift}");
        assert!(worst < 0.01, "energy error {worst}");
    }
}
