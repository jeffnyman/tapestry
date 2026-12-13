/**
 * Vector graphics are lists of polygons. A shape is
 * [points (x0, y0, x1, y1, …), stroke color, fill color, closed (1) / open (0)].
 * Color names are looked up in `colors`, otherwise used as CSS colors.
 */
export type Points = number[];
export type Shape = [points: Points, stroke: string, fill: string, closed: number];
export type Graphic = Shape[];
/** A keyframe: new points per shape, or 0 to keep the base graphic's points. */
export type Frame = (Points | 0)[];

/**
 * Keyframe animation that interpolates polygon points between frames.
 * Slide 0 is the base graphic; each frame in `frames` becomes the next slide.
 */
export class Anim {
  private readonly slides: Graphic[];
  private readonly total: number;
  private readonly speed: number;
  private t = 0;
  private last = Date.now();
  private finished = false;

  /**
   * @param speed ms per slide
   * @param holdLast play once and hold the final slide instead of looping
   */
  constructor(
    graphic: Graphic,
    frames: Frame[],
    speed = 200,
    private readonly holdLast = false,
  ) {
    this.speed = speed || 200;
    this.total = frames.length + 1;
    this.slides = [
      graphic,
      ...frames.map((frame) =>
        graphic.map((shape, i): Shape => {
          const points = frame[i];
          return points ? [points, shape[1], shape[2], shape[3]] : shape;
        }),
      ),
    ];
  }

  /** Advance by elapsed wall-clock time and return the interpolated graphic. */
  frame(): Graphic {
    const now = Date.now();
    this.t += now - this.last;
    this.last = now;

    const cycle = this.total * this.speed;
    const index = Math.floor((this.t % cycle) / this.speed);
    if (index + 1 === this.total) this.finished = true;

    if (this.holdLast && this.finished) return this.slides[this.total - 1];

    const nextIndex = index + 1 === this.total ? (this.holdLast ? index : 0) : index + 1;
    const progress = ((this.t % cycle) % this.speed) / this.speed;
    const next = this.slides[nextIndex];

    return this.slides[index].map(
      (shape, i): Shape => [
        shape[0].map((value, k) => value + (next[i][0][k] - value) * progress),
        shape[1],
        shape[2],
        shape[3],
      ],
    );
  }

  isFinished(): boolean {
    return this.finished;
  }
}
