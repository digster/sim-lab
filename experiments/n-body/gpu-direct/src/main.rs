//! N-body gravity in 3D on the GPU: the direct sum, every star on every
//! star, in a compute shader (`nbody.wgsl`, driven by `gravity.rs`), for two
//! galaxies whose disks are tilted against their orbit (`galaxies.rs`),
//! drawn as glowing points (`render.rs`, `view.wgsl`). Drag to orbit,
//! scroll to zoom.

mod galaxies;
mod gravity;
mod render;

use std::time::{Duration, Instant};

use galaxies::{Encounter, colliding_galaxies};
use gravity::{Gravity, energy};
use render::{Camera, View};
use simlab::protocol::ToProgram;

const DT: f32 = 0.01;

/// Everything that, when changed, starts the collision again.
#[derive(Clone, Debug, PartialEq)]
struct Setup {
    stars: usize,
    eps: f64,
    encounter: Encounter,
}

fn setup(view: &View) -> Setup {
    let p = &view.program;
    Setup {
        stars: p.param("stars", 16384.0).clamp(1024.0, 65536.0) as usize,
        eps: p.param("softening", 0.1),
        encounter: Encounter {
            pericentre: p.param("pericentre", 1.2),
            disk: p.param("disk", 0.3),
            tilts: [p.param("tilt1", 15.0), p.param("tilt2", 60.0)],
            ..Encounter::default()
        },
    }
}

fn main() {
    let mut view = View::new(Camera::new(20.0, 35.0, 9.0));
    let frame = Duration::from_secs_f64(1.0 / 60.0);
    let mut next = Instant::now();
    let mut current: Option<Setup> = None;
    let mut sim: Option<Gravity> = None;
    let mut steps = 0u32;
    let mut e0 = 0.0;
    loop {
        for event in view.program.events() {
            match event {
                ToProgram::Surface { .. } => view.resized(),
                ToProgram::Pointer { kind, x, y, delta, .. } => view.camera.pointer(kind, x, y, delta),
                ToProgram::Quit => return,
                _ => {}
            }
        }
        let wanted = setup(&view);
        if current.as_ref() != Some(&wanted) {
            let started = Instant::now();
            let stars = colliding_galaxies(wanted.stars, wanted.eps, &wanted.encounter);
            let gravity = Gravity::new(&view.gpu.device, &view.gpu.queue, &stars, wanted.eps);
            e0 = energy(&gravity.read(&view.gpu.device, &view.gpu.queue));
            eprintln!(
                "gpu-direct: {} stars, tilts {:?}, set up in {:.2} s",
                wanted.stars,
                wanted.encounter.tilts,
                started.elapsed().as_secs_f64()
            );
            sim = Some(gravity);
            current = Some(wanted);
            steps = 0;
        }
        let gravity = sim.as_ref().expect("a simulation");
        if !view.program.paused() {
            let per_frame = view.program.param("speed", 2.0).clamp(0.0, 20.0) as u32;
            if per_frame > 0 {
                gravity.configure(&view.gpu.queue, DT);
                let mut encoder = view.gpu.device.create_command_encoder(&Default::default());
                gravity.run(&mut encoder, per_frame);
                view.gpu.queue.submit([encoder.finish()]);
                // Every 6 time units: the energy error and the GPU's time
                // per step (waiting for it to finish, once).
                if steps / 600 != (steps + per_frame) / 600 {
                    let started = Instant::now();
                    let mut encoder = view.gpu.device.create_command_encoder(&Default::default());
                    gravity.run(&mut encoder, 10);
                    view.gpu.queue.submit([encoder.finish()]);
                    let now = energy(&gravity.read(&view.gpu.device, &view.gpu.queue));
                    let ms = started.elapsed().as_secs_f64() * 100.0;
                    steps += 10;
                    eprintln!(
                        "gpu-direct: t = {:.1}, energy error {:.4}%, about {ms:.2} ms a step",
                        (steps + per_frame) as f32 * DT,
                        (now - e0) / e0.abs() * 100.0
                    );
                }
                steps += per_frame;
            }
        }
        let brightness = view.program.param("brightness", 1.0) as f32;
        view.draw(&gravity.bodies, gravity.count, brightness);
        next += frame;
        match next.checked_duration_since(Instant::now()) {
            Some(wait) => std::thread::sleep(wait),
            None => next = Instant::now(),
        }
    }
}
