import { c } from '../core/canvas';
import type { V } from '../core/vector';
import { sfx } from '../sfx';
import { parts } from './wraith-parts';

/**
 * The wraith: a puppet of SVG parts (head, torso, eyes, limbs) whose pose is
 * computed every update from the current state, adapted from The Wandering Wraith.
 *
 * The drawing code works in the wraith's native units: y-down, origin at the
 * feet, about 40 units tall. It is scaled to fill the character's collision box.
 */

/** Collision box size, matching `character.ts`. */
const SIZE = { x: 36, y: 59 };
/** Wraith units → world pixels: fills most of the 59 px box without spilling far past its 36 px width. */
const WRAITH_SCALE = 1.6;

export type AnimName =
  | 'stay'
  | 'walk'
  | 'slowWalk'
  | 'jump'
  | 'drop'
  | 'sit'
  | 'wall'
  | 'fall'
  | 'die'
  | 'dancing'
  /** Released at the end: drifting upward. */
  | 'ascend';

/** How long a blocking state holds before a queued state can take over. */
const BLOCK_MS: Partial<Record<AnimName, number>> = { drop: 250 };
const DIE_FADE_MS = 900;

const pose = {
  headOffset: 0,
  lArm: -1,
  rArm: 1,
  lLeg: 0,
  rLeg: 0,
  eyesScale: 1,
  eyesOffset: -15,
  /** Vertical squash (<1) and stretch (>1), eased toward `targetScale`. */
  scaleY: 1,
  targetScale: 1,
  opacity: 1,
};

let state: AnimName = 'stay';
let stateStart = performance.now();
let mirrored = false;
let isBlocked = false;
let queued: AnimName | null = null;
let blinkTime = -Infinity;
let lastEyeLook = 0;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function enter(name: AnimName, blocked: boolean): void {
  state = name;
  stateStart = performance.now();
  isBlocked = blocked;
  pose.opacity = 1;
  if (name === 'drop') pose.targetScale = 0.75; // landing squash
  if (name === 'sit') pose.targetScale = 0.8;
}

/** Everything needed to draw the wraith as it looks right now (for replaying a past self). */
export type Look = { pose: typeof pose; mirrored: boolean };

export const animations = {
  /** The current look, to draw again later with `renderLook`. */
  look: (): Look => ({ pose: { ...pose }, mirrored }),

  /** Draw a recorded look (a past self) at `position`, without disturbing the live wraith. */
  renderLook(look: Look, position: V): void {
    const live = { ...pose };
    const liveMirrored = mirrored;
    Object.assign(pose, look.pose);
    mirrored = look.mirrored;
    animations.render(position);
    Object.assign(pose, live);
    mirrored = liveMirrored;
  },

  /** Face left (true) or right (false). */
  mirror(value: boolean): void {
    mirrored = value;
  },

  /**
   * Switch state.
   * @param blocked the new state holds for a moment before another can start (others queue)
   * @param force interrupt even a blocking state
   */
  to(name: AnimName, blocked = false, force = false): void {
    // Continuous sounds repeat (throttled) while the state holds.
    if (name === 'walk') sfx.run();
    else if (name === 'wall') sfx.wall();

    if (state === name) return;

    if (name === 'jump') sfx.jump();
    else if (name === 'drop') sfx.fall();
    else if (name === 'die') sfx.die();

    if (isBlocked && !force) queued = name;
    else enter(name, blocked);
  },

  /** Advance the pose one fixed step. `velocity` is in world units (y-up). */
  update(velocity: V): void {
    const t = performance.now();

    if (isBlocked && t - stateStart >= (BLOCK_MS[state] ?? 0)) {
      isBlocked = false;
      if (queued) enter(queued, false);
      queued = null;
    }

    pose.lLeg = 0;
    pose.rLeg = 0;
    pose.lArm = -1;
    pose.rArm = 1;
    pose.headOffset = Math.sin(t / 200) - 2;

    if (Math.abs(pose.scaleY - pose.targetScale) < 0.05 && state !== 'sit') pose.targetScale = 1;
    pose.scaleY = lerp(pose.scaleY, pose.targetScale, 0.25);

    // Glance in the direction of vertical travel.
    if (t - lastEyeLook > 100) {
      lastEyeLook = t;
      pose.eyesOffset = velocity.y < -1 ? -11 : velocity.y > 1 ? -21 : -15;
    }

    const airborne = state === 'jump' || state === 'fall' || state === 'ascend';

    switch (state) {
      case 'walk':
      case 'slowWalk': {
        const period = state === 'walk' ? 30 : 70;
        pose.lLeg = Math.sin(t / period) / 2;
        pose.rLeg = Math.cos(t / period) / 2;
        break;
      }
      case 'wall':
        pose.lLeg = -0.6;
        pose.rLeg = -0.7;
        pose.lArm = -1.3;
        pose.rArm = -0.7;
        break;
      case 'sit':
        pose.lLeg = -1.4;
        pose.rLeg = -1.2;
        pose.lArm = -0.4;
        pose.rArm = 0.4;
        break;
      case 'dancing':
        pose.lArm = -2 + Math.sin(t / 120) * 0.8;
        pose.rArm = 2 + Math.sin(t / 120 + Math.PI) * 0.8;
        pose.lLeg = Math.sin(t / 240) / 3;
        pose.rLeg = -Math.sin(t / 240) / 3;
        pose.headOffset = Math.abs(Math.sin(t / 240)) * -4 - 1;
        break;
      case 'die': {
        const progress = Math.min((t - stateStart) / DIE_FADE_MS, 1);
        pose.opacity = 1 - progress;
        pose.eyesScale = Math.max(0.1, 1 - progress * 2);
        pose.lArm = -1.5 - progress;
        pose.rArm = 1.5 + progress;
        break;
      }
    }

    if (airborne) {
      if (velocity.y < -0.3) {
        // Falling: arms flail upward.
        pose.lArm = -1.5 + Math.sin(t / 50) / 3;
        pose.rArm = 1.5 + Math.cos(t / 50) / 3;
        pose.lLeg = 0.3;
        pose.rLeg = -0.3;
      } else {
        pose.lArm = -0.7 + Math.sin(t / 200) / 10;
        pose.rArm = 0.7 - Math.sin(t / 200) / 10;
      }
      // Stretch with vertical speed.
      pose.targetScale = Math.min(1 + Math.abs(velocity.y) / 17, 1.4);
    }

    if (state !== 'die') {
      if (Math.random() > 0.99) blinkTime = t;
      const blink = t - blinkTime;
      pose.eyesScale = blink < 200 ? (Math.cos(blink * (Math.PI / 100)) + 1) / 2 : 1;
    }
  },

  /** Draw with the bottom-left of the collision box at `position` (world, y-up). */
  render(position: V, scale = 1): void {
    if (!parts) return;
    const k = WRAITH_SCALE * scale;
    const t = performance.now();

    // Feet centered at the bottom of the collision box; flip into the wraith's y-down space.
    c.translate(position.x + SIZE.x / 2, position.y);
    c.scale(k, -k);
    c.globalAlpha *= pose.opacity;

    // Soft glow around the body.
    const glow = 50 + Math.sin(t / 300) * 5;
    const gradient = c.createRadialGradient(0, -10, 10, 0, -10, glow);
    gradient.addColorStop(0, '#333');
    gradient.addColorStop(1, 'transparent');
    c.save();
    c.globalCompositeOperation = 'screen';
    c.fillStyle = gradient;
    c.fillRect(-glow, -10 - glow, glow * 2, glow * 2);
    c.restore();

    c.scale(mirrored ? -1 : 1, pose.scaleY);

    const limb = (x: number, y: number, rotation: number, size = 1) => {
      c.save();
      c.translate(x, y);
      c.rotate(rotation);
      c.scale(size, size);
      c.drawImage(parts!.limb, 0, 0, 5, 10);
      c.restore();
    };

    // Legs, torso.
    limb(-3, -10, pose.lLeg);
    limb(1, -10, pose.rLeg);
    c.drawImage(parts.torso, -20, -36, 40, 40);

    // Arms, head and eyes bob together.
    c.save();
    c.translate(0, pose.headOffset);
    limb(-3, -13, pose.rArm, 0.8);
    limb(3, -10, pose.lArm, 0.8);
    c.drawImage(parts.head, -20, -33, 40, 40);
    c.translate(0, pose.eyesOffset);
    c.scale(1, pose.eyesScale);
    c.drawImage(parts.eyes, -3, -8, 10, 10);
    c.restore();
  },
};
