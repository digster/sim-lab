// Property test of the four searches: on random grids, with and without
// diagonal moves, Dijkstra, A* and Jump Point Search find paths of the same
// (optimal) cost, greedy best-first finds a path exactly when one exists,
// and every path is made of legal moves. Run by scripts/check.sh:
//   node --experimental-strip-types experiments/grid-pathfinding/tests/paths.test.mjs
const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const { Grid, pathCost, random } = await import(`${root}/shared/grid.ts`);
const algorithms = {};
for (const name of ["dijkstra", "a-star", "greedy-best-first", "jump-point-search"]) algorithms[name] = (await import(`${root}/${name}/main.ts`)).search;

const run = (search, grid, options) => {
  const it = search(grid, options);
  for (;;) {
    const n = it.next();
    if (n.done) return n.value;
  }
};
// Every step between consecutive points is a legal move: straight, or a
// diagonal with both side cells open; JPS segments are runs of such steps.
const legal = (grid, path) => {
  for (let i = 1; i < path.length; i++) {
    let x = grid.x(path[i - 1]), y = grid.y(path[i - 1]);
    const tx = grid.x(path[i]), ty = grid.y(path[i]);
    const dx = Math.sign(tx - x), dy = Math.sign(ty - y);
    if (dx !== 0 && dy !== 0 && Math.abs(tx - x) !== Math.abs(ty - y)) return `segment not straight or diagonal at ${i}`;
    while (x !== tx || y !== ty) {
      if (dx !== 0 && dy !== 0 && !(grid.open(x + dx, y) && grid.open(x, y + dy))) return `corner cut at ${x},${y}`;
      x += dx; y += dy;
      if (!grid.open(x, y)) return `through a wall at ${x},${y}`;
    }
  }
  return null;
};

const rand = random(12345);
let checked = 0, failures = 0, noPath = 0;
let expanded = { "a-star": 0, dijkstra: 0, jps: 0 };
for (let trial = 0; trial < 600; trial++) {
  const cols = 8 + Math.floor(rand() * 40), rows = 6 + Math.floor(rand() * 30);
  const grid = new Grid(cols, rows);
  const density = rand() * 0.45;
  for (let i = 0; i < grid.walls.length; i++) grid.walls[i] = rand() < density ? 1 : 0;
  const openCells = [...grid.walls.keys()].filter((i) => !grid.walls[i]);
  if (openCells.length < 2) continue;
  grid.start = openCells[Math.floor(rand() * openCells.length)];
  do grid.goal = openCells[Math.floor(rand() * openCells.length)]; while (grid.goal === grid.start);
  const diagonal = rand() < 0.5;
  const options = { diagonal, heuristic: diagonal ? "Octile" : "Manhattan" };
  const results = Object.fromEntries(Object.entries(algorithms).map(([n, s]) => [n, run(s, grid, options)]));
  const best = results.dijkstra;
  const problems = [];
  for (const [name, path] of Object.entries(results)) {
    if ((path === null) !== (best === null)) problems.push(`${name}: found=${path !== null} but dijkstra found=${best !== null}`);
    if (!path) continue;
    if (path[0] !== grid.start || path[path.length - 1] !== grid.goal) problems.push(`${name}: wrong endpoints`);
    const bad = legal(grid, path);
    if (bad) problems.push(`${name}: ${bad}`);
    const cost = pathCost(grid, path), optimal = pathCost(grid, best);
    if (name === "greedy-best-first" ? cost < optimal - 1e-6 : Math.abs(cost - optimal) > 1e-6) problems.push(`${name}: cost ${cost.toFixed(3)} vs optimal ${optimal.toFixed(3)}`);
  }
  if (best === null) noPath++;
  checked++;
  if (problems.length) {
    failures++;
    if (failures <= 5) console.log(`trial ${trial} (${cols}x${rows}, diagonal ${diagonal}, density ${density.toFixed(2)}):`, problems.join("; "));
  }
}
console.log(`${checked} grids checked (${noPath} without a path): ${failures} failures`);
process.exit(failures ? 1 : 0);
