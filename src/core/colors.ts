export const colors: Record<string, string> = {
  mechanics: 'hsl(60, 100%, 15%)',
  walking: 'hsl(224, 4%, 5%)',
  dying1: '#e6e6e6',
  dying2: '#cccccc',
  dying3: '#8a8a8a',
  dying4: '#ffffff',
  /** Platforms (recoloured per room by scene/palette.ts). */
  black: '#141212',
  /** Spikes and saws: always the darkest shapes. */
  hazard: '#141212',
  /** Faint light along the tops of platforms. */
  edge: 'transparent',
  /** The wall-climb stamina bar: a soft silver, close to the wraith's own white. */
  stamina: 'rgba(226, 229, 238, 0.8)',
  /** Sparks: the same gold as the flecks they leave in the tapestry. */
  power: '#ecc35a',
  white: '#b4b5b8',
};
