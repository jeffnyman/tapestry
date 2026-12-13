import { c } from '../core/canvas';
import { gc } from '../core/config';
import { V } from '../core/vector';

export class Particle {
  isActive = true;
  private readonly position: V;
  private readonly velocity: V;
  private readonly acceleration = new V();
  private readonly startTime = Date.now();

  constructor(
    private readonly mass: number,
    private readonly radius: number,
    position: V,
    velocity: V,
    private readonly lifeTime: number,
    private readonly color: string,
  ) {
    this.position = position.get();
    this.velocity = velocity.get();
  }

  update(): void {
    this.acceleration.add(this.velocity.get().normalize().mult(0.001));
    this.acceleration.add(gc.gravity.get().mult(this.mass));
    this.velocity.add(this.acceleration);
    this.position.add(this.velocity);
    this.acceleration.mult(0);

    if (Date.now() - this.startTime >= this.lifeTime) this.isActive = false;
  }

  render(): void {
    const opacity = 1 - (Date.now() - this.startTime) / this.lifeTime;
    const r = this.radius;
    c.save();
    c.translate(this.position.x + 20, this.position.y);
    c.globalAlpha = Math.max(opacity, 0);
    c.fillStyle = this.color;
    c.fillRect(-r / 2, -r / 2, r * 2, r * 2);
    c.restore();
  }
}
