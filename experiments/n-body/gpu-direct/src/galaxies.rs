//! The two galaxies, in 3D: the recipe of `../shared/nbody.ts` (the same
//! random numbers, the same circular orbits balanced against each galaxy's
//! own measured pull), then each disk given a little thickness and tilted
//! against the orbit.
//!
//! Units as in the other algorithms: G = 1, each galaxy has mass 1, the
//! disks are about 1 across. The orbit lies in the x-z plane (y is up), so
//! the camera looks down on it at an angle.

use glam::DVec3;

/// One body as the recipe makes it (in f64; the GPU gets f32).
#[derive(Clone, Copy, Debug)]
pub struct Star {
    pub position: DVec3,
    pub velocity: DVec3,
    pub mass: f64,
    /// Which galaxy it started in (0 or 1), for colour.
    pub galaxy: u32,
}

/// How the two galaxies meet.
#[derive(Clone, Debug, PartialEq)]
pub struct Encounter {
    /// Closest approach of the centres on their parabolic orbit.
    pub pericentre: f64,
    /// The disk's share of each galaxy's mass; the rest is a central mass.
    pub disk: f64,
    /// Each disk's tilt against the orbit's plane, degrees, about the line
    /// joining the galaxies at the start: 0 turns with the orbit, 180
    /// against it, 90 stands on edge.
    pub tilts: [f64; 2],
    /// The disks' thickness (standard deviation of the stars' heights).
    pub thickness: f64,
    pub seed: u32,
}

impl Default for Encounter {
    fn default() -> Self {
        Self {
            pericentre: 1.2,
            disk: 0.3,
            tilts: [15.0, 60.0],
            thickness: 0.02,
            seed: 1,
        }
    }
}

/// The seeded generator of `../shared/nbody.ts` (`random`, mulberry32),
/// bit for bit.
pub fn mulberry32(seed: u32) -> impl FnMut() -> f64 {
    let mut a = seed;
    move || {
        a = a.wrapping_add(0x6d2b_79f5);
        let mut t = a;
        t = (t ^ (t >> 15)).wrapping_mul(t | 1);
        t ^= t.wrapping_add((t ^ (t >> 7)).wrapping_mul(t | 61));
        f64::from(t ^ (t >> 14)) / 4_294_967_296.0
    }
}

/// Circles the inward pull is measured on, points around each, and the
/// disk's edge: as in `../shared/nbody.ts`.
const RINGS: usize = 48;
const AROUND: usize = 16;
const REACH: f64 = 1.2;

/// A disk's inward pull averaged around circles of radius k/48 of REACH
/// about its centre, from bodies at `points` (in the disk's plane) with
/// masses `masses`, softened by `eps`. See `inwardPull` in
/// `../shared/nbody.ts`: a flat disk does not pull like a ball of the same
/// mass, and starting the stars at the ball's speeds makes rings.
pub fn inward_pull(points: &[(f64, f64)], masses: &[f64], eps: f64) -> [f64; RINGS + 1] {
    let mut pull = [0.0; RINGS + 1];
    for (k, out) in pull.iter_mut().enumerate().skip(1) {
        let radius = REACH * k as f64 / RINGS as f64;
        let mut sum = 0.0;
        for a in 0..AROUND {
            let angle = 2.0 * std::f64::consts::PI * a as f64 / AROUND as f64;
            let (s, c) = angle.sin_cos();
            let (px, py) = (radius * c, radius * s);
            let (mut fx, mut fy) = (0.0, 0.0);
            for (&(x, y), &m) in points.iter().zip(masses) {
                let (dx, dy) = (x - px, y - py);
                let r2 = dx * dx + dy * dy + eps * eps;
                let f = m / (r2 * r2.sqrt());
                fx += dx * f;
                fy += dy * f;
            }
            sum -= fx * c + fy * s;
        }
        *out = sum / AROUND as f64;
    }
    pull
}

fn pull_at(pull: &[f64; RINGS + 1], r: f64) -> f64 {
    let t = (r / REACH * RINGS as f64).min(RINGS as f64);
    let k = (t.floor() as usize).min(RINGS - 1);
    let f = t - k as f64;
    pull[k] * (1.0 - f) + pull[k + 1] * f
}

/// From the 2D recipe's plane (x, y, and z out of it) into the world: the
/// orbit's plane is x-z and its axis is y. A proper rotation, so a disk
/// turning anticlockwise in 2D turns about +y here.
fn world(v: DVec3) -> DVec3 {
    DVec3::new(v.x, v.z, -v.y)
}

/// Two disk galaxies on a parabolic collision course, `n` bodies in all.
pub fn colliding_galaxies(n: usize, eps: f64, encounter: &Encounter) -> Vec<Star> {
    let mut rand = mulberry32(encounter.seed);
    // Heights come from a second generator, so the main one draws exactly
    // the 2D recipe's numbers.
    let mut rand_height = mulberry32(encounter.seed ^ 0x9e37_79b9);
    let disk = encounter.disk;
    let half = n / 2;
    // A parabolic orbit of two unit masses (see `collidingGalaxies`).
    let separation: f64 = 6.0;
    let total = 2.0;
    let speed = (2.0 * total / separation).sqrt();
    let angular = (2.0 * total * encounter.pericentre).sqrt();
    let vt = angular / separation;
    let vr = -(speed * speed - vt * vt).max(0.0).sqrt();
    let mut stars = Vec::with_capacity(n);
    for g in 0..2 {
        let sign = if g == 0 { -0.5 } else { 0.5 };
        let centre = DVec3::new(sign * separation, 0.0, 0.0);
        let drift = DVec3::new(sign * vr, sign * vt, 0.0);
        let count = if g == 0 { half } else { n - half };
        stars.push(Star {
            position: world(centre),
            velocity: world(drift),
            mass: 1.0 - disk,
            galaxy: g as u32,
        });
        let star_mass = disk / (count - 1) as f64;
        let mut radii: Vec<f64> = (1..count)
            .map(|_| {
                loop {
                    let r = -0.25 * (rand() * rand()).ln();
                    if (0.03..=1.2).contains(&r) {
                        break r;
                    }
                }
            })
            .collect();
        radii.sort_by(f64::total_cmp);
        let angles: Vec<f64> = (1..count).map(|_| rand() * 2.0 * std::f64::consts::PI).collect();
        // The disk in its own plane, centred on its core (which is a body
        // too, at the origin), for the pull.
        let mut points = vec![(0.0, 0.0)];
        points.extend(radii.iter().zip(&angles).map(|(&r, &a)| (r * a.cos(), r * a.sin())));
        let mut masses = vec![1.0 - disk];
        masses.extend(std::iter::repeat_n(star_mass, count - 1));
        let pull = inward_pull(&points, &masses, eps);
        // Heights: roughly Gaussian (a sum of three uniforms).
        let heights: Vec<f64> = (1..count)
            .map(|_| encounter.thickness * 2.0 * (rand_height() + rand_height() + rand_height() - 1.5))
            .collect();
        let tilt = encounter.tilts[g].to_radians();
        let (ts, tc) = tilt.sin_cos();
        // Tilting about the line joining the galaxies (x).
        let turn = |v: DVec3| DVec3::new(v.x, v.y * tc - v.z * ts, v.y * ts + v.z * tc);
        for i in 0..count - 1 {
            let (r, a, h) = (radii[i], angles[i], heights[i]);
            let v = (r * pull_at(&pull, r)).sqrt();
            let (s, c) = a.sin_cos();
            let local = DVec3::new(r * c, r * s, h);
            let spin = DVec3::new(-v * s, v * c, 0.0);
            stars.push(Star {
                position: world(centre + turn(local)),
                velocity: world(drift + turn(spin)),
                mass: star_mass,
                galaxy: g as u32,
            });
        }
    }
    stars
}

/// Accelerations and potentials by the direct sum in f64, for the tests.
#[cfg(test)]
pub fn direct(stars: &[Star], eps: f64) -> Vec<(DVec3, f64)> {
    stars
        .iter()
        .enumerate()
        .map(|(i, a)| {
            let mut acc = DVec3::ZERO;
            let mut phi = 0.0;
            for (j, b) in stars.iter().enumerate() {
                if i == j {
                    continue;
                }
                let d = b.position - a.position;
                let r2 = d.length_squared() + eps * eps;
                let inv = 1.0 / r2.sqrt();
                acc += d * (b.mass * inv * inv * inv);
                phi -= b.mass * inv;
            }
            (acc, phi)
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_same_stars_as_the_typescript_galaxies_when_flat() {
        // collidingGalaxies(400, 0.1, { pericentre: 1.5, disk: 0.4 }) in
        // ../shared/nbody.ts, with the disks untilted and flat.
        let stars = colliding_galaxies(
            400,
            0.1,
            &Encounter {
                pericentre: 1.5,
                disk: 0.4,
                tilts: [0.0, 0.0],
                thickness: 0.0,
                seed: 1,
            },
        );
        let expected = [
            (
                1,
                [
                    -2.9700748647048516,
                    0.011541382974889942,
                    0.09520979979212774,
                    0.465723387267309,
                ],
            ),
            (
                199,
                [
                    -2.6649628585680967,
                    1.1140222155416555,
                    -0.5776916274289841,
                    0.07594358093920081,
                ],
            ),
            (
                201,
                [
                    3.0172502577393527,
                    -0.04199350464930963,
                    0.5331102305830901,
                    0.5683513303914193,
                ],
            ),
            (
                399,
                [
                    3.443759513979885,
                    -1.065992239394436,
                    0.5333260731653269,
                    0.5733212043210576,
                ],
            ),
        ];
        for (i, [x, y, vx, vy]) in expected {
            let s = stars[i];
            // In the world, 2D (x, y) is (x, 0, -y).
            let got = [s.position.x, -s.position.z, s.velocity.x, -s.velocity.z];
            for (g, e) in got.iter().zip([x, y, vx, vy]) {
                assert!(
                    (g - e).abs() < 1e-9 * e.abs().max(1.0),
                    "star {i}: {got:?} against {:?}",
                    [x, y, vx, vy]
                );
            }
            assert!(s.position.y.abs() < 1e-12 && s.velocity.y.abs() < 1e-12);
        }
    }

    #[test]
    fn total_mass_and_momentum() {
        let stars = colliding_galaxies(2000, 0.1, &Encounter::default());
        let mass: f64 = stars.iter().map(|s| s.mass).sum();
        assert!((mass - 2.0).abs() < 1e-12);
        // The galaxies move in opposite directions at equal speeds, and
        // each disk's stars are spread evenly around it: little net momentum.
        let momentum: DVec3 = stars.iter().map(|s| s.velocity * s.mass).sum();
        assert!(momentum.length() < 0.02, "{momentum}");
    }
}
