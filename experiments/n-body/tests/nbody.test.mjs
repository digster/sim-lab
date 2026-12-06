// Property tests of the TypeScript N-body code (run by
// scripts/experiment-tests.sh): Barnes-Hut at θ = 0 is the direct sum; at
// θ = 0.5 its forces are close; the direct sum keeps momentum to rounding
// error; leapfrog keeps the energy error bounded.
const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const { collidingGalaxies, leapfrog, energy, momentum } = await import(`${root}/shared/nbody.ts`);
const direct = await import(`${root}/direct-sum/gravity.ts`);
const bh = await import(`${root}/barnes-hut/tree.ts`);

let failures = 0;
function check(ok, what) {
  if (!ok) {
    failures++;
    console.error("FAIL", what);
  }
}

const eps = 0.1;
const report = process.argv.includes("--report");

// Forces: θ = 0 against the direct sum, and θ = 0.5.
{
  const b = collidingGalaxies(1500, eps);
  direct.accelerate(b, eps);
  const ax = Float64Array.from(b.ax);
  const ay = Float64Array.from(b.ay);
  for (const theta of [0, 0.5, 1.0]) {
    bh.accelerate(b, eps, theta);
    let worst = 0;
    let sum = 0;
    for (let i = 0; i < b.n; i++) {
      const err = Math.hypot(b.ax[i] - ax[i], b.ay[i] - ay[i]) / Math.hypot(ax[i], ay[i]);
      worst = Math.max(worst, err);
      sum += err;
    }
    if (report) console.log(`theta ${theta}: mean force error ${(sum / b.n).toExponential(2)}, worst ${worst.toExponential(2)}`);
    if (theta === 0) check(worst < 1e-9, `θ = 0 should equal the direct sum (worst ${worst})`);
    if (theta === 0.5) check(sum / b.n < 0.01, `θ = 0.5 mean force error ${sum / b.n}`);
  }
}

// Momentum and energy over a collision.
{
  const b = collidingGalaxies(400, eps);
  direct.accelerate(b, eps);
  const p0 = momentum(b);
  const e0 = energy(b, eps);
  let worstEnergy = 0;
  for (let s = 0; s < 2000; s++) {
    leapfrog(b, 0.005, direct.accelerate, eps, 0);
    if (s % 100 === 99) worstEnergy = Math.max(worstEnergy, Math.abs((energy(b, eps) - e0) / e0));
  }
  const p1 = momentum(b);
  const dp = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
  if (report) console.log(`direct: momentum change ${dp.toExponential(2)}, worst relative energy error ${worstEnergy.toExponential(2)}`);
  check(dp < 1e-10, `direct sum momentum changed by ${dp}`);
  check(worstEnergy < 0.01, `leapfrog energy error ${worstEnergy}`);
}

console.log(`n-body: ${failures} failures`);
if (failures > 0) process.exit(1);
