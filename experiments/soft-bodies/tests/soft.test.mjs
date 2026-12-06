// Property tests of the soft-body solvers (run by scripts/experiment-tests.sh).
// A cube is dropped, then pressed by a plate to about half its height and
// released: XPBD with volume constraints keeps its volume; shape matching
// springs back to its volume; the mass-spring lattice loses volume.
const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const { Body } = await import(`${root}/shared/body.ts`);
const solver = {};
for (const s of ["mass-spring", "shape-matching", "xpbd-tetrahedra"]) solver[s] = await import(`${root}/${s}/solver.ts`);

let failures = 0;
function check(ok, what) {
  if (!ok) {
    failures++;
    console.error("FAIL", what);
  }
}

function height(body) {
  let lo = Infinity;
  let hi = -Infinity;
  for (let p = 0; p < body.count; p++) {
    lo = Math.min(lo, body.x[p * 3 + 1]);
    hi = Math.max(hi, body.x[p * 3 + 1]);
  }
  return hi - lo;
}

export function squash(name, params = {}) {
  const body = new Body(6);
  solver[name].reset?.();
  const run = (frames, press) => {
    // The plate is a constraint applied in every substep, like the floor.
    body.ceiling = press ?? Infinity;
    let minVolume = Infinity;
    for (let f = 0; f < frames; f++) {
      solver[name].step(body, 1 / 60, params);
      if (!body.finite()) return { exploded: true };
      minVolume = Math.min(minVolume, body.volumeRatio());
    }
    return { minVolume };
  };
  run(120, null); // drop and settle
  const restHeight = height(body);
  const pressed = run(90, restHeight * 0.5); // press to half its height
  const released = run(120, null);
  return {
    restHeight,
    pressedVolume: pressed.minVolume,
    finalVolume: body.volumeRatio(),
    inverted: body.inverted(),
    recovered: height(body) / restHeight,
    exploded: pressed.exploded || released.exploded,
  };
}

const xpbd = squash("xpbd-tetrahedra");
check(!xpbd.exploded && xpbd.pressedVolume > 0.9, `xpbd keeps volume under the plate (${xpbd.pressedVolume})`);
check(xpbd.inverted === 0, `xpbd: ${xpbd.inverted} inverted tetrahedra`);

const matching = squash("shape-matching");
// It may land on another side, so compare volume, not height; a tetrahedron
// or two pressed against the floor may stay inverted.
check(!matching.exploded && matching.finalVolume > 0.95, `shape matching springs back (volume ${matching.finalVolume})`);
check(matching.inverted < 750 * 0.01, `shape matching: ${matching.inverted} of 750 inverted`);

const springs = squash("mass-spring");
check(!springs.exploded, "mass-spring survives the plate");
check(springs.pressedVolume < xpbd.pressedVolume, `mass-spring loses more volume (${springs.pressedVolume}) than xpbd (${xpbd.pressedVolume})`);

if (process.argv.includes("--report")) console.log({ xpbd, matching, springs });
console.log(`soft bodies: ${failures} failures`);
if (failures > 0) process.exit(1);
