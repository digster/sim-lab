// Property tests of the maze generators (run by scripts/experiment-tests.sh):
// every maze is perfect (a spanning tree of the grid: all cells connected,
// exactly cells − 1 passages, so no loops), and Wilson's mazes are uniform
// over all 192 spanning trees of a 3×3 grid (a χ² test), where depth-first
// search's are not. `--report` prints each generator's texture (dead
// ends, straight corridors, solution length), averaged over 20 mazes of
// 40×25, as the READMEs quote.
const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const { build, distances, texture } = await import(`${root}/shared/maze.ts`);
const names = ["depth-first", "prim", "kruskal", "wilson", "eller", "recursive-division"];
const generators = {};
for (const name of names) generators[name] = (await import(`${root}/${name}/main.ts`)).generate;

let failures = 0;
function check(ok, what) {
  if (!ok) {
    failures++;
    console.error("FAIL", what);
  }
}
const report = process.argv.includes("--report");

// Perfect mazes, of several shapes, including one row and one column (where
// the cell below is also the next index: a first version stored those
// passages as east ones). Passages are also checked to lie in the right
// array: no east passage from the last column, no south one from the last
// row.
for (const name of names) {
  for (const [cols, rows] of [[1, 7], [7, 1], [2, 2], [5, 9], [17, 11], [40, 25]]) {
    for (const seed of [1, 2, 3]) {
      const maze = build(generators[name], cols, rows, seed);
      const reached = distances(maze, 0).filter((d) => d >= 0).length;
      check(maze.passages() === maze.cells - 1, `${name} ${cols}×${rows} seed ${seed}: ${maze.passages()} passages for ${maze.cells} cells`);
      check(reached === maze.cells, `${name} ${cols}×${rows} seed ${seed}: reaches ${reached} of ${maze.cells}`);
      let misplaced = 0;
      for (let c = 0; c < maze.cells; c++) {
        if (maze.x(c) === cols - 1 && maze.east[c]) misplaced++;
        if (maze.y(c) === rows - 1 && maze.south[c]) misplaced++;
      }
      check(misplaced === 0, `${name} ${cols}×${rows} seed ${seed}: ${misplaced} passages off the grid`);
    }
  }
}

// Uniformity on a 3×3 grid: 192 spanning trees, each as likely as any
// other for Wilson's algorithm. With 200 samples a tree expected, χ² over
// 191 degrees of freedom has mean 191 and standard deviation 19.5.
{
  const count = (generate, samples) => {
    const seen = new Map();
    for (let s = 0; s < samples; s++) {
      const maze = build(generate, 3, 3, 1000 + s);
      const key = Array.from(maze.east).join("") + Array.from(maze.south).join("");
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
    return seen;
  };
  const chi2 = (seen, samples) => {
    const expected = samples / 192;
    let sum = 0;
    for (const n of seen.values()) sum += (n - expected) ** 2 / expected;
    // Trees never produced count too.
    sum += (192 - seen.size) * expected;
    return sum;
  };
  const samples = 192 * 200;
  const wilson = count(generators.wilson, samples);
  const dfs = count(generators["depth-first"], samples);
  const w = chi2(wilson, samples);
  const d = chi2(dfs, samples);
  if (report) {
    console.log(`3×3, ${samples} mazes: Wilson produced ${wilson.size} of 192 trees, χ² = ${w.toFixed(0)}; depth-first ${dfs.size}, χ² = ${d.toFixed(0)}`);
  }
  check(wilson.size === 192, `Wilson produced ${wilson.size} distinct trees`);
  check(w < 191 + 5 * 19.5, `Wilson χ² ${w} is too large for uniform`);
  check(d > 191 + 10 * 19.5, `depth-first χ² ${d} looks uniform; it should not`);
}

// Texture, for the READMEs.
if (report) {
  for (const name of names) {
    let dead = 0, straight = 0, solution = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const t = texture(build(generators[name], 40, 25, seed));
      dead += t.deadEnds / 20;
      straight += t.straight / 20;
      solution += t.solution / 20;
    }
    console.log(`${name}: dead ends ${(dead * 100).toFixed(1)}%, straight ${(straight * 100).toFixed(0)}%, solution ${(solution * 100).toFixed(1)}% of cells`);
  }
}

console.log(`maze generation: ${failures} failures`);
if (failures > 0) process.exit(1);
