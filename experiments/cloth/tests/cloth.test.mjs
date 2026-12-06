// Property tests of the cloth solvers (run by scripts/experiment-tests.sh):
// the stable solvers stay bounded and as stiff as their READMEs say; the
// explicit one explodes where its README says and not where it does not;
// nothing goes through the floor or into the ball.
const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const { makeScene } = await import(`${root}/shared/cloth.ts`);
const step = {};
for (const s of ["explicit-springs", "verlet", "xpbd", "implicit"]) step[s] = (await import(`${root}/${s}/solver.ts`)).step;

let failures = 0;
function check(ok, what) {
  if (!ok) {
    failures++;
    console.error("FAIL", what);
  }
}

function run(name, params, seconds, scene = "Hanging from two corners", n = 24) {
  const cloth = makeScene(scene, n);
  for (let f = 0; f < seconds * 60; f++) {
    step[name](cloth, 1 / 60, params, f / 60);
    if (!cloth.finite()) return { cloth, exploded: true };
  }
  return { cloth, exploded: false, stretch: cloth.maxStretch() };
}

// Explicit springs: k = 2000 N/m on 1/576 kg particles needs about 40
// substeps a frame; 20 is not enough.
check(run("explicit-springs", { stiffness: 2000, substeps: 20 }, 1).exploded, "explicit, 20 substeps, should explode");
const steady = run("explicit-springs", { stiffness: 2000, substeps: 40 }, 5);
check(!steady.exploded && steady.stretch < 0.05, `explicit, 40 substeps, should hold (stretch ${steady.stretch})`);

// ...and damping limits the step too: without it 30 substeps hold, with
// c = 1 even 40 explode.
check(!run("explicit-springs", { stiffness: 2000, substeps: 30, damping: 0 }, 5).exploded, "explicit, no damping, 30 substeps, should hold");
check(run("explicit-springs", { stiffness: 2000, substeps: 40, damping: 1 }, 5).exploded, "explicit, damping 1, should explode");

// Verlet: stiffness comes from iterations.
const loose = run("verlet", { iterations: 5 }, 5);
const tight = run("verlet", { iterations: 40 }, 5);
check(tight.stretch < loose.stretch / 3, `verlet: 40 iterations (${tight.stretch}) much stiffer than 5 (${loose.stretch})`);

// XPBD: stiff cloth barely stretches with enough substeps.
const xpbd = run("xpbd", { stiffness: 1e5, substeps: 20 }, 5);
check(!xpbd.exploded && xpbd.stretch < 0.03, `xpbd stiff: stretch ${xpbd.stretch}`);

// Implicit Euler: stable at any stiffness, even in one step a frame.
const implicit = run("implicit", { stiffness: 5000 }, 5);
check(!implicit.exploded && implicit.stretch < 0.02, `implicit k=5000: stretch ${implicit.stretch}`);
const rigid = run("implicit", { stiffness: 5e5, substeps: 1 }, 3);
check(!rigid.exploded, "implicit k=5e5 should not explode");

// Collisions: after draping, nothing below the floor or inside the ball.
for (const name of ["verlet", "xpbd", "implicit"]) {
  const { cloth } = run(name, {}, 4, "Draped over a ball");
  const ball = cloth.ball;
  let inside = 0;
  let below = 0;
  for (let p = 0; p < cloth.count; p++) {
    const x = cloth.x[p * 3];
    const y = cloth.x[p * 3 + 1];
    const z = cloth.x[p * 3 + 2];
    if (y < cloth.floor) below++;
    if (Math.hypot(x - ball.centre[0], y - ball.centre[1], z - ball.centre[2]) < ball.radius * 0.99) inside++;
  }
  check(inside === 0 && below === 0, `${name} drape: ${inside} inside the ball, ${below} below the floor`);
}

console.log(`cloth: ${failures} failures`);
if (failures > 0) process.exit(1);
