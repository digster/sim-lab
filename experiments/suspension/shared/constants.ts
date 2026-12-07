// Shared numbers for the Suspension experiment.

/** Gravity (m/s²). */
export const G = 9.81;

/** The physics step (s): the wheel hops at about 12 Hz, so 0.5 ms gives RK4 plenty of room. */
export const STEP = 0.0005;

export type Params = Record<string, number | boolean | string>;
