// Property tests of the Chaos experiment's TypeScript models (run by
// scripts/experiment-tests.sh), against known numbers: the Lorenz
// system's largest Lyapunov exponent (about 0.906 at σ = 10, ρ = 28,
// β = 8/3) and its negative exponent where it settles (ρ = 14); RK4 keeping
// a double pendulum's energy; a low-energy pendulum swarm staying together
// while a high-energy one splits; the click-to-angles geometry. `--report`
// prints the numbers the READMEs quote.
const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const { lyapunov } = await import(`${root}/lorenz/lorenz.ts`);
const { Swarm, reach } = await import(`${root}/double-pendulum/pendulum.ts`);

let failures = 0;
function check(ok, what) {
  if (!ok) {
    failures++;
    console.error("FAIL", what);
  }
}
const report = process.argv.includes("--report");

// Lorenz: the largest Lyapunov exponent.
{
  const classic = lyapunov({ sigma: 10, rho: 28, beta: 8 / 3 }, 500);
  const settles = lyapunov({ sigma: 10, rho: 14, beta: 8 / 3 }, 200);
  if (report) console.log(`Lorenz: λ = ${classic.toFixed(3)} at ρ = 28, ${settles.toFixed(3)} at ρ = 14`);
  check(Math.abs(classic - 0.906) < 0.05, `Lorenz λ at ρ = 28: ${classic}`);
  check(settles < -0.1, `Lorenz λ at ρ = 14 should be negative: ${settles}`);
}

// Double pendulum: RK4 keeps the energy over 20 s of chaotic motion.
{
  const s = new Swarm(1, (170 * Math.PI) / 180, (170 * Math.PI) / 180, 0);
  const e0 = s.energy(0);
  let worst = 0;
  for (let i = 0; i < 20 * 600; i++) {
    s.step(1 / 600);
    worst = Math.max(worst, Math.abs(s.energy(0) - e0));
  }
  if (report) console.log(`pendulum: energy ${e0.toFixed(3)} J/kg, worst drift over 20 s ${worst.toExponential(2)}`);
  check(worst / Math.abs(e0) < 1e-5, `pendulum energy drift ${worst}`);
}

// A swarm a millionth of a radian apart: from 170°/170° it splits within
// 10 s; from 20°/25° (small swings, nearly two coupled linear
// oscillators) it is still together after 30 s.
{
  const time = (a1, a2, seconds) => {
    const s = new Swarm(20, (a1 * Math.PI) / 180, (a2 * Math.PI) / 180, 1e-6);
    const start = s.spread();
    let t = 0;
    while (t < seconds && s.spread() < 0.1) {
      for (let i = 0; i < 60; i++) s.step(1 / 600);
      t += 0.1;
    }
    return { t, ratio: s.spread() / start };
  };
  const wild = time(170, 170, 30);
  const calm = time(20, 25, 30);
  if (report) {
    console.log(`swarm from 170°/170°: spread 0.1 at t = ${wild.t.toFixed(1)} s`);
    console.log(`swarm from 20°/25°: spread grew ${calm.ratio.toFixed(1)}× in ${calm.t.toFixed(0)} s`);
  }
  check(wild.t < 10, `chaotic swarm took ${wild.t} s to split`);
  check(calm.t >= 30 && calm.ratio < 1000, `calm swarm grew ${calm.ratio}× by ${calm.t} s`);
}

// Clicking: the angles that put the lower bob at a point really do.
{
  for (const [x, y] of [[0.5, -1.2], [-1.3, 0.4], [0.1, 1.9]]) {
    const [t1, t2] = reach(x, y);
    const bx = Math.sin(t1) + Math.sin(t2);
    const by = -Math.cos(t1) - Math.cos(t2);
    check(Math.hypot(bx - x, by - y) < 1e-12, `reach(${x}, ${y}) lands at (${bx}, ${by})`);
  }
  check(reach(2.5, 0) === null, "beyond 2 m is out of reach");
}

console.log(`chaos: ${failures} failures`);
if (failures > 0) process.exit(1);
