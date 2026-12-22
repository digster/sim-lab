// What drives over: axles, each with a weight, at distances behind the front
// one. The convoy sends them one after another, each heavier than the last.

export interface Vehicle {
  name: string;
  /** Distance behind the front axle (m), and load (tonnes) of each axle. */
  axles: [number, number][];
  /** How far the body reaches ahead of the front axle and behind the last, and how tall it is. */
  nose: number;
  tail: number;
  tall: number;
  colour: string;
}
export const VEHICLES: Vehicle[] = [
  { name: "Car", axles: [[0, 0.8], [2.7, 0.7]], nose: 0.9, tail: 0.9, tall: 1.4, colour: "#5b9dff" },
  { name: "Van", axles: [[0, 1.6], [3.4, 1.9]], nose: 0.9, tail: 1, tall: 2.4, colour: "#d9dde6" },
  { name: "Lorry", axles: [[0, 6], [4.5, 10]], nose: 1.3, tail: 1.8, tall: 3.3, colour: "#d28e05" },
  { name: "Tipper", axles: [[0, 7], [1.9, 7], [5.2, 9], [6.5, 9]], nose: 1.4, tail: 1.2, tall: 3.2, colour: "#e76624" },
  { name: "Articulated lorry", axles: [[0, 7], [3.6, 11.5], [10, 8.5], [11.3, 8.5], [12.6, 8.5]], nose: 1.4, tail: 1, tall: 3.8, colour: "#9887ef" },
  { name: "Crane", axles: [[0, 12], [1.7, 12], [3.4, 12], [5.1, 12], [6.8, 12], [8.5, 12]], nose: 2, tail: 1.8, tall: 3.4, colour: "#fbb315" },
  { name: "Tank on a transporter", axles: [[0, 9], [3.5, 14], [5, 14], [9.5, 17], [11, 17], [12.5, 17], [14, 17]], nose: 1.4, tail: 1.3, tall: 3.6, colour: "#6d8f5a" },
];
export const tonnes = (v: Vehicle): number => v.axles.reduce((a, [, t]) => a + t, 0);
export const reach = (v: Vehicle): number => v.axles[v.axles.length - 1]![0];
export const GRAVITY = 9.81;
