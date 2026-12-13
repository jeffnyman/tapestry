/** Random integer in [from, to). */
export const rInt = (from: number, to: number): number => Math.floor(from + Math.random() * (to - from));

/** Random float in [from, to). */
export const rFloat = (from: number, to: number): number => from + Math.random() * (to - from);
