// A simple planetary (epicyclic) gear set: a sun gear in the middle, three
// planet gears round it on a carrier, and a ring gear with internal teeth
// round them all. Three members can turn: sun, carrier and ring. Their
// speeds are tied by one equation (Willis, 1841):
//
//     zs ωs + zr ωr = (zs + zr) ωc
//
// so fixing one member (or driving two) sets the third. Hold the ring and
// drive the sun, and the carrier turns 1 + zr/zs times slower (first gear in
// many automatic gearboxes); hold the carrier and the ring turns backwards
// (reverse); lock any two together and everything turns as one (direct
// drive). In steady running the tooth forces fix the torques in proportion,
//
//     Ts : Tr : Tc = zs : zr : −(zs + zr)
//
// and power balances: Ts ωs + Tr ωr + Tc ωc = 0 (losses aside).
//
// The lever analogy draws this as a straight lever: sun, carrier and ring
// at distances zr and zs apart, each member's speed a sideways arrow; the
// arrow tips always lie on a straight line.

export type Member = "sun" | "carrier" | "ring";

/** The arrangements on offer: what is driven, what is held, what comes out. */
export const ARRANGEMENTS = [
  { name: "Sun in, ring held, carrier out", input: "sun", held: "ring", output: "carrier" },
  { name: "Carrier in, ring held, sun out", input: "carrier", held: "ring", output: "sun" },
  { name: "Ring in, sun held, carrier out", input: "ring", held: "sun", output: "carrier" },
  { name: "Carrier in, sun held, ring out", input: "carrier", held: "sun", output: "ring" },
  { name: "Sun in, carrier held, ring out", input: "sun", held: "carrier", output: "ring" },
  { name: "Sun and ring locked: direct drive", input: "sun", held: null, output: "carrier" },
  { name: "Power split: engine on carrier, generator on sun", input: "carrier", held: null, output: "ring" },
] as const satisfies readonly { name: string; input: Member; held: Member | null; output: Member }[];

export type Arrangement = (typeof ARRANGEMENTS)[number];

/** Teeth: the ring is fixed at 72; planets fill the gap, (zr − zs) / 2. */
export const RING_TEETH = 72;
export const PLANETS = 3;

export function planetTeeth(sun: number): number {
  return (RING_TEETH - sun) / 2;
}

export interface State {
  /** Speeds (rpm), and torques (N m) applied to each member from outside:
   * the input's positive, the output's (its load) negative, the held
   * member's the reaction that holds it. */
  speed: Record<Member, number>;
  torque: Record<Member, number>;
  /** Input speed / output speed. */
  ratio: number;
}

/**
 * Speeds and torques for an arrangement: input speed (rpm) and torque (N m),
 * sun teeth, and (for the power split) the generator's speed on the sun.
 */
export function solve(a: Arrangement, input: number, torque: number, zs: number, generator = 0): State {
  const zr = RING_TEETH;
  const speed: Record<Member, number> = { sun: 0, carrier: 0, ring: 0 };
  speed[a.input] = input;
  if (a.held) speed[a.held] = 0;
  if (a.name.startsWith("Sun and ring locked")) {
    speed.sun = speed.ring = speed.carrier = input;
  } else if (a.name.startsWith("Power split")) {
    speed.sun = generator;
    speed.ring = ((zs + zr) * speed.carrier - zs * speed.sun) / zr;
  } else {
    // Willis, solved for the output member.
    const o = a.output;
    if (o === "carrier") speed.carrier = (zs * speed.sun + zr * speed.ring) / (zs + zr);
    else if (o === "sun") speed.sun = ((zs + zr) * speed.carrier - zr * speed.ring) / zs;
    else speed.ring = ((zs + zr) * speed.carrier - zs * speed.sun) / zr;
  }
  // Torques in the fixed proportion zs : zr : −(zs + zr), scaled so the
  // input member carries the input torque.
  const share: Record<Member, number> = { sun: zs, ring: zr, carrier: -(zs + zr) };
  const k = torque / share[a.input];
  const t: Record<Member, number> = { sun: share.sun * k, ring: share.ring * k, carrier: share.carrier * k };
  if (a.name.startsWith("Sun and ring locked")) {
    // Sun and ring driven together: the input torque divides between them
    // in the same proportion, and the carrier passes all of it on.
    t.sun = (torque * zs) / (zs + RING_TEETH);
    t.ring = (torque * RING_TEETH) / (zs + RING_TEETH);
    t.carrier = -torque;
  }
  return { speed, torque: t, ratio: speed[a.output] !== 0 ? input / speed[a.output] : Number.POSITIVE_INFINITY };
}
