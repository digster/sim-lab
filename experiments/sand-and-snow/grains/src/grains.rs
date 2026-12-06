//! Grains as spheres that cannot overlap and resist sliding over each other:
//! position-based dynamics with friction, after Macklin, Müller, Chentanez
//! and Kim, "Unified Particle Physics for Real-Time Applications" (2014),
//! section 7.1 (granular materials).
//!
//! Each small step:
//! 1. **Predict.** Every grain moves with its velocity under gravity, to a
//!    predicted position `p`, ignoring the others.
//! 2. **Project contacts.** For every pair closer than the sum of their
//!    radii, push both apart along the line between them by half the
//!    overlap each (equal masses). Then friction, on the same contact: the
//!    part of their relative motion this step that slides along the contact
//!    is removed completely if it is small enough (static friction: less
//!    than `μs` times the overlap, so they stick), or reduced by `μk` times
//!    the overlap otherwise (kinetic friction: they slide). The floor is a
//!    contact with an immovable grain. Pairs are visited one after another
//!    (Gauss-Seidel), each seeing the corrections already made.
//! 3. **Update.** The velocity is what the grain actually moved this step,
//!    divided by the step: `v = (p − x) / h`, and `x = p`.
//!
//! Many small steps with one pass over the contacts each converge better
//! than few steps with many passes (Macklin et al., "Small Steps in Physics
//! Simulation", 2019), so a frame is cut into `substeps`.
//!
//! **Stacking.** One pass cannot carry the floor's push up through a heap
//! within a step: every contact is corrected once, each grain half the
//! overlap, so the heap stays soft and friction never gets the grip it
//! needs. Macklin et al.'s remedy (their section 5.4, after Guendelman et
//! al.'s shock propagation) is to treat lower grains as heavier while
//! contacts are projected: a grain's weight is `exp(−STACKING · height)`, so
//! in a contact the upper grain does most of the moving and the lower one
//! barely gives. The weights are used only to share each correction between
//! the two grains; the step's momentum is still what the corrections add up
//! to.
//!
//! Grains do not rotate: with only positions, a grain cannot roll, which
//! makes them behave like rough, angular sand rather than marbles.

use glam::Vec3;

pub const GRAVITY: Vec3 = Vec3::new(0.0, -9.81, 0.0);
/// How fast a grain's weight for contact handling falls with height (per
/// metre): about ×1.5 per layer of 2 cm grains. Much more and grains
/// balanced on top of one another stand as pillars.
pub const STACKING: f32 = 20.0;

pub struct Grains {
    pub x: Vec<Vec3>,
    pub v: Vec<Vec3>,
    pub radius: Vec<f32>,
    /// Predicted positions, reused between steps.
    p: Vec<Vec3>,
    grid: Grid,
}

/// Neighbour finding: grains sorted into cubic cells one largest diameter
/// across, so every contact is between grains in the same or adjacent
/// cells. Counting sort: `start[c]..start[c + 1]` indexes `order`.
struct Grid {
    cell: f32,
    origin: Vec3,
    dims: [usize; 3],
    start: Vec<u32>,
    order: Vec<u32>,
}

impl Grid {
    fn new(cell: f32, origin: Vec3, size: Vec3) -> Self {
        let dims = [
            (size.x / cell).ceil() as usize + 1,
            (size.y / cell).ceil() as usize + 1,
            (size.z / cell).ceil() as usize + 1,
        ];
        Self {
            cell,
            origin,
            dims,
            start: vec![0; dims[0] * dims[1] * dims[2] + 1],
            order: Vec::new(),
        }
    }

    fn coords(&self, p: Vec3) -> [usize; 3] {
        let q = (p - self.origin) / self.cell;
        [
            (q.x.max(0.0) as usize).min(self.dims[0] - 1),
            (q.y.max(0.0) as usize).min(self.dims[1] - 1),
            (q.z.max(0.0) as usize).min(self.dims[2] - 1),
        ]
    }

    fn index(&self, [i, j, k]: [usize; 3]) -> usize {
        (k * self.dims[1] + j) * self.dims[0] + i
    }

    fn build(&mut self, p: &[Vec3]) {
        self.start.iter_mut().for_each(|s| *s = 0);
        let cells: Vec<usize> = p.iter().map(|&q| self.index(self.coords(q))).collect();
        for &c in &cells {
            self.start[c + 1] += 1;
        }
        for c in 1..self.start.len() {
            self.start[c] += self.start[c - 1];
        }
        let mut next = self.start.clone();
        self.order.resize(p.len(), 0);
        for (i, &c) in cells.iter().enumerate() {
            self.order[next[c] as usize] = i as u32;
            next[c] += 1;
        }
    }
}

/// How the grains meet each other and the floor.
#[derive(Clone, Copy, Debug)]
pub struct Contact {
    /// Static friction coefficient: sliding smaller than this times the
    /// overlap is stopped.
    pub stick: f32,
    /// Kinetic friction coefficient: otherwise sliding is reduced by this
    /// times the overlap.
    pub slide: f32,
    /// The floor's height.
    pub floor: f32,
    /// A vertical cylindrical wall round the y axis of this radius, if any
    /// (to hold a column before it is released).
    pub wall: Option<f32>,
}

impl Grains {
    /// An empty box of grains: `origin` and `size` bound where grains can be
    /// (outside it they still move, but are not found as neighbours).
    pub fn new(max_radius: f32, origin: Vec3, size: Vec3) -> Self {
        Self {
            x: Vec::new(),
            v: Vec::new(),
            radius: Vec::new(),
            p: Vec::new(),
            grid: Grid::new(2.0 * max_radius, origin, size),
        }
    }

    pub fn add(&mut self, x: Vec3, v: Vec3, radius: f32) {
        self.x.push(x);
        self.v.push(v);
        self.radius.push(radius);
    }

    pub fn len(&self) -> usize {
        self.x.len()
    }

    pub fn is_empty(&self) -> bool {
        self.x.is_empty()
    }

    /// Advances by `dt` in `substeps` equal steps.
    pub fn step(&mut self, dt: f32, substeps: u32, contact: Contact) {
        let h = dt / substeps as f32;
        for _ in 0..substeps {
            self.substep(h, contact);
        }
    }

    fn substep(&mut self, h: f32, contact: Contact) {
        let n = self.x.len();
        self.p.resize(n, Vec3::ZERO);
        for i in 0..n {
            self.v[i] += GRAVITY * h;
            self.p[i] = self.x[i] + self.v[i] * h;
        }
        self.grid.build(&self.p);
        let dims = self.grid.dims;
        for i in 0..n {
            let [ci, cj, ck] = self.grid.coords(self.p[i]);
            for k in ck.saturating_sub(1)..(ck + 2).min(dims[2]) {
                for j in cj.saturating_sub(1)..(cj + 2).min(dims[1]) {
                    for g in ci.saturating_sub(1)..(ci + 2).min(dims[0]) {
                        let c = self.grid.index([g, j, k]);
                        for s in self.grid.start[c]..self.grid.start[c + 1] {
                            let o = self.grid.order[s as usize] as usize;
                            // Each pair once.
                            if o > i {
                                self.pair(i, o, contact);
                            }
                        }
                    }
                }
            }
            self.floor(i, contact);
            if let Some(r) = contact.wall {
                self.wall(i, r);
            }
        }
        for i in 0..n {
            self.v[i] = (self.p[i] - self.x[i]) / h;
            self.x[i] = self.p[i];
        }
    }

    /// Separates grains `a` and `b` if they overlap, then applies friction
    /// to their sliding.
    fn pair(&mut self, a: usize, b: usize, contact: Contact) {
        let d = self.p[a] - self.p[b];
        let reach = self.radius[a] + self.radius[b];
        let dist2 = d.length_squared();
        if dist2 >= reach * reach || dist2 < 1e-12 {
            return;
        }
        let dist = dist2.sqrt();
        let normal = d / dist;
        let overlap = reach - dist;
        // The lower grain counts as heavier (see the top of the file): `share`
        // is the part of each correction grain `a` takes.
        let share = 1.0 / (1.0 + (STACKING * (self.p[b].y - self.p[a].y)).exp());
        self.p[a] += normal * (overlap * share);
        self.p[b] -= normal * (overlap * (1.0 - share));
        // Friction: the relative motion this step, less its normal part.
        let moved = (self.p[a] - self.x[a]) - (self.p[b] - self.x[b]);
        let sliding = moved - normal * moved.dot(normal);
        let length = sliding.length();
        let fix = if length < contact.stick * overlap {
            sliding
        } else if length > 0.0 {
            sliding * (contact.slide * overlap / length).min(1.0)
        } else {
            Vec3::ZERO
        };
        self.p[a] -= fix * share;
        self.p[b] += fix * (1.0 - share);
    }

    /// The floor: an immovable contact below every grain.
    fn floor(&mut self, i: usize, contact: Contact) {
        let overlap = contact.floor + self.radius[i] - self.p[i].y;
        if overlap <= 0.0 {
            return;
        }
        self.p[i].y += overlap;
        let moved = self.p[i] - self.x[i];
        let sliding = Vec3::new(moved.x, 0.0, moved.z);
        let length = sliding.length();
        if length < contact.stick * overlap {
            self.p[i] -= sliding;
        } else if length > 0.0 {
            self.p[i] -= sliding * (contact.slide * overlap / length).min(1.0);
        }
    }

    /// A smooth vertical wall: grains stay inside radius `r` of the y axis.
    fn wall(&mut self, i: usize, r: f32) {
        let p = self.p[i];
        let out = (p.x * p.x + p.z * p.z).sqrt() + self.radius[i] - r;
        if out > 0.0 {
            let d = Vec3::new(p.x, 0.0, p.z).normalize_or_zero();
            self.p[i] -= d * out;
        }
    }

    /// For each grain, how many others are within `reach` diameters of it
    /// (for the renderer's ambient occlusion). Uses the last step's grid.
    pub fn crowding(&self, reach: f32) -> Vec<u32> {
        let dims = self.grid.dims;
        let mut out = vec![0; self.x.len()];
        for (i, slot) in out.iter_mut().enumerate() {
            let [ci, cj, ck] = self.grid.coords(self.x[i]);
            let r = self.radius[i] * 2.0 * reach;
            for k in ck.saturating_sub(1)..(ck + 2).min(dims[2]) {
                for j in cj.saturating_sub(1)..(cj + 2).min(dims[1]) {
                    for g in ci.saturating_sub(1)..(ci + 2).min(dims[0]) {
                        let c = self.grid.index([g, j, k]);
                        for s in self.grid.start[c]..self.grid.start[c + 1] {
                            let o = self.grid.order[s as usize] as usize;
                            if o != i && self.x[o].distance_squared(self.x[i]) < r * r {
                                *slot += 1;
                            }
                        }
                    }
                }
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ROUGH: Contact = Contact {
        stick: 0.6,
        slide: 0.5,
        floor: 0.0,
        wall: None,
    };

    fn bounded() -> Grains {
        Grains::new(0.01, Vec3::new(-1.0, -0.1, -1.0), Vec3::new(2.0, 2.0, 2.0))
    }

    #[test]
    fn overlapping_grains_are_pushed_apart_without_net_momentum() {
        let mut g = bounded();
        g.add(Vec3::new(0.0, 0.5, 0.0), Vec3::ZERO, 0.01);
        g.add(Vec3::new(0.015, 0.5, 0.0), Vec3::ZERO, 0.01);
        g.step(1.0 / 60.0, 8, ROUGH);
        let gap = g.x[0].distance(g.x[1]);
        assert!(gap >= 0.0199, "still overlapping: {gap}");
        // Gravity acts on both alike; the contact adds no net momentum.
        let sideways = g.v[0].x + g.v[1].x;
        assert!(sideways.abs() < 1e-4, "net sideways momentum {sideways}");
    }

    #[test]
    fn a_grain_comes_to_rest_on_the_floor() {
        let mut g = bounded();
        g.add(Vec3::new(0.0, 0.2, 0.0), Vec3::new(0.3, 0.0, 0.0), 0.01);
        for _ in 0..120 {
            g.step(1.0 / 60.0, 8, ROUGH);
        }
        assert!((g.x[0].y - 0.01).abs() < 1e-4, "height {}", g.x[0].y);
        assert!(g.v[0].length() < 1e-3, "still moving at {}", g.v[0].length());
    }

    #[test]
    fn a_heap_stands_with_friction_and_spreads_without() {
        // A column of grains, released: with friction it stands as a heap
        // much narrower than the frictionless puddle.
        let spread = |contact: Contact| {
            let mut g = bounded();
            let r = 0.01;
            for layer in 0..20 {
                for a in 0..6 {
                    for b in 0..6 {
                        let jitter = ((layer * 36 + a * 6 + b) as f32 * 0.618).fract() * 0.002;
                        g.add(
                            Vec3::new((a as f32 - 2.5) * 2.05 * r + jitter, r + layer as f32 * 2.05 * r, (b as f32 - 2.5) * 2.05 * r),
                            Vec3::ZERO,
                            r,
                        );
                    }
                }
            }
            for _ in 0..180 {
                g.step(1.0 / 60.0, 10, contact);
            }
            let widest = g.x.iter().map(|p| (p.x * p.x + p.z * p.z).sqrt()).fold(0.0f32, f32::max);
            assert!(g.x.iter().all(|p| p.y > 0.009), "a grain went through the floor");
            widest
        };
        let rough = spread(ROUGH);
        let smooth = spread(Contact {
            stick: 0.0,
            slide: 0.0,
            floor: 0.0,
            wall: None,
        });
        assert!(rough < 0.6 * smooth, "rough heap {rough} vs smooth puddle {smooth}");
    }
}
