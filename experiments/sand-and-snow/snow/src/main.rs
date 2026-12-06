//! Snow: the Material Point Method in 3D on the GPU (see `mpm.rs` and
//! `mpm.wgsl`), drawn as particles by the experiment's shared view.
//! Snowballs collide, hit a wall, or a column collapses, in snow, sand or
//! jelly.

mod mpm;

use glam::Vec3;
use mpm::{BOUND, GRAVITY, Mpm, N, Recipe, Step};
use sand_snow_view::{Camera, Pace, Stage, View, Wall};

/// The box's x where the wall stands, in the "throw at a wall" scene (the
/// material stays at larger x; the starting camera looks at the wall's face).
const WALL: f32 = 0.2;

#[derive(Clone, Debug, PartialEq)]
struct Setup {
    scene: String,
    material: String,
    speed: f32,
}

fn choice(view: &View, name: &str, default: &str) -> String {
    view.program
        .params()
        .get(name)
        .and_then(|v| v.as_str())
        .unwrap_or(default)
        .to_owned()
}

fn recipe(material: &str) -> Recipe {
    match material {
        "Sand" => Recipe::sand(),
        "Jelly" => Recipe::jelly(),
        _ => Recipe::snow(),
    }
}

/// The scene's particles, in box coordinates (0..1; the floor is at
/// BOUND cells up).
fn scene(name: &str, speed: f32) -> Vec<mpm::Particle> {
    let mut s = 12345u64;
    let mut rng = move || {
        s ^= s << 13;
        s ^= s >> 7;
        s ^= s << 17;
        (s >> 40) as f32 / (1u64 << 24) as f32
    };
    let floor = BOUND as f32 / N as f32;
    let mut out = Vec::new();
    if name.starts_with("Two") {
        // Slightly off centre, so they glance as well as squash.
        mpm::ball(&mut out, Vec3::new(0.17, floor + 0.3, 0.47), 0.085, Vec3::new(speed, 1.0, 0.0), &mut rng);
        mpm::ball(&mut out, Vec3::new(0.83, floor + 0.32, 0.53), 0.085, Vec3::new(-speed, 0.9, 0.0), &mut rng);
    } else if name.starts_with("Throw") {
        mpm::ball(&mut out, Vec3::new(0.8, floor + 0.3, 0.5), 0.09, Vec3::new(-speed, 1.2, 0.0), &mut rng);
    } else {
        mpm::cylinder(&mut out, Vec3::new(0.5, floor, 0.5), 0.09, 0.32, &mut rng);
    }
    out
}

fn main() {
    let mut view = View::new("snow", Camera::new(25.0, 18.0, 1.5, Vec3::new(0.0, 0.15, 0.0)));
    let mut pace = Pace::new(60.0);
    let mut current: Option<Setup> = None;
    let mut sim: Option<Mpm> = None;
    let mut frames = 0u32;
    loop {
        let Some(_events) = view.poll() else { return };
        let wanted = Setup {
            scene: choice(&view, "scene", "Two snowballs collide"),
            material: choice(&view, "material", "Snow"),
            speed: view.program.param("speed", 3.0) as f32,
        };
        if current.as_ref() != Some(&wanted) {
            let particles = scene(&wanted.scene, wanted.speed);
            eprintln!("snow: {} in {} ({} particles)", wanted.scene, wanted.material, particles.len());
            sim = Some(Mpm::new(&view.gpu().device, &particles));
            current = Some(wanted.clone());
            frames = 0;
        }
        let mpm = sim.as_ref().expect("a simulation");
        let wall = wanted.scene.starts_with("Throw");
        let mut recipe = recipe(&wanted.material);
        recipe.friction_angle = view.program.param("angle", 35.0) as f32;
        let substeps = view.program.param("substeps", 40.0) as u32;
        let step = Step {
            dt: view.program.param("dt", 1.0) as f32 * 1e-4,
            gravity: GRAVITY,
            wall: wall.then_some(WALL),
            floor_friction: view.program.param("friction", 0.4) as f32,
        };
        if !view.program.paused() {
            mpm.configure(&view.gpu().queue, &recipe, &step);
            let mut encoder = view.gpu().device.create_command_encoder(&Default::default());
            mpm.run(&mut encoder, substeps);
            view.gpu().queue.submit([encoder.finish()]);
            frames += 1;
            if frames == 300 {
                let particles = mpm.read(&view.gpu().device, &view.gpu().queue);
                let floor = BOUND as f32 / N as f32;
                let top = particles.iter().map(|p| p.x[1]).fold(0.0, f32::max) - floor;
                let packed = particles.iter().filter(|p| p.x[3] < 0.98).count();
                eprintln!(
                    "snow: after {:.2} s simulated, highest particle {:.3} m, {:.0}% compacted (Jp < 0.98)",
                    300.0 * substeps as f32 * step.dt,
                    top,
                    100.0 * packed as f32 / particles.len() as f32
                );
            }
        }
        let stage = Stage {
            floor: 0.0,
            floor_half: 1.2,
            focus: Vec3::new(0.0, 0.2, 0.0),
            reach: 0.75,
            sun: Vec3::new(0.55, 0.75, 0.35),
            wall: wall.then_some(Wall {
                x: WALL - 0.5 - 0.5 / N as f32,
                half_width: 0.5 - BOUND as f32 / N as f32,
                height: 0.6,
            }),
        };
        view.draw_buffer(&mpm.grains, mpm.count, &stage);
        pace.wait();
    }
}
