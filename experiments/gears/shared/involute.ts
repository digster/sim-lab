// Involute gear geometry, shared by the Gears algorithms: tooth outlines
// (external gears, and internal ones for a planetary set's ring), the
// meshing condition that lines two gears' teeth up, and the drawing.
//
// An involute is the curve the end of a taut string traces as it unwinds
// from a circle (the base circle). Two gears whose tooth flanks are
// involutes of their base circles touch along one straight line, the line
// of action, tangent to both base circles; their contact force always lies
// along it, and their speed ratio stays exactly the ratio of their base
// circles at every angle. That is why almost every gear is involute: the
// ratio does not wobble, and it does not change if the centres are a
// little too far apart.

/** A gear: tooth count, module (m, pitch diameter per tooth) and pressure angle (rad). */
export interface GearSpec {
  teeth: number;
  module: number;
  pressure: number;
}

/** The involute function, inv φ = tan φ − φ: how far round the involute has turned by pressure angle φ. */
export function inv(phi: number): number {
  return Math.tan(phi) - phi;
}

/** Pitch, base, tip (addendum) and root (dedendum) radii (m) of an external gear. */
export function radii(g: GearSpec): { pitch: number; base: number; tip: number; root: number } {
  const pitch = (g.module * g.teeth) / 2;
  return { pitch, base: pitch * Math.cos(g.pressure), tip: pitch + g.module, root: pitch - 1.25 * g.module };
}

export type Point = [number, number];

/**
 * A gear's outline in its own frame, tooth 0 centred on the +x axis: each
 * tooth's flanks are involutes from the base circle to the tip, joined by
 * radial lines down to the root where the root is inside the base circle
 * (a real cutter would undercut there instead). `tip` and `root` override
 * the radii, which is how an internal gear's outline is made.
 */
export function outline(g: GearSpec, steps = 10, tip?: number, root?: number): Point[] {
  const r = radii(g);
  const ra = tip ?? r.tip;
  const rf = root ?? r.root;
  const z = g.teeth;
  /** Half the tooth's angular width at radius R (from the tooth's centre line). */
  const half = (R: number): number => Math.PI / (2 * z) + inv(g.pressure) - inv(Math.acos(Math.min(1, r.base / Math.max(R, r.base))));
  const pts: Point[] = [];
  const at = (angle: number, R: number): void => {
    pts.push([R * Math.cos(angle), R * Math.sin(angle)]);
  };
  const low = Math.max(rf, r.base);
  for (let k = 0; k < z; k++) {
    const c = (2 * Math.PI * k) / z;
    // The root between this tooth and the previous one, then up one flank.
    at(c - Math.PI / z, rf);
    at(c - half(low), rf);
    for (let i = 0; i <= steps; i++) {
      const R = low + ((ra - low) * i) / steps;
      at(c - half(R), R);
    }
    for (let i = 0; i <= steps; i++) {
      const R = ra - ((ra - low) * i) / steps;
      at(c + half(R), R);
    }
    at(c + half(low), rf);
  }
  return pts;
}

/**
 * An internal gear's tooth spaces have the shape of an external gear's
 * teeth: this is the hole in a ring gear, an external outline reaching out
 * 1.25 m (the ring's root) and in to 1 m (its teeth's tips), its bumps
 * the ring's spaces. The ring's own teeth sit half a pitch round.
 */
export function internalOutline(g: GearSpec, steps = 10): Point[] {
  const r = radii(g);
  return outline(g, steps, r.pitch + 1.25 * g.module, r.pitch - g.module);
}

/**
 * The rotation a gear of z2 teeth needs, at angle `beta` from a gear of z1
 * teeth turned by `alpha1`, for their teeth to mesh (teeth centred at
 * alpha + 2πk/z). External pairs satisfy
 *     z1 (β − α1) + z2 (β + π − α2) ≡ π   (mod 2π),
 * which rolling (α2 changing by −(z1/z2) times α1's change) keeps true.
 */
export function meshExternal(z1: number, alpha1: number, z2: number, beta: number): number {
  return beta + Math.PI + (z1 * (beta - alpha1) - Math.PI) / z2;
}

/**
 * The rotation of a pinion of zp teeth (its tooth centres at α + 2πk/zp),
 * at angle `beta` from the centre of a ring of zr internal teeth whose
 * tooth spaces are centred at αring + 2πk/zr (the bumps of
 * `internalOutline` turned by αring), for them to mesh: a pinion tooth
 * pointing into a ring space along β,
 *     zr (β − αring) − zp (β − αp) ≡ 0   (mod 2π),
 * kept by rolling (the pinion turning zr/zp times as far as the ring, the
 * same way round).
 */
export function meshInternal(zr: number, alphaRing: number, zp: number, beta: number): number {
  return beta - (zr * (beta - alphaRing)) / zp;
}

/** Draws an outline turned by `angle` at (cx, cy), `scale` pixels per metre (y up). */
export function trace(ctx: OffscreenCanvasRenderingContext2D, pts: Point[], cx: number, cy: number, angle: number, scale: number): void {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  pts.forEach(([x, y], i) => {
    const px = cx + (c * x - s * y) * scale;
    const py = cy - (s * x + c * y) * scale;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
}
