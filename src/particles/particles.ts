import { colors } from '../core/colors';
import { rFloat, rInt } from '../core/random';
import { V } from '../core/vector';
import { Particle } from './particle';

let list: Particle[] = [];
let runningLast = Date.now();
let wallLast = Date.now();

/** Spawn `amount` particles from a factory. */
function burst(amount: number, make: () => Particle): void {
  for (let i = 0; i < amount; i++) list.push(make());
}

/** Random direction scaled into an ellipse; used by explosions. */
const scatter = () =>
  new V(rFloat(0.5, 2) * Math.sin(rFloat(0, Math.PI * 2)), rFloat(3, 4) * Math.cos(rFloat(0, Math.PI * 2)));

export const particles = {
  reset(): void {
    list = [];
  },

  addRunning(position: V, velocity: V): void {
    if (Date.now() - runningLast < 200) return;
    burst(5, () => new Particle(rFloat(0.1, 0.15), 1, position, new V(rFloat(-1, 1), rFloat(0.5, 0.5 + velocity.x / 5)), 500, colors.walking));
    runningLast = Date.now();
  },

  addWall(position: V, sideDirection: number): void {
    if (Date.now() - wallLast < 200) return;
    const from = position.get().add(new V(sideDirection * 20, 0));
    burst(5, () => new Particle(rFloat(0.1, 0.15), 1, from, new V(rFloat(-0.5, 0.5), rFloat(0.1, 0.5)), 500, colors.walking));
    wallLast = Date.now();
  },

  addJump(position: V, velocityX: number): void {
    burst(50, () => new Particle(rFloat(0.1, 0.15), 1, position, new V(rFloat(velocityX - 2, velocityX + 2), rFloat(0.5, 1)), 500, colors.walking));
  },

  addFan(position: V): void {
    burst(1, () => new Particle(rFloat(0.0001, 0.00015), 2, position.get().add(new V(rInt(0, 100), rInt(0, 20))), new V(0, rFloat(1, 3)), 2000, colors.walking));
  },

  dying(position: V, palette: string[]): void {
    burst(30, () => new Particle(rFloat(0.1, 0.3), rInt(3, 10), position, scatter(), 500, palette[rInt(0, palette.length)]));
  },

  /** A gem taken: a bright burst if you took it, a faint one if a past self did. */
  takeGem(position: V, bright: boolean): void {
    burst(bright ? 24 : 10, () => new Particle(rFloat(0.1, 0.25), rInt(1, 3), position, scatter(), bright ? 700 : 400, bright ? '#dceeff' : '#8fa3b5'));
  },

  takePower(position: V): void {
    burst(30, () => new Particle(rFloat(0.1, 0.3), rInt(1, 4), position, scatter(), 500, colors.power));
  },

  update(): void {
    list = list.filter((particle) => {
      particle.update();
      return particle.isActive;
    });
  },

  render(): void {
    for (const particle of list) particle.render();
  },
};
