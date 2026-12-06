// Property tests of the Isosurfaces meshers (run by
// scripts/experiment-tests.sh): every mesh is closed with a consistent
// outside (every edge used as often in one direction as the other), and
// marching tetrahedra's is also manifold (exactly two triangles an edge);
// the Euler characteristic matches the shape's topology; vertices lie near
// the surface; dual contouring follows the machined part's sharp edges
// more closely than surface nets, and without its cutoff and clamp it
// spikes. `--report` prints the measurements the READMEs quote.
const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const { field } = await import(`${root}/shared/field.ts`);
const { Grid } = await import(`${root}/shared/grid.ts`);
const { edges, euler, components, deviation, slivers } = await import(`${root}/shared/mesh.ts`);
const { eigenSymmetric } = await import(`${root}/dual-contouring/mesher.ts`);
const meshers = {
  "marching tetrahedra": (await import(`${root}/marching-tetrahedra/mesher.ts`)).mesh,
  "surface nets": (await import(`${root}/surface-nets/mesher.ts`)).mesh,
  "dual contouring": (await import(`${root}/dual-contouring/mesher.ts`)).mesh,
};

let failures = 0;
function check(ok, what) {
  if (!ok) {
    failures++;
    console.error("FAIL", what);
  }
}
const report = process.argv.includes("--report");

// The Jacobi eigensolver behind dual contouring: A v = λ v.
{
  const m = [4, 1, 0.5, 1, 3, 0.2, 0.5, 0.2, 1];
  const { values, vectors } = eigenSymmetric(m);
  let worst = 0;
  for (let e = 0; e < 3; e++) {
    const v = [vectors[e], vectors[3 + e], vectors[6 + e]];
    for (let r = 0; r < 3; r++) {
      const av = m[r * 3] * v[0] + m[r * 3 + 1] * v[1] + m[r * 3 + 2] * v[2];
      worst = Math.max(worst, Math.abs(av - values[e] * v[r]));
    }
  }
  check(worst < 1e-9, `eigenvectors: residual ${worst}`);
}

const SHAPES = ["Blobs", "Machined part", "Gyroid"];
const results = {};
for (const [shape, n] of [[0, 32], [1, 32], [2, 48]]) {
  const f = field(shape, 0);
  const grid = new Grid(n);
  grid.sample(f);
  for (const [name, mesher] of Object.entries(meshers)) {
    const started = performance.now();
    const mesh = mesher(grid, f, {});
    const ms = performance.now() - started;
    const e = edges(mesh);
    const chi = euler(mesh);
    const pieces = components(mesh);
    const off = deviation(mesh, f, grid.h);
    const thin = slivers(mesh);
    results[`${shape}/${name}`] = { chi, pieces, off, mesh };
    const what = `${SHAPES[shape]}, ${name}`;
    check(mesh.triangles.length > 0, `${what}: no triangles`);
    check(e.open === 0 && e.unpaired === 0, `${what}: ${e.open} open edges, ${e.unpaired} unpaired`);
    // Dual methods give a cell one vertex even when two sheets cross it
    // (a wall thinner than a cell), and the mesh pinches there.
    if (name === "marching tetrahedra") check(e.nonManifold === 0, `${what}: ${e.nonManifold} edges with more than two triangles`);
    if (report) {
      console.log(
        `${what} (${n}³): ${mesh.triangles.length / 3} triangles, ${mesh.positions.length / 3} vertices, ${ms.toFixed(1)} ms; ` +
          `χ ${chi}, ${pieces} piece(s), ${e.nonManifold} pinched edges; off the surface ${off.mean.toFixed(3)} cells on average, ` +
          `${off.p99.toFixed(3)} at the 99th percentile, ${off.max.toFixed(3)} at most; ` +
          `${(thin.thin * 100).toFixed(1)}% under 10° (${(thin.flat * 100).toFixed(2)}% without area)`,
      );
    }
  }
}

// Topology: blobs are spheres (χ = 2 each); the three meshers agree on
// the machined part. (Not on the gyroid: where its walls are thinner than
// a cell the samples do not settle the topology, and each method fills the
// gaps its own way.)
for (const name of Object.keys(meshers)) {
  const r = results[`0/${name}`];
  check(r.chi === 2 * r.pieces, `blobs, ${name}: χ ${r.chi} for ${r.pieces} pieces`);
  const here = results[`1/${name}`].chi;
  const mt = results["1/marching tetrahedra"].chi;
  check(here === mt, `machined part: ${name} has χ ${here}, marching tetrahedra ${mt}`);
}
// The machined part: a ball drilled through three ways, a surface of
// genus 5 (six openings into one middle): χ = 2 − 2 × 5.
check(results["1/marching tetrahedra"].chi === -8, `machined part: χ ${results["1/marching tetrahedra"].chi}, expected −8`);

// Vertices near the surface. Marching tetrahedra's lie on grid edges by
// interpolation; dual contouring's on the tangent planes.
check(results["0/marching tetrahedra"].off.mean < 0.05, "blobs: marching tetrahedra strays");
check(results["0/dual contouring"].off.mean < 0.05, "blobs: dual contouring strays");
// Sharp edges: dual contouring's 99th percentile is well under surface
// nets' (whose averages cut the edges off).
const sn = results["1/surface nets"].off.p99;
const dc = results["1/dual contouring"].off.p99;
check(dc < sn / 2, `machined part, 99th percentile: dual contouring ${dc.toFixed(3)} cells, surface nets ${sn.toFixed(3)}`);
// Without the cutoff and the clamp, flat regions' planes say nothing about
// where along them the vertex goes, and some vertices fly off.
{
  const f = field(1, 0);
  const grid = new Grid(32);
  grid.sample(f);
  const loose = deviation(meshers["dual contouring"](grid, f, { cutoff: 0, clamp: false }), f, grid.h);
  if (report) console.log(`dual contouring with no cutoff and no clamp: up to ${loose.max.toFixed(2)} cells off`);
  check(loose.max > 1 && results["1/dual contouring"].off.max < 0.5, `dual contouring spikes: ${loose.max} unguarded`);
}

console.log(`isosurfaces: ${failures} failures`);
if (failures > 0) process.exit(1);
