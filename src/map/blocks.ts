import { Anim, type Graphic } from '../core/anim';
import { c } from '../core/canvas';
import { colors } from '../core/colors';
import { gc } from '../core/config';
import { drawGraphic } from '../core/draw';
import { rInt } from '../core/random';
import { V } from '../core/vector';
import { particles } from '../particles/particles';
import { sfx } from '../sfx';

/** Grid item types used in room data (see echo/rooms.ts). Numbers 2 and 8–10 were the old levels' ice, fans, gems and resting pegs. */
export const BlockType = {
  solid: 0,
  spikes: 1,
  /** A spark; rooms list these under `sparks`. */
  power: 3,
  /** A crumbling bridge tile; rooms list these under `bridges`. */
  crumbling: 4,
  saw: 5,
  start: 6,
  exit: 7,
  gem: 8,
} as const;

/** The mount drawn at each end of a moving platform's track. */
const gHolder: Graphic = [
  [[12, 0, 0, 22, 11, 40, 40, 36, 40, 4], '', 'black', 1],
  [[19, 16, 16, 20, 19, 24, 24, 23, 26, 17], '', 'mechanics', 1],
];

/** Draw the two track mounts and the line between them for a moving block. */
function renderTrack(origin: V, d: V, w: number, h: number): void {
  const from = new V(origin.x + w / 2, origin.y + h / 2);
  const to = from.get().add(d);

  for (const p of [from, to]) {
    c.save();
    c.translate(p.x, p.y);
    drawGraphic(gHolder, [40, 40]);
    c.restore();
  }

  c.save();
  c.strokeStyle = colors.mechanics;
  c.beginPath();
  c.moveTo(from.x, from.y);
  c.lineTo(to.x, to.y);
  c.stroke();
  c.restore();
}

/** Ping-pongs a position along `d` from `origin`; `shift` goes 0 → 1 → 0. */
class Track {
  private shift = 0;
  private readonly step: number;
  direction = 1;

  constructor(
    private readonly origin: V,
    private readonly d: V,
    speed: number,
  ) {
    this.step = d.mag() > 0 ? 1 / Math.floor(d.mag() / speed) : 0;
  }

  /** Advance one tick; returns the new position and whether the track turned around. */
  advance(): { position: V; turned: boolean } {
    const position = this.origin.get().add(this.d.get().mult(this.shift));
    let turned = false;
    if (this.shift > 1 || this.shift < 0) {
      this.direction *= -1;
      turned = true;
    }
    this.shift += this.step * this.direction * gc.worldSpeed;
    return { position, turned };
  }
}

// ── Solid terrain ──────────────────────────────────────────────────────────

/** Anything the character can stand on or bump into. */
export interface Solid {
  readonly type: number;
  x: number;
  y: number;
  readonly w: number;
  readonly h: number;
  active: boolean;
  getVelocity(): V;
  update(): void;
  render(): void;
}

const spikesGraphic: Graphic = [[[0, 8, 40, 8, 35, 0, 34, 6, 23, 1, 21, 5, 15, 7, 11, 1, 8, 6, 3, 1], 'hazard', 'hazard', 1]];

/** Solid ground or spikes; optionally moves back and forth. */
export class Block implements Solid {
  active = true;
  /**
   * Stretches of the top edge (x from, x to, relative to the block) that aren't
   * covered by another block, where a faint light catches the surface. Set by the
   * map for still blocks; a moving block lights its whole top.
   */
  litEdges: [number, number][] = [];
  private readonly origin: V;
  private readonly track: Track;
  private readonly isMovable: boolean;
  private static readonly SPEED = 2;

  constructor(
    readonly type: number,
    public x: number,
    public y: number,
    readonly w: number,
    readonly h: number,
    private readonly d: V,
  ) {
    this.origin = new V(x, y);
    this.isMovable = d.mag() > 0;
    this.track = new Track(this.origin, d, Block.SPEED);
  }

  update(): void {
    if (!this.isMovable) return;
    const { position } = this.track.advance();
    this.x = position.x;
    this.y = position.y;
  }

  getVelocity(): V {
    return this.d.get().normalize().mult(Block.SPEED * this.track.direction * gc.worldSpeed);
  }

  render(): void {
    if (this.isMovable) renderTrack(this.origin, this.d, this.w, this.h);

    c.save();
    c.translate(this.x, this.y);
    if (this.type === BlockType.spikes) this.renderSpikes();
    if (this.type === BlockType.spikes) {
      c.fillStyle = colors.hazard;
      c.fillRect(0, 0, this.w, this.h);
    } else {
      c.fillStyle = colors.black;
      c.fillRect(0, 0, this.w, this.h);
      c.fillStyle = colors.edge;
      const lit: [number, number][] = this.isMovable ? [[0, this.w]] : this.litEdges;
      for (const [from, to] of lit) c.fillRect(from, this.h - 2, to - from, 2);
    }
    c.restore();
  }

  get isStill(): boolean {
    return !this.isMovable;
  }

  /** A row of spikes along each of the four edges. */
  private renderSpikes(): void {
    const across = Math.floor(this.w / 40);
    const down = Math.floor(this.h / 40);
    const row = (count: number) => {
      for (let i = 0; i < count; i++) {
        c.translate(40, 0);
        drawGraphic(spikesGraphic, [40, 8]);
      }
    };

    // Top
    c.save();
    c.scale(1, -1);
    c.translate(-20, -this.h - 4);
    row(across);
    c.restore();
    // Bottom
    c.save();
    c.translate(-20, -4);
    row(across);
    c.restore();
    // Right
    c.save();
    c.rotate(Math.PI / 2);
    c.translate(-20, -this.w - 4);
    row(down);
    c.restore();
    // Left
    c.save();
    c.rotate(-Math.PI / 2);
    c.translate(-this.h - 20, -4);
    row(down);
    c.restore();
  }
}

export const crumblingGraphic: Graphic = [[[0, 0, 40, 0, 39, 33, 33, 29, 26, 37, 16, 31, 9, 29, 7, 38, 0, 34], '', 'black', 1]];

/**
 * Frames between the first step on a bridge tile and its fall. A walker's front crosses a tile in 10
 * frames, so walking never drops you; but following a past self across it only works if you're within
 * a few frames of it, so a bridge your past self crossed first is effectively gone.
 */
const CRUMBLE_DELAY = 24;

/**
 * One tile of a crumbling bridge: shakes when anyone (you or a past self) steps on it, falls, and
 * stays gone until time loops. It counts frames, so every loop plays out the same.
 */
export class BridgeTile implements Solid {
  readonly type = BlockType.crumbling;
  readonly w = 40;
  readonly h = 40;
  active = true;
  private touched = false;
  private since = 0;
  private drop = 0;
  private opacity = 1;

  constructor(
    public x: number,
    public y: number,
  ) {}

  startFalling(): void {
    if (this.touched) return;
    this.touched = true;
    sfx.fallingBlock();
  }

  getVelocity(): V {
    return new V();
  }

  update(): void {
    if (!this.touched) return;
    this.since++;
    if (this.since < CRUMBLE_DELAY) return;
    this.active = false;
    this.drop += 0.35;
    this.y -= this.drop;
    this.opacity = Math.max(0, this.opacity - 0.04);
  }

  render(): void {
    if (this.opacity <= 0) return;
    c.save();
    c.translate(this.x + 20, this.y + 20);
    c.globalAlpha = this.opacity;
    c.scale(1, -1);
    if (this.touched && this.active) c.translate(rInt(-1, 1), rInt(-1, 1)); // shaking
    drawGraphic(crumblingGraphic, [40, 38]);
    c.restore();
  }
}

// ── Hazards and pickups ────────────────────────────────────────────────────

/** A spark: one more jump in the air (and fresh stamina). Whoever touches it first takes it, and it stays gone until time loops. */
export class Spark {
  active = true;
  /** Generous on purpose: power-ups reach out to the wraith (pickup at 70 px between centers). */
  readonly collisionRadius = 50;
  private opacity = 1;
  private readonly anim = new Anim([[[18, 0, 18, 37, 0, 17], '', 'power', 1]], [[[18, 4, 18, 42, 36, 21]]], 500);

  constructor(
    readonly x: number,
    readonly y: number,
  ) {}

  center(): V {
    return new V(this.x + 15, this.y + 15);
  }

  destroy(): void {
    this.active = false;
    this.opacity = 0;
    particles.takePower(new V(this.x, this.y));
    sfx.takePower();
  }

  update(): void {
    if (this.active) this.opacity = Math.min(this.opacity + 0.03, 1);
  }

  render(): void {
    if (!this.active) return;
    c.save();
    c.globalAlpha = this.opacity;
    c.translate(this.x, this.y);
    c.scale(1, -1);
    // A faint dark halo keeps the gold readable against the pale late skies.
    c.shadowColor = 'rgba(20, 14, 10, 0.55)';
    c.shadowBlur = 8;
    drawGraphic(this.anim.frame(), [36, 37]);
    c.restore();
  }
}

const sawGraphic: Graphic = [
  [
    [19, 0, 28, 11, 27, 21, 13, 17, 0, 28, 12, 26, 20, 34, 10, 39, 7, 56, 16, 45, 24, 46, 22, 56, 36, 68, 32, 56, 39, 48, 48, 58, 65, 56, 53, 50, 49, 40, 63, 43, 76, 30, 62, 33, 52, 27, 64, 16, 54, 0, 54, 12, 41, 19, 33, 4],
    'hazard', 'hazard', 1,
  ],
];
const sawHolder: Graphic = [
  [[6, 6, 0, 22, 7, 37, 23, 41, 36, 35, 40, 22, 36, 7, 21, 0], '', 'hazard', 1],
  [[20, 17, 17, 21, 20, 24, 24, 23, 26, 18], '', 'mechanics', 1],
];

/**
 * Deadly saw. Alternates between two phases: spin up in place, then
 * travel to the other end of its track while spinning down.
 */
export class SawBlock {
  active = true;
  readonly collisionRadius = 35;
  private readonly origin: V;
  private readonly track: Track;
  private angle = 0;
  private spin = 0;
  private phase: 'spinUp' | 'travel' = 'spinUp';

  constructor(
    readonly type: number,
    public x: number,
    public y: number,
    readonly w: number,
    readonly h: number,
    private readonly d: V,
  ) {
    this.origin = new V(x, y);
    this.track = new Track(this.origin, d, 6);
  }

  center(): V {
    return new V(this.x + 15, this.y + 15);
  }

  update(): void {
    if (this.phase === 'spinUp') {
      this.spin -= 0.015 * gc.worldSpeed;
      this.angle += this.spin * gc.worldSpeed;
      if (this.spin <= -0.5) this.phase = 'travel';
    } else {
      this.spin *= 0.97 ** gc.worldSpeed;
      this.angle += this.spin * gc.worldSpeed;
      const { position, turned } = this.track.advance();
      this.x = position.x;
      this.y = position.y;
      if (turned) this.phase = 'spinUp';
    }
  }

  render(): void {
    c.save();
    c.translate(this.x + 18, this.y + 18);
    c.scale(1, -1);
    c.rotate(this.angle);
    drawGraphic(sawGraphic, [76, 68]);
    c.restore();

    for (const p of [this.origin, this.origin.get().add(this.d)]) {
      c.save();
      c.translate(p.x + 18, p.y + 18);
      drawGraphic(sawHolder, [40, 40]);
      c.restore();
    }
  }
}

// ── Gems ───────────────────────────────────────────────────────────────────

/** Shade of one shard of a gem: icy blue-white, brighter as it turns toward the light. */
function shard(sin: number, cos: number, light: number): void {
  const v = (0.35 + 0.65 * Math.abs(cos)) * light;
  c.fillStyle = `rgb(${Math.round(150 + 95 * v)}, ${Math.round(175 + 78 * v)}, ${Math.round(205 + 50 * v)})`;
  c.beginPath();
  c.moveTo(8 - sin * 16, 0);
  c.lineTo(0, 13);
  c.lineTo(cos * 16 - 8, 0);
  c.closePath();
  c.fill();
}

/**
 * A room's optional gem: four turning shards, mirrored top and bottom, bobbing in a pale glow. Like a
 * spark, it's back each loop and whoever touches it first takes it, a past self included. It counts only
 * if you're holding it when you leave the room; then it's woven into the room's row as a glass bead.
 */
export class Gem {
  readonly type = BlockType.gem;
  readonly collisionRadius = 26;
  active = true;
  /** Who took it this loop. */
  takenBy: 'you' | 'past' | null = null;
  /** For the bead: how far the room's thread had been woven when you took it. */
  takenAtPoint = 0;
  private takenAt = 0;
  private readonly phase = Math.random() * 1000;

  constructor(
    readonly x: number,
    readonly y: number,
  ) {}

  center(): V {
    return new V(this.x + 20, this.y + 20);
  }

  take(by: 'you' | 'past', atPoint = 0): void {
    if (!this.active) return;
    this.active = false;
    this.takenBy = by;
    this.takenAtPoint = atPoint;
    this.takenAt = performance.now();
    particles.takeGem(this.center(), by === 'you');
    if (by === 'you') sfx.gem();
    else sfx.gemLost();
  }

  update(): void {}

  render(): void {
    const time = performance.now() + this.phase;
    // Just taken: rise and fade.
    const since = this.takenAt ? (performance.now() - this.takenAt) / 600 : 0;
    if (!this.active && (!this.takenAt || since >= 1)) return;

    const { x, y } = this.center();
    c.save();
    c.translate(x, y + Math.sin(time / 800) * 5 + since * 30);
    c.globalAlpha = 1 - since;
    c.scale(1.35, 1.35);

    const glow = c.createRadialGradient(0, 0, 0, 0, 0, 34);
    glow.addColorStop(0, 'rgba(200, 228, 255, 0.45)');
    glow.addColorStop(1, 'rgba(200, 228, 255, 0)');
    c.fillStyle = glow;
    c.fillRect(-34, -34, 68, 68);

    for (let i = 0; i < 4; i++) {
      const turn = ((time + i * Math.PI * 125) % ((Math.PI / 2) * 1000)) / 1000;
      const cos = Math.cos(turn);
      const sin = Math.sin(turn);
      shard(sin, cos, 1);
      c.scale(1, -1);
      shard(sin, cos, 0.6);
      c.scale(1, -1);
    }
    c.restore();
  }
}

export type Hazard = Spark | SawBlock | Gem;
