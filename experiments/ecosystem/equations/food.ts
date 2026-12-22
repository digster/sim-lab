// Eaters and eaten as numbers only: so many prey, so many predators, and how
// fast each changes. Three models, each the last with something added.
//
// Lotka and Volterra (1925, 1926): prey breed without limit, predators eat in
// proportion to what there is, and everything goes round for ever.
// Rosenzweig and MacArthur (1963): prey run out of room, and a predator can
// only eat so fast. Hastings and Powell (1991): a third kind eats the second.
//
// A pasture of richness 1 holds one unit of prey, and time is counted in the
// time prey take to grow by a factor e with room to spare.

export interface Food {
  model: "Lotka-Volterra" | "Rosenzweig-MacArthur" | "Three levels";
  /** How rich the pasture is; how greedy the eaters, how soon they are full, how fast they die. */
  rich: number;
  greed: number;
  full: number;
  death: number;
}
export type State = [number, number, number];
/** The top level's numbers: slow and patient (Hastings and Powell's own values). */
const TOP = { greed: 0.1, full: 2, death: 0.01 };

export function change(f: Food, [x, y, z]: State): State {
  if (f.model === "Lotka-Volterra") return [x - f.greed * x * y, f.greed * x * y - f.death * y, 0];
  const eaten = (f.greed * x) / (1 + f.full * x);
  const three = f.model === "Three levels";
  const lost = three ? (TOP.greed * y) / (1 + TOP.full * y) : 0;
  return [x * (1 - x / f.rich) - eaten * y, eaten * y - f.death * y - lost * z, three ? lost * z - TOP.death * z : 0];
}
/** One step of the classical Runge-Kutta method. */
export function step(f: Food, s: State, dt: number): State {
  const go = (k: State, h: number): State => [s[0] + h * k[0], s[1] + h * k[1], s[2] + h * k[2]];
  const a = change(f, s);
  const b = change(f, go(a, dt / 2));
  const c = change(f, go(b, dt / 2));
  const d = change(f, go(c, dt));
  return [0, 1, 2].map((i) => Math.max(0, s[i]! + (dt / 6) * (a[i]! + 2 * b[i]! + 2 * c[i]! + d[i]!))) as State;
}
/** Where prey and predators could stay as they are, if anywhere. */
export function balance(f: Food): { x: number; y: number } | null {
  if (f.model === "Lotka-Volterra") return { x: f.death / f.greed, y: 1 / f.greed };
  const x = f.death / (f.greed - f.death * f.full);
  if (!(x > 0) || x >= f.rich) return null;
  return { x, y: ((1 - x / f.rich) * (1 + f.full * x)) / f.greed };
}
/**
 * Whether that balance holds. The line on which prey stay as they are is a
 * hump; to the right of its top the balance is steady, to the left it is not,
 * and the two go round it (Rosenzweig, 1971). A richer pasture moves the top
 * to the right.
 */
export function hump(f: Food): number {
  return (f.rich - 1 / f.full) / 2;
}
export function steady(f: Food): boolean {
  const b = balance(f);
  return b !== null && f.model !== "Lotka-Volterra" && b.x > hump(f);
}
/** What Lotka and Volterra's circles keep: the same number all the way round. */
export function kept(f: Food, [x, y]: State): number {
  return f.greed * x - f.death * Math.log(x) + f.greed * y - Math.log(y);
}
