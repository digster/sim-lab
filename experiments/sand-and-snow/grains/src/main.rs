//! Grains: sand as thousands of spheres with friction, poured into a heap
//! or released from a column, simulated on the CPU (see `grains.rs`) and
//! drawn as shadowed spheres by the experiment's shared view.

mod grains;

use glam::Vec3;
use grains::{Contact, Grains};
use sand_snow_view::{Camera, Grain, Pace, Stage, View};

const RADIUS: f32 = 0.01;
const DT: f32 = 1.0 / 60.0;
/// The spout stays this far above the top of the heap (as a funnel held
/// just above the apex in an angle-of-repose test), so grains land gently.
const SPOUT_ABOVE: f32 = 0.12;
const SPOUT_SPEED: f32 = 0.6;

#[derive(Clone, Debug, PartialEq)]
struct Setup {
    scene: String,
    count: usize,
    aspect: f32,
}

fn setup(view: &View) -> Setup {
    let p = &view.program;
    Setup {
        scene: p
            .params()
            .get("scene")
            .and_then(|v| v.as_str())
            .unwrap_or("Pour a heap")
            .to_owned(),
        count: p.param("count", 8000.0) as usize,
        aspect: p.param("aspect", 2.0) as f32,
    }
}

/// A small deterministic random number generator (xorshift), so every run
/// of a scene starts the same.
struct Rng(u64);

impl Rng {
    fn next(&mut self) -> f32 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 >> 40) as f32 / (1u64 << 24) as f32
    }
}

fn empty() -> Grains {
    Grains::new(RADIUS * 1.1, Vec3::new(-1.6, -0.05, -1.6), Vec3::new(3.2, 1.0, 3.2))
}

/// A grain's radius: a little spread of sizes, so grains do not stack in
/// a crystal.
fn radius(rng: &mut Rng) -> f32 {
    RADIUS * (0.9 + 0.2 * rng.next())
}

/// How long a column is held in its cylinder (settling into a random
/// packing) before the cylinder is lifted away, in frames.
const HOLD: u32 = 60;

/// The radius of the cylinder holding a column of `count` grains with the
/// given height-to-radius ratio (once settled, about 60% of it is grains).
fn column_radius(count: usize, aspect: f32) -> f32 {
    let grain = 4.0 / 3.0 * std::f32::consts::PI * RADIUS.powi(3);
    let volume = count as f32 * grain / 0.6;
    (volume / (std::f32::consts::PI * aspect)).cbrt()
}

/// Grains for a column: scattered loosely through the cylinder (taller than
/// the final column), so they settle into a random packing while the
/// cylinder holds them. A lattice would stack grains exactly on top of each
/// other, and frictional grains that cannot roll stand in such stacks.
fn column(count: usize, aspect: f32, rng: &mut Rng) -> Grains {
    let mut g = empty();
    let r = column_radius(count, aspect) - RADIUS * 1.1;
    let spacing = 2.4 * RADIUS;
    let across = (r / spacing).ceil() as i32;
    let mut layer = 0;
    while g.len() < count {
        for a in -across..=across {
            for b in -across..=across {
                let jitter = Vec3::new(rng.next() - 0.5, rng.next() - 0.5, rng.next() - 0.5) * 0.3 * RADIUS;
                let p = Vec3::new(a as f32 * spacing, RADIUS * 1.2 + layer as f32 * spacing, b as f32 * spacing) + jitter;
                if p.x * p.x + p.z * p.z > r * r || g.len() >= count {
                    continue;
                }
                g.add(p, Vec3::ZERO, radius(rng));
            }
        }
        layer += 1;
    }
    g
}

/// A patch of new grains at the spout: a hexagon of 19 (one in the middle,
/// rings of 6 and 12 around it), turned and shifted at random each time so
/// grains do not land exactly on top of earlier ones. (Jostling grains one
/// by one would make neighbours overlap, and overlapping grains burst
/// apart.)
fn pour(g: &mut Grains, count: usize, spout: Vec3, rng: &mut Rng) {
    let spacing = 2.3 * RADIUS;
    let turn = rng.next() * std::f32::consts::TAU;
    let (sin, cos) = turn.sin_cos();
    let shift = Vec3::new(rng.next() - 0.5, 0.0, rng.next() - 0.5) * RADIUS;
    for a in -2i32..=2 {
        for b in -2i32..=2 {
            // Hexagonal coordinates: within two steps of the centre.
            if (a + b).abs() > 2 || g.len() >= count {
                continue;
            }
            let x = (a as f32 + b as f32 * 0.5) * spacing;
            let z = b as f32 * spacing * 0.866;
            let offset = Vec3::new(x * cos - z * sin, 0.0, x * sin + z * cos) + shift;
            let wobble = Vec3::new(rng.next() - 0.5, 0.0, rng.next() - 0.5) * 0.05;
            g.add(spout + offset, Vec3::new(0.0, -SPOUT_SPEED, 0.0) + wobble, radius(rng));
        }
    }
}

/// Sand tones: most grains tan, some darker, a few pale, fixed per grain.
fn colour(i: usize) -> [f32; 3] {
    let h = ((i as u32).wrapping_mul(2654435761) >> 8) as f32 / (1u32 << 24) as f32;
    let shade = 0.85 + 0.25 * ((i as u32).wrapping_mul(40503) % 97) as f32 / 97.0;
    let base = if h < 0.1 {
        [0.3, 0.26, 0.22]
    } else if h < 0.15 {
        [0.78, 0.74, 0.66]
    } else {
        [0.62, 0.47, 0.29]
    };
    base.map(|c| c * shade)
}

/// The heap's slope: the highest grain in each ring around the centre
/// (rings 1.5 diameters wide), and a straight line fitted through those
/// heights between a fifth and four fifths of the heap's radius (the flank,
/// leaving out the rounded top and the scattered toe).
fn heap_angle(g: &Grains) -> f32 {
    if g.is_empty() {
        return 0.0;
    }
    let ring = 3.0 * RADIUS;
    let mut top = vec![f32::NAN; 200];
    for p in &g.x {
        let k = ((p.x * p.x + p.z * p.z).sqrt() / ring) as usize;
        // The ring's first grain, or a higher one.
        if k < top.len() && (top[k].is_nan() || p.y > top[k]) {
            top[k] = p.y;
        }
    }
    let rings: Vec<(f32, f32)> = top
        .iter()
        .enumerate()
        .filter(|(_, h)| !h.is_nan())
        .map(|(k, &h)| ((k as f32 + 0.5) * ring, h))
        .collect();
    let edge = rings.iter().map(|r| r.0).fold(0.0, f32::max);
    let flank: Vec<(f32, f32)> = rings.into_iter().filter(|r| r.0 > 0.2 * edge && r.0 < 0.8 * edge).collect();
    if flank.len() < 2 {
        return 0.0;
    }
    let n = flank.len() as f32;
    let (mx, my) = flank.iter().fold((0.0, 0.0), |a, r| (a.0 + r.0 / n, a.1 + r.1 / n));
    let (sxy, sxx) = flank
        .iter()
        .fold((0.0, 0.0), |a, r| (a.0 + (r.0 - mx) * (r.1 - my), a.1 + (r.0 - mx) * (r.0 - mx)));
    (-sxy / sxx).atan().to_degrees()
}

/// The height of the heap's top: the highest grain near the centre line
/// that is nearly still (falling grains are not the heap).
fn heap_top(g: &Grains) -> f32 {
    g.x.iter()
        .zip(&g.v)
        .filter(|(p, v)| p.x * p.x + p.z * p.z < (6.0 * RADIUS).powi(2) && v.length_squared() < 0.3 * 0.3)
        .map(|(p, _)| p.y)
        .fold(0.0, f32::max)
}

fn main() {
    let mut view = View::new("grains", Camera::new(30.0, 22.0, 1.9, Vec3::new(0.0, 0.15, 0.0)));
    let mut pace = Pace::new(60.0);
    let stage = Stage {
        floor: 0.0,
        floor_half: 1.6,
        focus: Vec3::new(0.0, 0.2, 0.0),
        reach: 0.9,
        sun: Vec3::new(-0.5, 0.8, 0.35),
        wall: None,
    };
    let mut current: Option<Setup> = None;
    let mut world = empty();
    let mut rng = Rng(1);
    let mut settled_report = false;
    let mut frames_since_full = 0u32;
    let mut frame = 0u32;
    let mut drawn: Vec<Grain> = Vec::new();
    loop {
        let Some(_events) = view.poll() else { return };
        let wanted = setup(&view);
        if current.as_ref() != Some(&wanted) {
            rng = Rng(1);
            world = if wanted.scene.starts_with("Collapse") {
                column(wanted.count, wanted.aspect, &mut rng)
            } else {
                empty()
            };
            eprintln!("grains: {} ({} grains)", wanted.scene, wanted.count);
            current = Some(wanted.clone());
            settled_report = false;
            frames_since_full = 0;
            frame = 0;
        }
        let collapse = wanted.scene.starts_with("Collapse");
        let contact = Contact {
            stick: view.program.param("friction", 0.6) as f32,
            slide: view.program.param("friction", 0.6) as f32 * 0.8,
            floor: 0.0,
            wall: (collapse && frame < HOLD).then(|| column_radius(wanted.count, wanted.aspect)),
        };
        if !view.program.paused() {
            if wanted.scene.starts_with("Pour") {
                // A new ring once the last has fallen clear of the spout.
                let spout = Vec3::new(0.0, (heap_top(&world) + SPOUT_ABOVE).min(0.8), 0.0);
                let clear = world.x.iter().rev().take(19).all(|p| p.y < spout.y - 2.3 * RADIUS);
                if clear {
                    pour(&mut world, wanted.count, spout, &mut rng);
                }
            }
            let substeps = view.program.param("substeps", 12.0) as u32;
            world.step(DT, substeps.max(1), contact);
            frame += 1;
            if world.len() >= wanted.count {
                frames_since_full += 1;
            }
            // Once everything is in and has had three seconds to settle,
            // report the heap's slope.
            if !settled_report && frames_since_full == 180 {
                let fastest = world.v.iter().map(|v| v.length()).fold(0.0, f32::max);
                let mut out: Vec<f32> = world.x.iter().map(|p| (p.x * p.x + p.z * p.z).sqrt()).collect();
                out.sort_by(f32::total_cmp);
                let base = out[(out.len() as f32 * 0.98) as usize];
                let height = world.x.iter().map(|p| p.y).fold(0.0, f32::max) + RADIUS;
                eprintln!(
                    "grains: settled, flank slope {:.1}°, height {:.3} m over base radius {:.3} m (friction {:.2}), fastest grain {:.3} m/s",
                    heap_angle(&world),
                    height,
                    base,
                    contact.stick,
                    fastest
                );
                settled_report = true;
            }
        }
        let crowd = world.crowding(1.6);
        drawn.clear();
        drawn.extend((0..world.len()).map(|i| Grain {
            centre: world.x[i].to_array(),
            radius: world.radius[i],
            colour: colour(i),
            open: (1.2 - crowd[i] as f32 / 12.0).clamp(0.25, 1.0),
        }));
        view.draw(&drawn, &stage);
        pace.wait();
    }
}
