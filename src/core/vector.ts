/** Mutable 2D vector. Most operations change `this` and return it for chaining; use `get()` to copy first. */
export class V {
  constructor(
    public x = 0,
    public y = 0,
  ) {}

  add(v: V): this {
    this.x += v.x;
    this.y += v.y;
    return this;
  }

  sub(v: V): this {
    this.x -= v.x;
    this.y -= v.y;
    return this;
  }

  mult(n: number): this {
    this.x *= n;
    this.y *= n;
    return this;
  }

  div(n: number): this {
    this.x /= n;
    this.y /= n;
    return this;
  }

  /** Copy another vector's components into this one. */
  apply(v: V): this {
    this.x = v.x;
    this.y = v.y;
    return this;
  }

  /** A new copy of this vector. */
  get(): V {
    return new V(this.x, this.y);
  }

  mag(): number {
    return Math.hypot(this.x, this.y);
  }

  normalize(): this {
    const m = this.mag();
    if (m > 0) this.div(m);
    return this;
  }

  distance(v: V): number {
    return Math.hypot(this.x - v.x, this.y - v.y);
  }
}
