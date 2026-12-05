// Property test of the frost model (frost-dla/dla.ts): on random seeds and
// settings, frost only ever grows attached to older frost. Every frozen
// cell above the cold edge touches (8-neighbourhood) a cell that froze at an
// earlier step, so the frost is one connected piece grown from the edge;
// and `top` is the highest frozen row. Run by scripts/experiment-tests.sh.
const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const { Frost, random } = await import(`${root}/frost-dla/dla.ts`);

let failures = 0;
let checked = 0;
const rand = random(42);
for (let trial = 0; trial < 40; trial++) {
  const w = 30 + Math.floor(rand() * 40);
  const h = 30 + Math.floor(rand() * 40);
  const frost = new Frost(w, h, 50 + Math.floor(rand() * 200), 1 + trial);
  const params = { stickiness: 0.05 + rand() * 0.95, drift: rand() };
  for (let s = 0; s < 60; s++) {
    frost.step(params, 20);
    if (trial % 5 === 0 && s === 30) frost.melt(w / 2, h - 10, 4);
  }
  let top = h - 1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = frost.frozen[y * w + x];
      if (!t) continue;
      top = Math.min(top, y);
      if (y === h - 1) continue;
      checked++;
      let older = false;
      for (let dy = -1; dy <= 1 && !older; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = (x + dx + w) % w, ny = y + dy;
          if ((dx || dy) && ny >= 0 && ny < h && frost.frozen[ny * w + nx] && frost.frozen[ny * w + nx] < t) older = true;
        }
      }
      // Melting can orphan frost; only trials without melting must hold.
      if (!older && trial % 5 !== 0) {
        failures++;
        if (failures < 5) console.error(`trial ${trial}: cell ${x},${y} (step ${t}) touches no older frost`);
      }
    }
  }
  if (top !== frost.top) {
    failures++;
    console.error(`trial ${trial}: top is ${frost.top}, highest frost at ${top}`);
  }
}
// Drift moves walkers towards the cold edge (rows grow downwards): with
// stickiness 0 nothing freezes, so the walkers' mean row only rises.
{
  const frost = new Frost(64, 400, 2000, 9);
  const meanY = () => {
    let s = 0;
    for (let i = 1; i < frost.walkers.length; i += 2) s += frost.walkers[i];
    return s / (frost.walkers.length / 2);
  };
  const before = meanY();
  frost.step({ stickiness: 0, drift: 1 }, 20);
  const after = meanY();
  if (!(after > before + 5)) {
    failures++;
    console.error(`drift moved walkers from mean row ${before.toFixed(1)} to ${after.toFixed(1)}, not down`);
  }
}
console.log(`${checked} frozen cells checked in 40 trials, drift direction checked: ${failures} failures`);
if (failures > 0) process.exit(1);
