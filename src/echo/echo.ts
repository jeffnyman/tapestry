import { animations, type Look } from '../character/animations';
import { character } from '../character/character';
import { c } from '../core/canvas';
import { colors } from '../core/colors';
import { gc } from '../core/config';
import { V } from '../core/vector';
import { Block, BlockType, BridgeTile, Gem, SawBlock, Spark, type Solid } from '../map/blocks';
import { map, TILE } from '../map/map';
import { sfx } from '../sfx';
import { journey } from '../weave/journey';
import { LOOPED, ROOMS, type GateSpec, type Mover, type Plate, type Room, type SwitchSpec } from './rooms';

/**
 * The echo rooms: the game. Each room runs on a loop: when the thread at the top burns
 * out, time goes back to the start of the loop and every earlier loop plays again as a past self,
 * doing exactly what you did. Plates open doors and lower spikes while anyone (you or a past self)
 * stands on them, so the trick is to plan a loop so that it becomes the help you'll need later.
 *
 * Dying restarts the current loop (the past selves start over too); R forgets them and starts the room over.
 * After the last room comes the ending: the wraith walks to the loom and the rooms are woven into a tapestry.
 */

/** The bare room the ending plays in: a floor, the start at the left, and the loom (drawn by the final scene) in the middle. */
const ENDING_ITEMS = [
  [0, 0, 0, 32, 1],
  [BlockType.start, 0, 1],
];

/** One recorded frame of a loop: where the wraith was and how it looked. */
type Frame = { x: number; y: number; look: Look };

/**
 * Without a loom of its own, a room keeps at most this many past selves; older ones quietly fade. Six (decided
 * 2026-12-12, up from three): enough for a messy run's past selves to pile up and get in the way, while the room
 * and the row of dots before the thread stay readable. No room needs more than three.
 */
const MAX_ECHOES = 6;
/** Dev only: `?loom=N` gives every room a loom of N (pegs shown), to try the limit anywhere. */
const devLoom = (() => {
  const n = import.meta.env.DEV ? new URLSearchParams(location.search).get('loom') : null;
  return n === null ? undefined : Math.max(0, Math.floor(Number(n)));
})();
/**
 * Dev only: `?keep=N` changes the quiet limit (rooms without a loom of their own) from six to N, and
 * `?keep=none` removes it, to try letting a messy run's past selves pile up. Rooms with a loom keep theirs.
 */
const devKeep = (() => {
  const n = import.meta.env.DEV ? new URLSearchParams(location.search).get('keep') : null;
  if (n === null) return undefined;
  return n === 'none' ? Infinity : Math.max(0, Math.floor(Number(n)));
})();
/** Frames the oldest past self takes to unravel when the loom is full. */
const UNRAVEL_FRAMES = 90;
const WRAITH_W = 36;
const WRAITH_H = 59;
const FLASH_FRAMES = 24;

/** A door or spike strip that slides into the floor while its plate says so. */
class Gate extends Block {
  /** 0 closed … 1 open. */
  progress = 0;
  wantsOpen = false;

  constructor(readonly spec: GateSpec) {
    super(spec.kind === 'spikes' ? BlockType.spikes : BlockType.solid, spec.x * TILE, spec.y * TILE, spec.w * TILE, spec.h * TILE, new V());
  }

  update(): void {
    this.progress = Math.max(0, Math.min(1, this.progress + (this.wantsOpen ? 0.1 : -0.1)));
    this.active = this.progress < 0.5;
  }

  render(): void {
    if (this.progress >= 1) return;
    c.save();
    c.beginPath();
    c.rect(this.x, this.y, this.w, this.h);
    c.clip();
    c.translate(0, -this.h * this.progress);
    super.render();
    c.restore();
  }
}

/** A moving platform that travels its track only while its plate says so (and otherwise stays where it is), resting at each end. */
class HeldBlock extends Block {
  running = false;
  private resting = 0;

  constructor(readonly mover: Mover) {
    const [type, gx, gy, gw, gh, dx = 0, dy = 0] = mover.item;
    super(type, gx * TILE, gy * TILE, gw * TILE, gh * TILE, new V(dx * TILE, dy * TILE));
  }

  update(): void {
    if (!this.running) return;
    if (this.resting > 0) {
      this.resting--;
      return;
    }
    const before = super.getVelocity();
    super.update();
    const after = super.getVelocity();
    if (before.x * after.x + before.y * after.y < 0) this.resting = this.mover.dwell ?? 0; // just turned around
  }

  getVelocity(): V {
    return this.running && this.resting === 0 ? super.getVelocity() : new V();
  }

  middle(): V {
    return new V(this.x + this.w / 2, this.y + this.h / 2);
  }
}

/** A saw that spins and travels only while its plate says so; stopped, it hangs still (and still cuts). */
class HeldSaw extends SawBlock {
  running = false;

  constructor(readonly mover: Mover) {
    const [type, gx, gy, gw = 0, gh = 0, dx = 0, dy = 0] = mover.item;
    super(type, gx * TILE, gy * TILE, gw * TILE, gh * TILE, new V(dx * TILE, dy * TILE));
  }

  update(): void {
    if (this.running) super.update();
  }

  middle(): V {
    return this.center();
  }
}

type Held = HeldBlock | HeldSaw;

/**
 * A switch on the floor: flips each time anyone steps onto it (you or a past self; jumping over doesn't
 * count), and stays as it is between touches. It's rebuilt with the room, so it starts each loop off.
 * It never blocks anyone: it's kept among the solids only so that it's rebuilt and drawn with them.
 */
class Switch implements Solid {
  readonly type = BlockType.solid;
  readonly w = TILE;
  readonly h = TILE;
  readonly x: number;
  readonly y: number;
  active = false;
  on = false;
  /** Who is standing on it now, by name ('you', or a past self's place in the list), to see who just stepped on. */
  private standing = new Map<string, boolean>();
  /** Drawn lever angle, easing toward the side it's flipped to. */
  private tilt = -1;

  constructor(readonly spec: SwitchSpec) {
    this.x = spec.x * TILE;
    this.y = spec.y * TILE;
  }

  /** Flip once for each body that has just stepped onto it. */
  touch(who: Map<string, V>): void {
    for (const [name, p] of who) {
      const here = Math.abs(p.y - this.y) < 4 && p.x + WRAITH_W > this.x + 4 && p.x < this.x + TILE - 4;
      if (here && !this.standing.get(name)) {
        this.on = !this.on;
        sfx.flip(this.on);
      }
      this.standing.set(name, here);
    }
  }

  getVelocity(): V {
    return new V();
  }

  update(): void {
    this.tilt += ((this.on ? 1 : -1) - this.tilt) * 0.35;
  }

  render(): void {
    const cx = this.x + TILE / 2;
    c.save();
    if (this.on) {
      const glow = c.createRadialGradient(cx, this.y + 8, 0, cx, this.y + 8, 40);
      glow.addColorStop(0, 'rgba(255, 236, 205, 0.3)');
      glow.addColorStop(1, 'rgba(255, 236, 205, 0)');
      c.fillStyle = glow;
      c.fillRect(cx - 40, this.y - 32, 80, 80);
    }
    const light = this.on ? 'rgba(255, 236, 205, 0.9)' : colors.mechanics;
    // The lever: a short stick from a pivot, leaning left when off and right when on (y-up).
    const angle = this.tilt * 0.6;
    c.strokeStyle = light;
    c.lineWidth = 3;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(cx, this.y + 4);
    c.lineTo(cx + Math.sin(angle) * 17, this.y + 4 + Math.cos(angle) * 17);
    c.stroke();
    c.fillStyle = light;
    c.beginPath();
    c.arc(cx + Math.sin(angle) * 17, this.y + 4 + Math.cos(angle) * 17, 3, 0, Math.PI * 2);
    c.fill();
    // Its base, a low mound on the floor.
    c.fillStyle = colors.mechanics;
    c.beginPath();
    c.ellipse(cx, this.y, 11, 5, 0, 0, Math.PI);
    c.fill();
    c.restore();
  }
}

/** 0 … ROOMS.length − 1 for a room; ROOMS.length is the ending. */
let roomIndex = 0;
let frame = 0;
let current: Frame[] = [];
let echoes: Frame[][] = [];
let restartAsked = false;
let flash = 0;
/** The past self unravelling right now (it was the oldest, and the loom was full), and how far along. */
let unravel: { look: Look; at: V; t: number } | null = null;

const room = (): Room => ROOMS[roomIndex];
/** The room's loom: how many past selves it shows pegs for (undefined: none shown, the quiet six). */
const loom = (): number | undefined => devLoom ?? room().loom;
const keep = (): number => loom() ?? devKeep ?? MAX_ECHOES;
const gates = (): Gate[] => map.getMap().solids.filter((s): s is Gate => s instanceof Gate);
const switches = (): Switch[] => map.getMap().solids.filter((s): s is Switch => s instanceof Switch);
const bridgeTiles = (): BridgeTile[] => map.getMap().solids.filter((s): s is BridgeTile => s instanceof BridgeTile);
const sparks = (): Spark[] => map.getMap().hazards.filter((h): h is Spark => h instanceof Spark);
const gem = (): Gem | undefined => map.getMap().hazards.find((h): h is Gem => h instanceof Gem);
const held = (): Held[] => [
  ...map.getMap().solids.filter((s): s is HeldBlock => s instanceof HeldBlock),
  ...map.getMap().hazards.filter((h): h is HeldSaw => h instanceof HeldSaw),
];

/** A past self coming home in the last room. `t` counts frames since it appeared (-1: not yet). */
interface Trace {
  room: number;
  at: V;
  /** How it looked when its loop ended; null (no record, e.g. a dev jump) takes your own look. */
  look: Look | null;
  /** How far along your walk (0–1) it appears. */
  cue: number;
  t: number;
}
/** Where each room's past selves stood when you left it (the attempt that solved it). */
const leftBehind = new Map<number, { at: V; look: Look }[]>();
let home: Trace[] = [];
/** The glow on you as a past self arrives, fading. */
let glow = 0;
const TRACE_FADE = 35;
const TRACE_HOLD = 15;
const TRACE_TRAVEL = 70;
const TRACE_ARRIVE = TRACE_FADE + TRACE_HOLD + TRACE_TRAVEL;

/** The past selves of rooms 0..last-1: where they stood, or (for a room with no record) one on each plate. */
function homecoming(last: number): Trace[] {
  const list: Trace[] = [];
  for (let i = 0; i < last; i++) {
    const r = ROOMS[i];
    const kept =
      leftBehind.get(i) ??
      r.plates.flatMap((p) =>
        Array.from({ length: p.need ?? 1 }, (_, k) => ({ at: new V((p.x + p.w / 2 + k * 0.6) * TILE - 18, p.y * TILE), look: null })),
      );
    kept.forEach((s, k) => list.push({ room: i, at: s.at, look: s.look, cue: 0.03 + (0.52 * i) / Math.max(1, last - 1) + k * 0.008, t: -1 }));
  }
  return list;
}

/** In the last room, how far along the walk from the start to the exit you are (0–1). */
function walked(r: Room): number {
  const start = r.items.find((it) => it[0] === BlockType.start);
  const exit = r.items.find((it) => it[0] === BlockType.exit);
  if (!start || !exit) return 0;
  const k = (character.position().x - start[1] * TILE) / ((exit[1] - start[1]) * TILE);
  return Math.max(0, Math.min(1, k));
}

function useRoom(index: number): void {
  roomIndex = Math.max(0, Math.min(ROOMS.length, Math.floor(index)));
  home = roomIndex < ROOMS.length && ROOMS[roomIndex].gather ? homecoming(roomIndex) : [];
  forget();
  if (roomIndex === ROOMS.length) {
    map.load({ items: ENDING_ITEMS });
    return;
  }
  const r = room();
  journey.enter(roomIndex);
  map.load({
    items: r.items,
    extras: () => {
      const movers = r.movers ?? [];
      const tiles = (r.bridges ?? []).flatMap((b) => Array.from({ length: b.w }, (_, i) => new BridgeTile((b.x + i) * TILE, b.y * TILE)));
      return {
        solids: [...(r.switches ?? []).map((w) => new Switch(w)), ...r.gates.map((g) => new Gate(g)), ...movers.filter((m) => m.item[0] !== BlockType.saw).map((m) => new HeldBlock(m)), ...tiles],
        hazards: [
          ...movers.filter((m) => m.item[0] === BlockType.saw).map((m) => new HeldSaw(m)),
          ...(r.sparks ?? []).map((s) => new Spark(s.x * TILE, s.y * TILE)),
          ...(r.gem ? [new Gem(r.gem.x * TILE, r.gem.y * TILE)] : []),
        ],
      };
    },
  });
}

function forget(): void {
  frame = 0;
  current = [];
  echoes = [];
  unravel = null;
  for (const h of home) h.t = -1;
  glow = 0;
}

/** Where each past self is this frame. */
function pastBodies(): V[] {
  const list: V[] = [];
  for (const echo of echoes) {
    const f = echo[Math.min(frame, echo.length - 1)];
    if (f) list.push(new V(f.x, f.y));
  }
  return list;
}

/** Where everyone is this frame: you (unless dying) and each past self. */
function bodies(): V[] {
  return character.isDying() ? pastBodies() : [character.position(), ...pastBodies()];
}

/** The same, by name: 'you', and each past self by its place in the list (for switches, which track who stepped on). */
function namedBodies(): Map<string, V> {
  const named = new Map<string, V>(pastBodies().map((p, i) => [`past ${i}`, p]));
  if (!character.isDying()) named.set('you', character.position());
  return named;
}

/** Past selves break bridges and take sparks just as you do (you touch them through the usual collisions). */
function pastSelvesTouch(): void {
  for (const p of pastBodies()) {
    for (const tile of bridgeTiles()) {
      if (tile.active && Math.abs(p.y - (tile.y + tile.h)) < 4 && p.x + WRAITH_W > tile.x && p.x < tile.x + tile.w) tile.startFalling();
    }
    const middle = new V(p.x + WRAITH_W / 2, p.y + WRAITH_H / 2);
    for (const spark of sparks()) {
      if (spark.active && spark.center().distance(middle) < spark.collisionRadius + 20) spark.destroy();
    }
    const g = gem();
    if (g?.active && g.center().distance(middle) < g.collisionRadius + 20) g.take('past');
  }
}

/** How many bodies (you and past selves) stand on a plate. */
function standing(plate: Plate, who: V[]): number {
  const left = plate.x * TILE + 4;
  const right = (plate.x + plate.w) * TILE - 4;
  const top = plate.y * TILE;
  return who.filter((p) => Math.abs(p.y - top) < 4 && p.x + WRAITH_W > left && p.x < right).length;
}

const isPressed = (plate: Plate, who: V[]): boolean => standing(plate, who) >= (plate.need ?? 1);

function pressedPlates(): Set<string> {
  const who = bodies();
  const pressed = new Set(room().plates.filter((p) => isPressed(p, who)).map((p) => p.id));
  for (const w of switches()) if (w.on) pressed.add(w.spec.id);
  if (echoes.length > 0) pressed.add(LOOPED);
  return pressed;
}

/** Where a thread starts: the plate, or the switch (as a one-tile plate), with this id. */
function anchor(r: Room, id: string): Plate | undefined {
  const sw = r.switches?.find((w) => w.id === id);
  return r.plates.find((p) => p.id === id) ?? (sw && { id, x: sw.x, y: sw.y, w: 1 });
}

/** A thread from a plate or switch to what it moves: faint, brighter while held, dashed for "while free", doubled for a heavy plate. */
function plateThread(plate: Plate, to: V, held: boolean, whileFree: boolean): void {
  const from = new V((plate.x + plate.w / 2) * TILE, plate.y * TILE + 4);
  const control = new V((from.x + to.x) / 2, Math.max(from.y, to.y) + 140);
  c.strokeStyle = `rgba(226, 222, 214, ${held ? 0.55 : 0.18})`;
  c.lineWidth = 1.3;
  c.setLineDash(whileFree ? [6, 6] : []);
  const strands = (plate.need ?? 1) > 1 ? [-2.2, 2.2] : [0];
  for (const offset of strands) {
    c.beginPath();
    if (offset === 0) {
      c.moveTo(from.x, from.y);
      c.quadraticCurveTo(control.x, control.y, to.x, to.y);
    } else {
      // Two strands side by side: the curve, sampled and pushed out along its normal.
      for (let i = 0; i <= 32; i++) {
        const t = i / 32;
        const u = 1 - t;
        const px = u * u * from.x + 2 * u * t * control.x + t * t * to.x;
        const py = u * u * from.y + 2 * u * t * control.y + t * t * to.y;
        const dx = 2 * u * (control.x - from.x) + 2 * t * (to.x - control.x);
        const dy = 2 * u * (control.y - from.y) + 2 * t * (to.y - control.y);
        const len = Math.hypot(dx, dy) || 1;
        const x = px - (dy / len) * offset;
        const y = py + (dx / len) * offset;
        if (i === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
    }
    c.stroke();
  }
}

export const echoRoom = {
  /** For tests: which room, how far into the loop, how many past selves. */
  state: () => ({ room: roomIndex, frame, echoes: echoes.length, keep: roomIndex < ROOMS.length ? keep() : 0 }),
  /** For tests: a past self is unravelling right now. */
  unravelling: () => unravel !== null,
  /** For tests, in the last room: past selves still to come, on their way, and home. */
  homecoming: () => ({
    waiting: home.filter((h) => h.t < 0).length,
    coming: home.filter((h) => h.t >= 0 && h.t < TRACE_ARRIVE).length,
    home: home.filter((h) => h.t >= TRACE_ARRIVE).length,
    /** How many are where a past self really stood when you left its room (the rest stand on plates). */
    recorded: home.filter((h) => h.look !== null).length,
  }),
  /** Which room (0-based); ROOMS.length at the ending. */
  index: () => roomIndex,
  /** True once the last room is behind: the ending plays. */
  atEnding: () => roomIndex === ROOMS.length,

  /** Where the past selves of each room stood when you left it, for saving (see `src/save.ts`). */
  leftBehind: () => [...leftBehind.entries()],
  /** Put back the past selves left behind on an earlier visit (or none, for a new journey), then go to room `index`. */
  resume(saved: [number, { at: V; look: Look }[]][], index: number): void {
    leftBehind.clear();
    for (const [room, selves] of saved) leftBehind.set(room, selves);
    useRoom(index);
  },

  /** Begin at room `index` (0-based; ROOMS.length starts at the ending). */
  start(index = 0): void {
    useRoom(Number.isFinite(index) ? index : 0);
    window.addEventListener('keydown', (event) => {
      if (gc.splashScreen || this.atEnding() || event.code !== 'KeyR' || event.target instanceof HTMLInputElement) return;
      restartAsked = true;
    });
  },

  /** After each game update. Returns 'loop' when time has just looped back (the scene should reset). */
  update(): 'loop' | null {
    const who = namedBodies();
    for (const w of switches()) w.touch(who);
    const pressed = pressedPlates();
    for (const gate of gates()) {
      const held = pressed.has(gate.spec.plate);
      gate.wantsOpen = gate.spec.when === 'pressed' ? held : !held;
    }
    for (const mover of held()) {
      const { plate, when } = mover.mover;
      if (plate === undefined) mover.running = true;
      else mover.running = when === 'released' ? !pressed.has(plate) : pressed.has(plate);
    }
    if (flash > 0) flash--;
    if (unravel && ++unravel.t >= UNRAVEL_FRAMES) unravel = null;
    pastSelvesTouch();
    if (home.length > 0) {
      const k = walked(room());
      for (const h of home) {
        if (h.t < 0 && k >= h.cue) h.t = 0;
        else if (h.t >= 0 && h.t < TRACE_ARRIVE && ++h.t === TRACE_ARRIVE) {
          glow = 1;
          if (home.find((o) => o.room === h.room) === h) sfx.homecoming(h.room);
        }
      }
      glow *= 0.97;
    }

    // Time stands still while dying (the loop restarts afterwards), and in rooms without a thread.
    if (character.isDying() || room().loop === 0) return null;

    const p = character.position();
    current.push({ x: p.x, y: p.y, look: animations.look() });
    frame++;
    if (frame < room().loop) return null;

    echoes.push(current);
    while (echoes.length > keep()) {
      // The oldest goes. With pegs showing, it visibly unravels where it stood when the loop ended (where it
      // was doing its job); otherwise it quietly fades.
      const gone = echoes.shift()!;
      const last = gone[gone.length - 1];
      if (loom() !== undefined && last) {
        unravel = { look: last.look, at: new V(last.x, last.y), t: 0 };
        sfx.unravel();
      }
    }
    current = [];
    frame = 0;
    flash = FLASH_FRAMES;
    sfx.rest();
    return 'loop';
  },

  /** Died: this loop didn't happen. Start it again (past selves too). */
  restartLoop(): void {
    frame = 0;
    current = [];
    journey.undoLoop();
  },

  /** R pressed: forget the past selves and start the room over. */
  takeRestart(): boolean {
    const asked = restartAsked;
    restartAsked = false;
    if (asked) {
      forget();
      journey.enter(roomIndex);
    }
    return asked;
  },

  /** Reached the exit: on to the next room (after the last, the ending). */
  next(): void {
    sfx.exit();
    const g = gem();
    if (g?.takenBy === 'you') journey.gem(g.center(), g.takenAtPoint);
    const last = (echo: Frame[]) => echo[echo.length - 1];
    leftBehind.set(roomIndex, echoes.filter((e) => last(e)).map((e) => ({ at: new V(last(e).x, last(e).y), look: last(e).look })));
    useRoom(roomIndex + 1);
  },

  /** In world space, after the map: plates, the threads tying them to their gates, and the past selves. */
  render(): void {
    if (this.atEnding()) return;
    const pressed = pressedPlates();
    const r = room();
    c.save();
    c.lineCap = 'round';

    // Threads from each plate to what it moves: faint, brighter while held.
    for (const gate of gates()) {
      if (gate.spec.plate === LOOPED) {
        // Tied to the thread itself: a line from the top of the door up to it.
        c.strokeStyle = `rgba(226, 222, 214, ${echoes.length ? 0.5 : 0.22})`;
        c.lineWidth = 1.3;
        c.beginPath();
        c.moveTo(gate.x + gate.w / 2, gate.y + gate.h * (1 - gate.progress));
        c.lineTo(gate.x + gate.w / 2, gc.res.y - 18);
        c.stroke();
        continue;
      }
      const plate = anchor(r, gate.spec.plate);
      if (!plate) continue;
      const to = new V(gate.x + gate.w / 2, gate.spec.kind === 'door' ? gate.y + 4 : gate.y + gate.h / 2);
      plateThread(plate, to, pressed.has(plate.id), gate.spec.when === 'released');
    }
    for (const mover of held()) {
      const plate = mover.mover.plate === undefined ? undefined : anchor(r, mover.mover.plate);
      // (a mover with no plate always runs: no thread)
      if (!plate) continue;
      plateThread(plate, mover.middle(), pressed.has(plate.id), mover.mover.when === 'released');
    }
    c.setLineDash([]);

    // Plates: a low slab that sinks and glows while held. A heavy plate is split into one slab per body it
    // needs; each sinks and lights as someone stands on it, and the glow comes only once all of them are.
    const who = bodies();
    for (const plate of r.plates) {
      const held = pressed.has(plate.id);
      const need = plate.need ?? 1;
      const count = standing(plate, who);
      const x = plate.x * TILE + 4;
      const w = plate.w * TILE - 8;
      const y = plate.y * TILE;
      if (held) {
        const glow = c.createRadialGradient(x + w / 2, y, 0, x + w / 2, y, 60 + 20 * (need - 1));
        glow.addColorStop(0, 'rgba(255, 236, 205, 0.35)');
        glow.addColorStop(1, 'rgba(255, 236, 205, 0)');
        c.fillStyle = glow;
        c.fillRect(x + w / 2 - 80, y - 80, 160, 160);
      }
      const gap = 6;
      const part = (w - gap * (need - 1)) / need;
      for (let i = 0; i < need; i++) {
        const lit = held || count > i;
        c.fillStyle = held ? 'rgba(255, 236, 205, 0.9)' : lit ? 'rgba(255, 236, 205, 0.5)' : colors.mechanics;
        c.fillRect(x + i * (part + gap), y, part, lit ? 2 : 5);
      }
    }
    c.restore();

    // Past selves: pale and see-through, oldest faintest.
    echoes.forEach((echo, i) => {
      const f = echo[Math.min(frame, echo.length - 1)];
      if (!f) return;
      c.save();
      c.globalAlpha = 0.25 + (0.2 * (i + 1)) / echoes.length;
      animations.renderLook(f.look, new V(f.x, f.y));
      c.restore();
    });

    // The one unravelling: it fades and lifts, and loose threads drift up from it.
    if (unravel) {
      const k = unravel.t / UNRAVEL_FRAMES;
      const rise = k * 30;
      c.save();
      c.globalAlpha = 0.6 * (1 - k);
      c.save(); // renderLook leaves the canvas in the wraith's own space
      animations.renderLook(unravel.look, new V(unravel.at.x, unravel.at.y + rise));
      c.restore();
      c.strokeStyle = 'rgba(226, 222, 214, 1)';
      c.lineWidth = 1.2;
      c.lineCap = 'round';
      // Threads come loose from the top of it and drift up, longer as it fades.
      c.globalAlpha = 0.7 * (1 - k);
      for (let i = 0; i < 5; i++) {
        const x = unravel.at.x + 4 + i * 7;
        const from = unravel.at.y + 48 + rise - Math.abs(i - 2) * 4;
        const length = 10 + k * 60 + i * 3;
        const sway = Math.sin(unravel.t / 10 + i * 1.7) * (3 + 10 * k);
        c.beginPath();
        c.moveTo(x, from);
        c.quadraticCurveTo(x + sway, from + length / 2, x + sway * 0.5 + (i - 2) * 4 * k, from + length);
        c.stroke();
      }
      c.restore();
    }

    // The last room: past selves appear where they stood, wait a moment, and drift into you.
    if (home.length > 0) {
      const you = character.position();
      for (const h of home) {
        if (h.t < 0 || h.t >= TRACE_ARRIVE) continue;
        const travel = Math.max(0, (h.t - TRACE_FADE - TRACE_HOLD) / TRACE_TRAVEL);
        const k = travel * travel * (3 - 2 * travel);
        const at = new V(h.at.x + (you.x - h.at.x) * k, h.at.y + (you.y - h.at.y) * k);
        c.save();
        c.globalAlpha = 0.22 * Math.min(1, h.t / TRACE_FADE) * (1 - 0.6 * k);
        animations.renderLook(h.look ?? animations.look(), at);
        c.restore();
      }
      if (glow > 0.01) {
        const mid = new V(you.x + 18, you.y + 30);
        const g = c.createRadialGradient(mid.x, mid.y, 0, mid.x, mid.y, 80);
        g.addColorStop(0, `rgba(255, 236, 205, ${0.35 * glow})`);
        g.addColorStop(1, 'rgba(255, 236, 205, 0)');
        c.save();
        c.fillStyle = g;
        c.fillRect(mid.x - 80, mid.y - 80, 160, 160);
        c.restore();
      }
    }
  },

  /** The room's name and hint, small along the bottom. */
  renderCaption(r: Room): void {
    c.save();
    c.fillStyle = 'rgba(226, 222, 214, 0.55)';
    c.font = 'italic 19px Georgia, "Times New Roman", serif';
    c.scale(1, -1); // world is y-up
    c.textAlign = 'left';
    const name = `${roomIndex + 1}. ${r.name}`;
    c.fillText(name, 60, -16);
    // Holding the room's gem this loop: a small glass bead after the name.
    if (gem()?.takenBy === 'you') {
      const x = 60 + c.measureText(name).width + 14;
      c.shadowColor = 'rgba(200, 230, 255, 0.9)';
      c.shadowBlur = 8;
      c.fillStyle = '#cfe6f7';
      c.beginPath();
      c.arc(x, -22, 5, 0, Math.PI * 2);
      c.fill();
      c.shadowBlur = 0;
      c.fillStyle = 'rgba(255, 255, 255, 0.9)';
      c.beginPath();
      c.arc(x - 1.8, -23.8, 1.3, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(226, 222, 214, 0.55)';
    }
    c.textAlign = 'right';
    c.fillText(r.hint, gc.res.x - 60, -16);
    c.restore();
  },

  /** In screen space: the thread burning down, how many past selves there are, and the room's hint. */
  renderHud(): void {
    if (this.atEnding()) return;
    const r = room();
    if (r.loop === 0) {
      this.renderCaption(r);
      return;
    }
    const left = 60;
    const right = gc.res.x - 60;
    const y = gc.res.y - 18; // y-up: near the top
    const end = left + (right - left) * (1 - frame / r.loop);
    c.save();
    c.lineCap = 'round';
    c.strokeStyle = 'rgba(226, 222, 214, 0.12)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(left, y);
    c.lineTo(right, y);
    c.stroke();
    c.strokeStyle = 'rgba(226, 222, 214, 0.6)';
    c.beginPath();
    c.moveTo(left, y);
    c.lineTo(end, y);
    c.stroke();
    c.fillStyle = 'rgba(255, 236, 205, 0.9)';
    c.beginPath();
    c.arc(end, y, 3, 0, Math.PI * 2);
    c.fill();

    // One small mark per past self, before the thread. A room with a loom of its own shows its pegs too:
    // a ring for each past self it holds, filled while one is there.
    const pegs = loom();
    for (let i = 0; i < Math.max(echoes.length, pegs ?? 0); i++) {
      c.beginPath();
      c.arc(left - 13 - i * 8, y, 3, 0, Math.PI * 2);
      if (i < echoes.length) {
        c.fillStyle = 'rgba(226, 222, 214, 0.5)';
        c.fill();
      } else {
        c.strokeStyle = 'rgba(226, 222, 214, 0.45)';
        c.lineWidth = 1;
        c.stroke();
      }
    }

    c.restore();
    this.renderCaption(r);

    if (flash > 0) {
      c.save();
      c.fillStyle = `rgba(226, 222, 214, ${(0.25 * flash) / FLASH_FRAMES})`;
      c.fillRect(0, 0, gc.res.x, gc.res.y);
      c.restore();
    }
  },
};
