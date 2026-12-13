import { cheats } from '../cheats';
import { c } from '../core/canvas';
import { deepClone } from '../core/clone';
import { colors } from '../core/colors';
import { gc } from '../core/config';
import { rInt } from '../core/random';
import { V } from '../core/vector';
import { input } from '../input';
import { BlockType, BridgeTile, Gem, Spark } from '../map/blocks';
import { map } from '../map/map';
import { particles } from '../particles/particles';
import { finalScene } from '../scene/final-scene';
import { journey } from '../weave/journey';
import { animations } from './animations';

const MASS = 0.9;
const MAX_SPEED = 4;
const MAX_STAMINA = 15;
const STAMINA_COST_WALL_JUMP = 2.5;
const STAMINA_COST_WALL_CLING = 0.07;
const JUMP_VELOCITY = 15;
const WALL_JUMP_PUSH = 20;
/** Ledge grace: for this many updates after leaving the ground, a jump still counts as a ground jump. */
const COYOTE_FRAMES = 6;
/** Early-press memory: a jump pressed this many updates before it can happen (landing, a power-up) still happens. */
const JUMP_BUFFER_FRAMES = 7;
/** How long a remembered jump keeps its height even if jump is already released (about half a full jump). */
const UNCUT_FRAMES = 10;
const IDLE_BEFORE_RELAX_MS = 20000;
/** `float` cheat: top rising speed while holding jump, and slowest fall otherwise. */
const FLOAT_RISE = 4;
const FLOAT_FALL = 1.5;
/** Collision box; `position` is its bottom-left corner (world is y-up). */
const SIZE = { x: 36, y: 59 };
/** Where the wraith stops in the ending: centered under the tapestry. */
const FINAL_STOP_X = 640;

/** Which side of a solid the character hit. */
const Side = { top: 0, right: 1, bottom: 2, left: 3 } as const;

const DEATH_PALETTE = [colors.dying1, colors.dying2, colors.dying3, colors.dying4];

/** Ending: walking in → standing before the loom (weaving) → released (rising, fading). */
let finalPhase: 'walking' | 'standing' | 'released' = 'walking';
let finalOpacity = 1;
let die = { isDead: false, dying: false };
let roomIsCompleted = false;
let velocity = new V();
let position = new V();
/** first: a jump is available from ground/wall; second: the air jump is available; done: air jump used. */
const jump = { first: true, second: false, done: false };
let inAir = false;
let lastMove = Date.now();
let isRelaxing = false;
let stamina = MAX_STAMINA;
/** Updates since the wraith last stood on something (for ledge grace). */
let sinceGround = Infinity;
/** Height the current jump left the ground from (NaN once the flight isn't a plain ground jump). */
let takeoffY = NaN;
/** Updates since jump was last pressed and not yet used (for early-press memory). */
let sinceJumpPress = Infinity;
let jumpWasHeld = false;
/** A remembered jump isn't cut short by an early release for this many more updates. */
let uncut = 0;

interface Touch {
  side: number;
  type: number;
  /** Coordinate to snap to so the character no longer overlaps. */
  intersect: number;
  velocity: V;
}

function center(p: V): V {
  return p.get().add(new V(SIZE.x / 2, SIZE.y / 2));
}

function collide(pos: V): { touches: Touch[]; sides: number[] } {
  const result = { touches: [] as Touch[], sides: [] as number[] };

  for (const block of map.getMap().hazards) {
    if (block instanceof Spark) {
      if (block.active && block.center().distance(center(pos)) < block.collisionRadius + 20) {
        journey.mark('power', block.center());
        jump.done = false;
        stamina = MAX_STAMINA;
        block.destroy();
        // Pressed jump a moment too early? Spend the fresh air jump now.
        if (sinceJumpPress <= JUMP_BUFFER_FRAMES && velocity.y < 0) {
          airJump();
          uncut = UNCUT_FRAMES;
        }
      }
    } else if (block instanceof Gem) {
      if (block.active && block.center().distance(center(pos)) < block.collisionRadius + 20) block.take('you', journey.points());
    } else if (!cheats.is('phase') && block.center().distance(center(pos)) < block.collisionRadius + 20) {
      toDie();
    }
  }

  for (const block of map.getMap().solids) {
    const overlaps =
      block.active &&
      pos.x + SIZE.x > block.x &&
      pos.x < block.x + block.w &&
      pos.y < block.y + block.h &&
      pos.y + SIZE.y > block.y;
    if (!overlaps) continue;

    // Resolve toward whichever edge needs the smallest push.
    const snapTo = [block.y + block.h, block.x + block.w, block.y - SIZE.y, block.x - SIZE.x];
    const depth = [block.y + block.h - pos.y, block.x + block.w - pos.x, pos.y + SIZE.y - block.y, pos.x + SIZE.x - block.x];
    const side = depth.indexOf(Math.min(...depth));

    result.sides.push(side);
    result.touches.push({ side, type: block.type, intersect: snapTo[side], velocity: block.getVelocity() });

    if (block instanceof BridgeTile) block.startFalling();
  }

  return result;
}

function toDie(fellOut = false): void {
  if (die.dying) return;
  journey.death(position);
  particles.dying(fellOut ? position.get().add(new V(0, SIZE.y)) : position, DEATH_PALETTE);
  velocity = new V();
  die.dying = true;
  setTimeout(() => {
    die.isDead = true;
  }, 1000);
}

/** How high a held jump rises, drag included (≈145 px): worked out the way update() moves the wraith. */
const JUMP_RISE = (() => {
  const g = -gc.gravity.y * MASS;
  let v = JUMP_VELOCITY;
  let h = 0;
  while (v > 0) {
    v -= 0.017 + g;
    h += v;
  }
  return h;
})();

/**
 * The one jump allowed in the air (refreshed by sparks). Pressed while still rising, it adds to the climb
 * that's left rather than replacing it: the peak is the same as pressing at the very top of the first jump,
 * so a quick double-tap is no longer wasted, and no press reaches higher than a perfectly timed one.
 */
function airJump(): void {
  // The climb the first jump still had, as if it had been held: letting go between two quick presses
  // (which cuts the first jump short) shouldn't cost the second one any height. Measured against the
  // jump's real rise (with drag), so the total never passes a perfectly timed double jump.
  const g = -gc.gravity.y * MASS;
  const left = Number.isNaN(takeoffY)
    ? Math.max(0, velocity.y) ** 2 * (g / (g + 0.017))
    : 2 * g * Math.max(0, JUMP_RISE - (position.y - takeoffY));
  const climb = velocity.y >= 0 ? Math.min(left, 2 * g * JUMP_RISE) : 0;
  velocity.apply(new V(0, Math.sqrt(JUMP_VELOCITY ** 2 + climb)));
  takeoffY = NaN;
  animations.to('jump', false, true);
  jump.first = false;
  jump.second = false;
  jump.done = true;
  sinceJumpPress = Infinity;
}

/**
 * Cling to a wall while pushing into it and falling; jump away from it.
 * @param away horizontal direction of the wall jump (+1 = right)
 */
function wallCling(touch: Touch, pushingIn: boolean, away: 1 | -1, onGround: boolean): void {
  position.x = touch.intersect;
  if (!(pushingIn && velocity.y < 0 && stamina > 0 && !onGround)) return;

  velocity = touch.velocity;
  animations.to('wall');
  journey.mark('cling', position);
  particles.addWall(position, -away);
  stamina -= STAMINA_COST_WALL_CLING;

  if (input.jump) {
    if (jump.first) {
      sinceJumpPress = Infinity;
      velocity.add(new V(away * WALL_JUMP_PUSH, JUMP_VELOCITY));
      takeoffY = NaN;
      animations.to('jump', false, true);
      jump.first = false;
      stamina -= STAMINA_COST_WALL_JUMP;
    }
  } else {
    jump.first = true;
  }
}

const snapshotState = () =>
  deepClone({ velocity, position, jump, inAir, stamina, die, roomIsCompleted, lastMove, sinceGround, sinceJumpPress, jumpWasHeld, uncut, takeoffY });
export type CharacterSnapshot = ReturnType<typeof snapshotState>;

export const character = {
  /** For the room checks: everything that changes while playing a room. */
  snapshot: snapshotState,
  restore(s: CharacterSnapshot): void {
    const copy = deepClone(s);
    ({ velocity, position, inAir, stamina, die, roomIsCompleted, lastMove, sinceGround, sinceJumpPress, jumpWasHeld, uncut, takeoffY } = copy);
    Object.assign(jump, copy.jump);
  },
  isDying: () => die.dying,

  init(): void {
    position = map.getStart().get();
  },

  reset(): void {
    velocity = new V();
    position = map.getStart().get();
    stamina = MAX_STAMINA;
    animations.mirror(false);
    die = { dying: false, isDead: false };
    animations.to('stay');
    inAir = false;
    roomIsCompleted = false;
    sinceGround = Infinity;
    sinceJumpPress = Infinity;
    jumpWasHeld = false;
    uncut = 0;
    takeoffY = NaN;
    journey.breakSegment();
  },

  update(): void {
    animations.update(velocity);
    if (die.dying) {
      animations.to('die', false, true);
      const acc = velocity.get().normalize().mult(-0.017);
      acc.add(gc.gravity.get().mult(MASS / 2));
      velocity.add(acc);
      position.add(velocity);
      return;
    }

    // A fresh press starts the early-press memory; it counts up until used or stale.
    if (input.jump && !jumpWasHeld) sinceJumpPress = 0;
    else sinceJumpPress++;
    jumpWasHeld = input.jump;
    sinceGround++;

    // Drag + gravity + steering.
    const acc = velocity.get().normalize().mult(-0.017);
    acc.add(gc.gravity.get().mult(MASS));
    if (input.left) {
      acc.add(new V(-1, 0));
      animations.mirror(true);
    } else if (input.right) {
      acc.add(new V(1, 0));
      animations.mirror(false);
    }

    velocity.add(acc);
    velocity.x = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, velocity.x));
    if (cheats.is('float')) {
      // Holding jump rises steadily; otherwise drift down slowly.
      if (input.jump) velocity.y = Math.min(velocity.y + 1.3, FLOAT_RISE);
      else velocity.y = Math.max(velocity.y, -FLOAT_FALL);
    }
    position.add(velocity);

    const collision = collide(position);
    const onGround = collision.sides.includes(Side.top);

    for (const touch of collision.touches) {
      // Spikes kill; with `phase` on they're just solid ground.
      if (touch.type === BlockType.spikes && !cheats.is('phase')) {
        if (velocity.y > 0) velocity.y = 0;
        toDie();
        continue;
      }

      if (touch.side === Side.top && velocity.y <= 0) {
        // Standing on top of a block: recover stamina and ride moving platforms.
        stamina = Math.min(stamina + 0.3, MAX_STAMINA);
        position.y = touch.intersect;
        velocity.y = 0;
        position.add(touch.velocity);

        if (!input.left && !input.right) {
          velocity.x /= 2;
        }
        if (Math.abs(velocity.x) > 0.1) particles.addRunning(position, velocity);
      }

      if (touch.side === Side.right) wallCling(touch, input.left, 1, onGround);
      if (touch.side === Side.left) wallCling(touch, input.right, -1, onGround);

      if (touch.side === Side.bottom) {
        position.y = touch.intersect;
        // Bumped a ceiling: stop rising, but keep falling if already falling.
        if (velocity.y >= 0) velocity.y = 0;
      }
    }

    if (onGround && velocity.y <= 0) {
      if (input.left || input.right) animations.to('walk');
      else if (!isRelaxing) animations.to('stay');

      sinceGround = 0;
      takeoffY = NaN;
      // A jump pressed just before landing counts, even if still held.
      const early = sinceJumpPress <= JUMP_BUFFER_FRAMES;
      if ((input.jump && jump.first) || early) {
        if (!input.jump) uncut = UNCUT_FRAMES;
        velocity.add(new V(0, JUMP_VELOCITY));
        takeoffY = position.y;
        animations.to('jump', false, true);
        jump.first = false;
        jump.second = false;
        jump.done = false;
        sinceJumpPress = Infinity;
        sinceGround = Infinity;
      }

      if (!jump.first && !input.jump) {
        jump.first = true;
        jump.second = false;
        jump.done = false;
      }

      if (inAir) {
        animations.to('drop', true);
        particles.addJump(position, velocity.x);
        inAir = false;
      }
    } else {
      inAir = true;
    }

    // Still rising (even brushing a wall: clinging and wall jumps only happen on the way down): a fresh
    // press spends the air jump now. It used to be ignored.
    const free = !collision.sides.length || stamina < 0;
    if (velocity.y >= 0 && !onGround && sinceJumpPress === 0 && !jump.done) airJump();

    // Falling freely (or too tired to hold a wall): allow one air jump.
    if (free && velocity.y < 0) {
      animations.to('fall');

      if (input.jump && jump.first && sinceGround <= COYOTE_FRAMES) {
        // Just walked off an edge: still a ground jump, so the air jump stays available.
        velocity.apply(new V(0, JUMP_VELOCITY));
        takeoffY = position.y;
        animations.to('jump', false, true);
        jump.first = false;
        jump.second = false;
        sinceJumpPress = Infinity;
        sinceGround = Infinity;
      } else if (input.jump && (jump.second || jump.first)) {
        airJump();
      }

      if (!input.jump && !jump.first && !jump.done) jump.second = true;
    }

    // Releasing jump early cuts the jump short.
    if (uncut > 0) uncut--;
    else if (!input.jump && velocity.y > 0) velocity.y /= 1.2;

    if (position.x < 0) position.x = 0;

    if (position.y + SIZE.y < 0) toDie(true);

    if (position.x >= map.getEnd().x + 40) roomIsCompleted = true;

    journey.record(position, cheats.any());

    if (input.left || input.jump || input.right) lastMove = Date.now();

    if (Date.now() - lastMove > IDLE_BEFORE_RELAX_MS) {
      if (!isRelaxing) {
        isRelaxing = true;
        journey.mark('idle', position);
        animations.to((['dancing', 'sit'] as const)[rInt(0, 2)]);
      }
    } else {
      isRelaxing = false;
    }
  },

  /** In the ending: walk to the loom, watch the tapestry weave, then rise and fade away. */
  updateFinal(): void {
    animations.update(velocity);

    if (finalPhase === 'walking') {
      animations.to('slowWalk');
      const maxSpeed = 1;
      const acc = velocity.get().normalize().mult(-0.017);
      acc.add(new V(0.1, 0));
      velocity.add(acc);
      velocity.x = Math.max(-maxSpeed, Math.min(maxSpeed, velocity.x));
      position.add(velocity);

      const stopAt = FINAL_STOP_X - SIZE.x / 2;
      if (position.x >= stopAt) {
        position.x = stopAt;
        velocity = new V();
        finalPhase = 'standing';
        animations.to('stay');
        setTimeout(() => finalScene.init(), 1200);
      }
    } else if (finalPhase === 'standing') {
      if (finalScene.isReleased()) {
        finalPhase = 'released';
        velocity = new V(0, 0.45);
        animations.to('ascend');
      }
    } else {
      position.add(velocity);
      finalOpacity = Math.max(finalOpacity - 0.0035, 0);
    }
  },

  render(): void {
    c.save();
    // Half-there while phasing.
    if (cheats.is('phase')) c.globalAlpha = 0.5;
    animations.render(position);
    c.restore();

    if (stamina < MAX_STAMINA) {
      c.save();
      c.fillStyle = colors.stamina;
      c.shadowColor = 'rgba(255, 255, 255, 0.55)';
      c.shadowBlur = 8;
      // A slim bar with rounded ends (6 tall, centred where the old 8-tall one was).
      const w = Math.max(stamina * 6, 0);
      if (w > 0) {
        c.beginPath();
        c.roundRect(position.x - 10, position.y + SIZE.y + 11, w, 6, 3);
        c.fill();
      }
      c.restore();
    }
  },

  /** In the ending: how far the wraith has walked toward the loom, 0 at the start to 1 where it stops. */
  finalWalk(): number {
    if (finalPhase !== 'walking') return 1;
    return Math.min(Math.max(position.x / (FINAL_STOP_X - SIZE.x / 2), 0), 1);
  },

  renderFinal(): void {
    if (finalOpacity <= 0) return;
    c.save();
    c.globalAlpha = finalOpacity;
    animations.render(position);
    c.restore();
  },

  renderSplash(): void {
    c.save();
    animations.render(new V(320, 90), 5);
    c.restore();
  },

  position: () => position,
  isDead: () => die.isDead,
  roomIsCompleted: () => roomIsCompleted,
};
