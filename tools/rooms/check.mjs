#!/usr/bin/env node
/**
 * Room checks: plays every echo room in real time with the keyboard, the way a player would, and
 * checks that each room works as designed.
 *
 * For each room it checks:
 *   - the solution: the intended way through (and, where it matters, a cautious version of it);
 *   - the shortcuts it must not allow: going alone, wall climbing, jumping past the mechanism;
 *   - in the consequence rooms (14–18), the mistake: that it really does cost you the room.
 * It also checks the title screen (what starts the game and what doesn't) and the ending.
 *
 * It starts its own dev server and uses the installed Google Chrome (set CHROME_PATH to use another
 * Chromium-based browser). Rooms run in parallel; a full run takes a few minutes.
 *
 * Usage:
 *   npm run rooms -- [options]
 *
 * Options:
 *   --rooms 1,4,9-13   rooms to check (default: all, plus the title screen, the loom's limit and the ending);
 *                      `title`, `loom` and `ending` check only those
 *   --jobs N           rooms checked at once (default 3)
 *   --shots DIR        also save screenshots of key moments
 *   --keep N|none      try a different quiet limit on past selves (dev `?keep=`; rooms with a loom keep theirs)
 *
 * Exits with 1 if any check fails.
 *
 * How the moves are written: positions are in tiles (40 px), y-up, the wraith's feet. Moves run inside
 * the game one step at a time (see "Driving the game"), so a busy machine can't change what happens.
 * Jumps are held like a player holds them: the game cuts a jump short when the key is released early.
 */
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const ROOM_COUNT = 29;
/** Thread lengths (frames) of rooms whose checks report the thread left. */
const ROOM_LOOPS = { 24: 12 * 60 };
const parseRooms = (text) =>
  text.split(',').flatMap((part) => {
    if (part === 'title' || part === 'save' || part === 'loom' || part === 'ending') return [part];
    if (part === 'gems') return GEM_GROUPS;
    if (part.startsWith('gem:')) return [part];
    const [a, b] = part.split('-').map(Number);
    return Array.from({ length: (b ?? a) - a + 1 }, (_, i) => a + i);
  });
const GEM_GROUPS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28].map((n) => `gem:${n}`);
const groups = option('rooms') ? parseRooms(option('rooms')) : ['title', 'save', ...Array.from({ length: ROOM_COUNT }, (_, i) => i + 1), ...GEM_GROUPS, 'loom', 'ending'];
const jobs = Number(option('jobs', 3));
const shotsDir = option('shots');
const keepParam = option('keep') ? `&keep=${option('keep')}` : '';
if (shotsDir) mkdirSync(shotsDir, { recursive: true });

/** How long a jump key is held: a full jump. */
const HOLD = 280;
/** In the mistake checks, the second loop starts this many frames behind the first: a player following their past self closely. */
const FOLLOW = 30;

// ── Driving the game ─────────────────────────────────────────────────────────
//
// Moves run inside the page, one game step at a time (through `gc.onStep`): keys are held for an exact
// number of steps, or until a condition on the game's state holds, checked every step. Timing keys from
// out here in milliseconds isn't reliable: on a busy machine the game drops time, and a jump held "280 ms"
// lands on different frames from run to run.

/** Steps (1/60 s) in `ms` milliseconds. */
const steps = (ms) => Math.round(ms / (1000 / 60));
/** A full, held jump. */
const J = steps(HOLD);

/** Installs the in-page driver: `__rc.state()` and `__rc.move(segments, release)`. */
async function installDriver(page) {
  await page.evaluate(async () => {
    const [{ echoRoom }, { character }, { map }, { input }, { gc }] = await Promise.all([
      import('/src/echo/echo.ts'),
      import('/src/character/character.ts'),
      import('/src/map/map.ts'),
      import('/src/input.ts'),
      import('/src/core/config.ts'),
    ]);
    const state = () => {
      const p = character.position();
      const r = echoRoom.state();
      const m = map.getMap();
      const ferry = m.solids.find((b) => b.w === 120 && b.h === 40 && !b.isStill);
      return {
        room: r.room + 1, frame: r.frame, echoes: r.echoes, keep: r.keep,
        x: +(p.x / 40).toFixed(2), y: +(p.y / 40).toFixed(2), dying: character.isDying(),
        ferry: ferry ? ferry.x / 40 : null,
        saws: m.hazards.filter((h) => h.type === 5).map((h) => +(h.y / 40).toFixed(2)),
        spark: m.hazards.some((h) => h.type === 3 && h.active),
        gates: m.solids.filter((b) => 'progress' in b).map((b) => +b.progress.toFixed(1)),
        switches: m.solids.filter((b) => 'on' in b).map((b) => b.on),
        lifts: m.solids.filter((b) => 'running' in b).map((b) => +(b.y / 40).toFixed(2)),
        gem: (() => {
          const g = m.hazards.find((h) => h.type === 8);
          return g ? (g.takenBy ?? 'there') : null;
        })(),
        vy: +character.snapshot().velocity.y.toFixed(2),
        airJumpUsed: character.snapshot().jump.done,
      };
    };
    const hold = (keys = '') => {
      input.left = keys.includes('left');
      input.right = keys.includes('right');
      input.jump = keys.includes('jump');
    };
    const move = (segments, release) =>
      new Promise((resolve) => {
        const s0 = state();
        const tests = segments.map((g) => (g.until ? new Function('s', 's0', `return (${g.until});`) : null));
        let i = 0, n = 0, stillFor = 0, lastY = null, over = false;
        const finish = (s, ended) => {
          if (over) return;
          over = true;
          gc.onStep = undefined;
          clearInterval(stalled);
          if (release) hold();
          resolve({ ...s, ended });
        };
        // If the game stops stepping, a passage has opened (leaving a room opens the next one's): end here,
        // and count it as done if that's what the last segment was waiting for.
        let lastStep = performance.now();
        const stalled = setInterval(() => {
          if (performance.now() - lastStep < 1000) return;
          const s = state();
          const last = i === segments.length - 1 && tests[i];
          finish(s, last && tests[i](s, s0) ? 'done' : 'stalled');
        }, 250);
        gc.onStep = () => {
          lastStep = performance.now();
          const s = state();
          stillFor = s.y === lastY ? stillFor + 1 : 0;
          lastY = s.y;
          s.stillFor = stillFor;
          while (i < segments.length) {
            const g = segments[i];
            if (s.dying && !g.whileDying) return finish(s, 'dying');
            const done = g.steps !== undefined ? n >= g.steps : tests[i](s, s0);
            if (!done && g.steps === undefined && n >= (g.max ?? 900)) return finish(s, 'timeout');
            if (!done) break;
            i++;
            n = 0;
          }
          if (i >= segments.length) return finish(s, 'done');
          hold(segments[i].hold);
          n++;
        };
      });
    /** Put the wraith on the left wall at x `wallX`, height `h`, clinging on the way down, its air jump unused. */
    const cling = (wallX, h) => {
      const snap = character.snapshot();
      snap.position.x = wallX * 40;
      snap.position.y = h * 40;
      snap.velocity.x = 0;
      snap.velocity.y = -1;
      Object.assign(snap.jump, { first: true, second: false, done: false });
      Object.assign(snap, { inAir: true, sinceGround: 99, sinceJumpPress: 99, jumpWasHeld: false, uncut: 0, takeoffY: NaN });
      character.restore(snap);
    };
    window.__rc = { state, move, cling };
  });
}

/** A condition: standing (not just passing through) on row `top`, between xMin and xMax. */
const standsOn = (top, xMin = -1e9, xMax = 1e9) => `(s.y === ${top} && s.x >= ${xMin} && s.x <= ${xMax} && s.stillFor >= 4)`;
/** A condition: settled somewhere (landed after a jump). */
const SETTLED = 's.stillFor >= 4';

function kit(page, results) {
  const st = () => page.evaluate(() => window.__rc.state());
  /** Run a list of segments: `{hold: 'right jump', steps: n}` or `{hold, until: 'condition on s (and s0)', max}`. Ends early if the wraith dies. */
  const move = (segments, { release = true } = {}) => page.evaluate(([g, r]) => window.__rc.move(g, r), [segments, release]);
  const sleep = (ms) => page.waitForTimeout(ms);
  /** Wait (no keys) until a condition holds. */
  const wait = (until, max = 900) => move([{ until, max }]);
  /** Polling from out here, for waits whose timing doesn't matter. */
  const until = async (cond, ms = 15000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const s = await st();
      if (cond(s)) return s;
      await sleep(30);
    }
    return st();
  };
  /** Wait this many frames of the loop (or until it loops). */
  const frames = (n) => wait(`s.frame >= s0.frame + ${n} || s.echoes !== s0.echoes`, n + 120);
  /** Wait until the loop's frame counter reaches `f`. */
  const atFrame = (f) => wait(`s.frame >= ${f}`, 3000);
  const walkTo = async (x, max = 600) => {
    const right = x > (await st()).x;
    return move([{ hold: right ? 'right' : 'left', until: right ? `s.x >= ${x}` : `s.x <= ${x}`, max }]);
  };
  /** Until time has looped once more (with the room's limit reached, the oldest fades instead of a new count). */
  const nextLoop = () => wait('s.echoes > s0.echoes || (s0.echoes === s0.keep && s.frame < s0.frame) || s.room !== s0.room', 1800);
  /** Hold right until the room changes (the exit) or the wraith dies. */
  const leave = (max = 540) => move([{ hold: 'right', until: 's.room !== s0.room', max }]);
  /** After a death or a probe: wait for the wraith to come back, then start the room over with R. */
  const fresh = async () => {
    await until((s) => !s.dying, 6000);
    await sleep(1200);
    await page.keyboard.press('KeyR');
    await sleep(400);
  };
  /** Reload the page on the same room. */
  const reload = async () => {
    await page.goto(page.url());
    await prepare(page, true);
  };
  /** Wait (clear of the plate) until every saw is up near `top` (its slot), then step right onto the plate. */
  const stepWhenSawsUp = (top) =>
    move([{ until: `s.saws.every((y) => y >= ${top - 0.6})`, max: 600 }, { hold: 'right', steps: 12 }]);
  /** Rooms 1–3: from a launch spot, double jump up and right onto a ledge whose top is row `stand`, starting at x0. */
  const climbLedge = async (launch, x0, stand) => {
    await walkTo(launch);
    return move([
      { hold: 'right jump', steps: 13 },
      { hold: 'right', steps: 3 },
      { hold: 'right jump', until: `s.y >= ${stand + 0.2}`, max: 90 },
      { hold: 'right', until: `s.x >= ${x0 + 0.3}`, max: 120 },
      { until: SETTLED, max: 180 },
    ]);
  };
  /** From the start, jump left over plate a onto the lift (resting on the floor, x 8–12). */
  const boardLift = () =>
    move([
      { hold: 'left', until: 's.x <= 14.3', max: 120 }, // from the start (x 15), clear of plate a (x 12–14)
      { hold: 'left jump', steps: J },
      { hold: 'left', until: 's.x <= 10.2', max: 120 },
      { until: SETTLED, max: 120 },
    ]);
  /** At the top of the lift: walk right onto the shelf, and keep going until `then`. */
  const liftToShelf = (then, max) => move([{ hold: 'right', until: then, max }]);
  /** Run toward `dir`, jump at x `launch`, double jump `gap` ms later, jump again once the spark is taken; land on row `top`. */
  const sparkClimb = (dir, launch, top, gap = 450) => {
    const key = dir > 0 ? 'right' : 'left';
    return move([
      { hold: key, until: dir > 0 ? `s.x >= ${launch}` : `s.x <= ${launch}`, max: 300 },
      { hold: `${key} jump`, steps: J },
      { hold: key, steps: steps(gap) - J },
      { hold: `${key} jump`, steps: J },
      { hold: key, until: '!s.spark', max: 72 },
      { hold: key, steps: 2 }, // let go of jump: the game only jumps on a fresh press
      { hold: `${key} jump`, steps: J },
      { hold: key, until: `${standsOn(top)} || (s.y <= 1.02 && ${SETTLED})`, max: 300 },
    ]);
  };
  const shot = async (name) => {
    if (shotsDir) await page.screenshot({ path: `${shotsDir}/${name}.png` });
  };
  const check = (name, ok, detail) => results.push({ name, ok: !!ok, detail });
  return { page, st, move, sleep, wait, until, frames, atFrame, walkTo, nextLoop, leave, fresh, reload, stepWhenSawsUp, climbLedge, boardLift, liftToShelf, sparkClimb, shot, check };
}

/** After loading a room: dismiss its opening passage, if any, and install the driver. */
async function prepare(page, inRoom) {
  await page.waitForFunction(() => document.querySelector('canvas'));
  await page.waitForTimeout(700);
  if (inRoom && (await page.$('.quote-overlay.visible'))) {
    await page.waitForSelector('.quote-overlay.ready', { timeout: 8000 }).catch(() => {});
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
  }
  await installDriver(page);
}

/** Open a fresh page on room `n` (or the title screen), ready to play. */
async function openRoom(context, url, n) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(n === 'title' ? url : `${url}?room=${n}${keepParam}`);
  await prepare(page, n !== 'title');
  return { page, errors };
}

// ── The checks ───────────────────────────────────────────────────────────────

const ROOMS = {
  1: { name: 'Waking', async run(t) {
    await t.climbLedge(6.5, 8, 2);
    await t.climbLedge(12.6, 14, 4);
    const s = await t.climbLedge(16.9, 21, 8);
    t.check('the steps and the double jump reach the high ledge', s.y === 8, s);
    await t.shot('room-01');
    const out = await t.leave();
    t.check('solved', out.room === 2, out);
  } },

  2: { name: 'Thread', async run(t) {
    await t.climbLedge(4.4, 6, 5);
    await t.climbLedge(8.9, 12, 8);
    await t.climbLedge(14.9, 18, 11);
    const s = await t.climbLedge(20.9, 24, 14);
    t.check('the pillars reach the top before the thread runs out', s.y === 14 && s.echoes === 0, s);
    const out = await t.leave();
    t.check('solved', out.room === 3, out);
  } },

  3: { name: 'Again', async run(t) {
    await t.walkTo(5);
    await t.move([{ steps: 30 }]);
    await t.walkTo(3);
    const looped = await t.wait('s.echoes >= 1', 720);
    t.check('time loops back and a past self appears', looped.echoes === 1, looped);
    await t.frames(70);
    await t.shot('room-03');
    await t.climbLedge(4.5, 7, 3);
    await t.climbLedge(10.5, 14, 5);
    const out = await t.leave();
    t.check('solved: the door fell once time had looped', out.room === 4, out);
  } },

  4: { name: 'One', async run(t) {
    let s = await t.leave(300);
    t.check('alone, the door stays shut', s.room === 4, s);
    await t.fresh();
    await t.walkTo(6.3);
    await t.nextLoop();
    await t.frames(90); // stop and watch your first past self for a moment
    await t.shot('room-04');
    s = await t.leave();
    t.check('solved: a past self holds the plate (even after pausing to watch it)', s.room === 5, s);
  } },

  5: { name: 'Two', async run(t) {
    await t.walkTo(6.2);
    await t.nextLoop();
    await t.walkTo(4.3);
    let s = await t.move([
      { hold: 'jump', steps: 12 },
      { steps: 4 },
      { hold: 'jump', until: 's.y >= 6.3', max: 90 },
      { hold: 'left', until: 's.x <= 2.2 && s.y >= 5.9', max: 120 },
      { until: SETTLED, max: 120 },
    ]);
    t.check('the wall shelf (plate b) is reachable', s.y === 6, s);
    await t.nextLoop();
    await t.frames(90);
    s = await t.leave();
    t.check('solved: two past selves hold both plates', s.room === 6, s);
  } },

  6: { name: 'Timing', async run(t) {
    await t.walkTo(4.2);
    await t.frames(200);
    await t.walkTo(8);
    await t.nextLoop();
    let s = await t.walkTo(15, 300);
    t.check('through door 1 while the past self holds the plate', s.x >= 15, s);
    await t.frames(156);
    s = await t.leave();
    t.check('solved: the past self steps off and door 2 opens', s.room === 7, s);
  } },

  7: { name: 'Relay', async run(t) {
    await t.walkTo(4.2);
    await t.nextLoop();
    await t.frames(24);
    await t.walkTo(16.2);
    await t.nextLoop();
    await t.frames(18);
    await t.shot('room-07');
    const s = await t.leave();
    t.check('solved in three loops: one past self opens the way for the other', s.room === 8, s);
  } },

  8: { name: 'Errands', async run(t) {
    await t.walkTo(4.2);
    await t.frames(175);
    await t.walkTo(7.2);
    await t.nextLoop();
    let s = await t.walkTo(16, 300);
    t.check('into the chamber: a held, b free', s.x >= 16, s);
    await t.frames(90);
    s = await t.leave();
    t.check('solved: one past self holds a, then crosses to b', s.room === 9, s);
    // Cautious: the past self waits 8 s on a before crossing to b.
    await t.reload();
    await t.walkTo(4.2);
    await t.frames(480);
    await t.walkTo(7.2);
    await t.nextLoop();
    await t.walkTo(16, 300);
    const opened = await t.atFrame(8.5 * 60);
    s = await t.leave();
    t.check('cautious version (past self waits 8 s on a) still gets out', s.room === 9, { ...s, threadLeftWhenSettingOff: +((13 * 60 - opened.frame) / 60).toFixed(1) });
  } },

  9: { name: 'Ferry', async run(t) {
    // Shortcut: from the bank's edge straight to the perch, with full (held) jumps.
    let reached = null;
    for (const takeoff of [2.6, 3.2]) {
      for (const gap of [400, 550]) {
        const s = await t.move([
          { hold: 'right', until: `s.x >= ${takeoff}`, max: 300 },
          { hold: 'right jump', steps: J },
          { hold: 'right', steps: steps(gap) - J },
          { hold: 'right jump', steps: J + 1 },
          { hold: 'right', until: standsOn(8, 13.2, 16.9), max: 180 },
        ]);
        if (s.ended === 'done') reached = { takeoff, gap, ...s };
        await t.fresh();
      }
    }
    t.check('the perch is out of reach from the bank, even with full jumps', !reached, reached ?? undefined);
    const board = async () => {
      await t.walkTo(3.0);
      await t.wait('s.ferry <= 4.1', 600);
      return t.walkTo(4.7);
    };
    await board();
    await t.wait('s.x >= 11.0', 540);
    let s = await t.move([
      { hold: 'right jump', steps: 7 },
      { hold: 'right', steps: 8 },
      { hold: 'right jump', steps: 9 },
      { hold: 'right', until: 's.x >= 14.3', max: 180 },
      { until: SETTLED, max: 180 },
    ]);
    t.check('loop 1: from the ferry up onto the perch', s.y === 8, s);
    await t.nextLoop();
    await board();
    await t.wait('s.ferry >= 18.6', 600);
    s = await t.leave();
    t.check('solved: ride across while the past self holds the plate', s.room === 10, s);
  } },

  10: { name: 'Lift', async run(t) {
    await wallClimbProbe(t, 12, 12);
    await liftJumpProbe(t, 12);
    await t.walkTo(12.2);
    await t.nextLoop();
    await t.boardLift();
    await t.wait('s.y >= 11.9', 600);
    await t.shot('room-10');
    const s = await t.liftToShelf('s.room !== s0.room', 480);
    t.check('solved: ride the lift a past self drives', s.room === 11, s);
  } },

  11: { name: 'Stillness', async run(t) {
    let s = await t.leave(300);
    t.check('alone, running the tunnel kills you', s.dying, s);
    await t.fresh();
    await t.walkTo(2.9); // clear of the plate (x 4)
    await t.stepWhenSawsUp(5);
    s = await t.frames(18);
    t.check('the plate stops the saws up in their slots', s.saws.every((y) => y >= 4.4), s.saws);
    await t.shot('room-11');
    await t.nextLoop();
    await t.frames(72);
    s = await t.leave();
    t.check('solved: walk the tunnel while a past self holds the saws', s.room === 12, s);
  } },

  12: { name: 'Both Hands', async run(t) {
    await wallClimbProbe(t, 10, 12);
    await liftJumpProbe(t, 10);
    // Two past selves: one stops the saws, one drives the lift.
    await t.walkTo(15.9); // clear of plate b (x 17)
    await t.stepWhenSawsUp(14);
    await t.nextLoop();
    await t.walkTo(12.2);
    await t.nextLoop();
    await t.boardLift();
    await t.wait('s.y >= 9.9', 600);
    let s = await t.liftToShelf('s.room !== s0.room', 480);
    t.check('solved with two past selves', s.room === 13, s);
    // Cautious, with one past self: hold the lift plate 6 s, then walk to b and wait for the saws.
    await t.reload();
    await t.walkTo(12.2);
    await t.frames(360);
    await t.walkTo(15.9); // clear of plate b (x 17)
    s = await t.stepWhenSawsUp(14);
    const stopped = s.frame;
    t.check('cautious: the past self stops the saws', s.saws.every((y) => y >= 13.4), s);
    await t.nextLoop();
    s = await t.boardLift();
    t.check('cautious: on the lift', s.y === 2 && s.x >= 8 && s.x <= 11, s);
    s = await t.wait('s.y >= 9.9', 600);
    t.check('cautious: the lift reaches the top', s.y >= 9.9, s);
    s = await t.liftToShelf(standsOn(10, 12.5, 31), 240);
    t.check('cautious: across to the shelf', s.ended === 'done', s);
    const setOff = await t.atFrame(stopped + 30);
    s = await t.leave(720);
    t.check('cautious version with one past self still gets out', s.room === 13, { ...s, stopped, setOffFrame: setOff.frame, threadLeftWhenSettingOff: +((18 * 60 - setOff.frame) / 60).toFixed(1) });
  } },

  13: { name: 'Crossing', async run(t) {
    const ride = async () => {
      await t.walkTo(6.0);
      await t.wait('s.ferry <= 7.1', 600);
      await t.walkTo(8.6); // to the front of the ferry
      const s = await t.wait('s.ferry >= 18.9', 600);
      return s.dying ? s : t.leave(300);
    };
    let s = await ride();
    t.check('alone, the ferry carries you into the saws', s.dying, s);
    await t.fresh();
    await t.walkTo(2.9); // clear of the plate (x 4)
    await t.stepWhenSawsUp(7);
    await t.nextLoop();
    s = await ride();
    t.check('solved: ride through while a past self holds the saws', s.room === 14, s);
  } },

  14: { name: 'Crumble', async run(t) {
    const go = (await t.st()).frame;
    await t.walkTo(23, 360);
    await t.nextLoop();
    await t.atFrame(go + FOLLOW);
    let s = await t.leave(360);
    t.check('mistake: cross first, and next loop your past self breaks the bridge ahead of you', s.dying, s);
    await t.fresh();
    await t.walkTo(4.2);
    await t.nextLoop();
    s = await t.leave();
    t.check('solved: hold the plate, then cross', s.room === 15, s);
  } },

  15: { name: 'Spark', async run(t) {
    const go = (await t.st()).frame;
    await t.walkTo(11);
    let s = await t.sparkClimb(1, 14, 10);
    t.check('the spark climb reaches the ledge', s.y === 10, s);
    await t.nextLoop();
    await t.atFrame(go + FOLLOW);
    await t.walkTo(11);
    s = await t.sparkClimb(1, 14, 10);
    t.check('mistake: climb first, and next loop your past self takes the spark', s.y !== 10, s);
    t.check('the ledge is out of reach without the spark', s.y !== 10, s);
    await t.fresh();
    await t.walkTo(6.2);
    await t.nextLoop();
    await t.walkTo(11);
    await t.sparkClimb(1, 14, 10);
    s = await t.leave();
    t.check('solved: hold the plate, then climb', s.room === 16, s);
  } },

  16: { name: 'After You', async run(t) {
    const go = (await t.st()).frame;
    await t.walkTo(23.2);
    await t.nextLoop();
    await t.atFrame(go + FOLLOW);
    let s = await t.leave(360);
    t.check('mistake: a past self who crossed straight away breaks the bridge ahead of you', s.dying, s);
    await t.fresh();
    await t.frames(240);
    await t.walkTo(23.2);
    const arrived = (await t.st()).frame;
    await t.nextLoop();
    s = await t.walkTo(25.6);
    t.check('you cross first, ahead of the past self', s.y === 5 && s.x > 25, s);
    await t.shot('room-16');
    await t.atFrame(arrived + 20);
    s = await t.leave(360);
    t.check('solved: the past self crosses late and holds the plate', s.room === 17, s);
  } },

  17: { name: 'Patience', async run(t) {
    const go = (await t.st()).frame;
    await t.walkTo(11);
    let s = await t.sparkClimb(1, 14, 10);
    t.check('the spark climb reaches the exit ledge', s.y === 10 && s.x > 20, s);
    await t.nextLoop();
    await t.atFrame(go + FOLLOW);
    await t.walkTo(11);
    s = await t.sparkClimb(1, 14, 10);
    t.check('mistake: a past self who took the spark first leaves none for you', s.y !== 10, s);
    await t.fresh();
    await t.frames(240);
    await t.walkTo(24);
    s = await t.sparkClimb(-1, 20.5, 10);
    await t.walkTo(11.6);
    const onPlate = (await t.st()).frame;
    t.check('loop 1: a late climb to the perch and its plate', s.y === 10 && s.x < 14, s);
    await t.nextLoop();
    await t.walkTo(11);
    s = await t.sparkClimb(1, 14, 10);
    t.check('loop 2: an early climb to the exit ledge', s.y === 10 && s.x > 20, s);
    await t.walkTo(24.5);
    await t.atFrame(onPlate + 20);
    s = await t.leave(360);
    t.check('solved', s.room === 18, s);
  } },

  18: { name: 'Last Step', async run(t) {
    const go = (await t.st()).frame;
    await t.walkTo(17.2);
    await t.nextLoop();
    await t.atFrame(go + FOLLOW);
    let s = await t.leave(300);
    t.check('mistake: crossing behind a past self who crossed first', s.dying, s);
    await t.fresh();
    await t.frames(240);
    await t.walkTo(17.2);
    const onPlate = (await t.st()).frame;
    await t.nextLoop();
    await t.walkTo(16.2);
    s = await t.sparkClimb(1, 19, 14);
    t.check('cross first, then the spark climb to the exit ledge', s.y === 14, s);
    await t.walkTo(27);
    await t.atFrame(onPlate + 20);
    s = await t.leave(360);
    t.check('solved', s.room === 19, s);
    const row = await t.page.evaluate(async () => {
      const { journey } = await import('/src/weave/journey.ts');
      const r = journey.threads().find((x) => x.room === 17);
      return r && { passes: r.segments.length, knots: r.knots.length };
    });
    t.check('the tapestry row for this room is the two loops that solved it, and the mistake is a knot', row?.passes === 2 && row.knots >= 1, row);
  } },

  19: { name: 'Footing', async run(t) {
    // From the start (x 5): right through door 1 onto the bridge, over the gap (x 13–14), to x `to`.
    const cross = (to, max = 300) =>
      t.move([
        { hold: 'right', until: 's.x >= 11.4 || s.dying', max: 200 },
        { hold: 'right jump', steps: J },
        { hold: 'right', until: `s.x >= ${to} || s.dying`, max },
      ]);
    // Back onto the plate (x 2–4) at loop frame `f`.
    const plateAt = async (f) => {
      await t.atFrame(f);
      return t.walkTo(2.9);
    };
    let s = await cross(20.5);
    await t.frames(40);
    s = await t.st();
    t.check('alone, door 2 is shut, and waiting at it the bridge falls from under you', s.dying, s);
    await t.fresh();
    s = await plateAt(1);
    s = await t.frames(20);
    t.check('step on the plate yourself: door 1 shuts', s.gates[0] === 0 && s.gates[1] === 1, s);
    await t.fresh();
    await plateAt(240);
    await t.nextLoop();
    s = await cross(25, 300);
    t.check('a past self that steps on too late: you reach door 2 early, and fall', s.dying && s.x < 21, s);
    await t.fresh();
    // A loop standing still at the start first, so the next begins exactly when the driver is ready.
    await t.nextLoop();
    await t.walkTo(2.9);
    await t.nextLoop();
    s = await cross(25);
    t.check('a past self that steps straight back on: door 1 shuts before you reach it', s.x < 8.5 && !s.dying, s);
    await t.fresh();
    await plateAt(75);
    await t.nextLoop();
    s = await cross(26.6);
    t.check('a past self that steps on once you\'re through door 1: door 2 opens as you reach it, and you\'re across', s.x >= 26.6 && s.y === 3 && !s.dying, s);
    await t.shot('room-19');
    s = await t.leave();
    t.check('solved: keep moving', s.room === 20, s);
  } },

  20: { name: 'Weight', async run(t) {
    let s = await t.leave(300);
    t.check('alone, the door stays shut', s.room === 20, s);
    await t.fresh();
    await t.walkTo(7);
    let alone = await t.frames(20);
    t.check('alone on the heavy plate, it doesn\'t hold: the door stays shut', alone.gates[0] === 0, alone);
    await t.nextLoop();
    await t.walkTo(7.4);
    s = await t.frames(20);
    t.check('you and your past self on it together: it holds, the door opens', s.gates[0] === 1, s);
    await t.shot('room-20');
    s = await t.leave(300);
    t.check('step off and it lets go: the door shuts before you reach it', s.room === 20 && !s.dying, s);
    await t.fresh();
    await t.walkTo(7);
    await t.nextLoop();
    await t.walkTo(7.4);
    await t.nextLoop();
    s = await t.leave();
    t.check('solved: two past selves hold it while you leave', s.room === 21, s);
  } },

  21: { name: 'Three', async run(t) {
    // Up onto the wall shelf (the heavy plate): from just right of it, jump, then drift left onto it.
    const shelf = async () => {
      await t.walkTo(5.6);
      return t.move([
        { hold: 'jump', steps: 12 },
        { steps: 4 },
        { hold: 'jump', until: 's.y >= 6.3', max: 90 },
        { hold: 'left', until: 's.x <= 2.4 && s.y >= 5.9', max: 120 },
        { until: SETTLED, max: 120 },
      ]);
    };
    let s = await shelf();
    t.check('the wall shelf (the heavy plate) is reachable', s.y === 6, s);
    await t.nextLoop();
    s = await t.walkTo(14, 240);
    t.check('one past self on the heavy plate isn\'t enough: door 1 stays shut', s.x < 12 && s.gates[0] === 0, s);
    await t.fresh();
    await shelf();
    await t.nextLoop();
    s = await shelf();
    s = await t.frames(20);
    t.check('two on the shelf: door 1 opens', s.gates[0] === 1, s);
    await t.nextLoop();
    s = await t.walkTo(16.6);
    t.check('a third past self goes through door 1 to plate b', s.x >= 16.6, s);
    await t.nextLoop();
    await t.shot('room-21');
    s = await t.leave();
    t.check('solved: three past selves at once', s.room === 22, s);
  } },

  22: { name: 'Switch', async run(t) {
    let s = await t.walkTo(9);
    t.check('walking over the switch flips it on', s.switches[0] === true, s);
    s = await t.walkTo(5);
    t.check('walking back over it flips it off again', s.switches[0] === false, s);
    s = await t.leave(300);
    t.check('alone, door 1 stays shut', s.room === 22, s);
    await t.fresh();
    await t.walkTo(10.6);
    await t.nextLoop();
    s = await t.walkTo(9);
    t.check('your past self flips it on, and walking over it yourself flips it back off', s.switches[0] === false, s);
    s = await t.leave(300);
    t.check('...so the exit stays shut', s.room === 22, s);
    await t.fresh();
    await t.walkTo(10.6);
    await t.nextLoop();
    s = await t.walkTo(4.6);
    s = await t.move([{ hold: 'right jump', steps: J }, { hold: 'right', until: 's.x >= 9 && s.stillFor === 0', max: 120 }]);
    t.check('jumping over the switch leaves it as it is (on)', s.switches[0] === true && s.x >= 9, s);
    await t.shot('room-22');
    s = await t.leave();
    t.check('solved', s.room === 23, s);
  } },

  23: { name: 'Even', async run(t) {
    await t.walkTo(6.4);
    let s = await t.move([{ hold: 'right jump', until: 's.x >= 11', max: 200 }]);
    t.check('the switch is in a low tunnel: even jumping inside it, you can\'t clear it', s.switches[0] === true && s.x >= 11, s);
    await t.fresh();
    await t.walkTo(14.6);
    await t.nextLoop();
    s = await t.leave(300);
    t.check('you and one past self through the tunnel: two crossings, the switch is off and the exit shut', s.room === 23 && s.switches[0] === false, s);
    await t.fresh();
    await t.walkTo(14.6);
    await t.nextLoop();
    await t.walkTo(12.4);
    await t.nextLoop();
    await t.shot('room-23');
    s = await t.leave();
    t.check('solved: a third body through the tunnel makes it odd, and the switch stays on', s.room === 24, s);
  } },

  24: { name: 'One Thread', async run(t) {
    let s = await t.st();
    t.check('the loom holds one: one peg', s.keep === 1, s);
    await t.walkTo(10.4);
    s = await t.move([
      { hold: 'right', until: 's.x >= 11', max: 60 },
      { hold: 'right jump', steps: J },
      { hold: 'right', steps: 2 },
      { hold: 'right jump', steps: J },
      { hold: 'right', until: 's.x >= 23', max: 200 },
    ]);
    t.check('the spikes are too long to jump, even with the double jump', s.dying, s);
    await t.fresh();
    await t.walkTo(9.6);
    await t.nextLoop();
    await t.walkTo(1.6);
    await t.nextLoop();
    s = await t.walkTo(10.8);
    s = await t.frames(60);
    t.check('one past self on each plate: the first unravels, so the spikes stay up', s.echoes === 1 && s.gates[0] === 0, s);
    await t.fresh();
    await t.walkTo(9.6);
    await t.frames(180);
    await t.walkTo(1.6);
    await t.nextLoop();
    await t.walkTo(11);
    await t.wait('s.gates[0] === 1', 400);
    s = await t.walkTo(23.5, 300);
    t.check('your past self holds a: you cross the spikes', s.x >= 23.5 && !s.dying, s);
    s = await t.wait('s.gates[1] === 1', 400);
    const left = +((ROOM_LOOPS[24] - s.frame) / 60).toFixed(1);
    t.check('then it walks back to b, and the exit door opens', s.gates[1] === 1, { ...s, threadLeftWhenSettingOff: left });
    await t.shot('room-24');
    s = await t.leave();
    t.check('solved: one past self, two jobs in order', s.room === 25, s);
  } },

  25: { name: 'Many', async run(t) {
    // From the start (x 3): onto the resting lift (x 8–12, one tile up).
    const board = () =>
      t.move([
        { hold: 'right', until: 's.x >= 6', max: 120 },
        { hold: 'right jump', steps: J },
        { hold: 'right', until: 's.x >= 8.4', max: 60 },
        { until: SETTLED, max: 120 },
      ]);
    // Over the lift and on through the tunnel, to x `to`.
    const go = (to) =>
      t.move([
        { hold: 'right', until: 's.x >= 6', max: 120 },
        { hold: 'right jump', steps: J },
        { hold: 'right', until: `s.x >= ${to}`, max: 400 },
      ]);
    let s = await board();
    t.check('the lift can be boarded from the start', s.y === 2 && s.x >= 8, s);
    await t.page.keyboard.press('KeyR');
    await t.sleep(300);
    await wallClimbProbe(t, 12, 12);
    await liftJumpProbe(t, 12, board);
    await go(23.6);
    s = await t.frames(30);
    await t.nextLoop();
    await go(24.6);
    await t.nextLoop();
    await board();
    s = await t.wait('s.y >= 11.9', 700);
    t.check('two past selves on the heavy plate run the lift', s.y >= 11.9, s);
    s = await t.liftToShelf('s.x >= 25.5 || s.room !== s0.room', 300);
    s = await t.frames(30);
    t.check('but they both crossed the switch: it\'s off, and the door on the shelf is shut', s.switches[0] === false && s.room === 25 && s.x < 26, s);
    await t.fresh();
    await go(23.6);
    await t.nextLoop();
    await go(24.6);
    await t.nextLoop();
    s = await go(20);
    t.check('a third past self walks through the tunnel and stays', s.x >= 20 && s.switches[0] === true, s);
    await t.nextLoop();
    await board();
    s = await t.wait('s.y >= 11.9', 700);
    const left = +((18 * 60 - s.frame) / 60).toFixed(1);
    t.check('the lift reaches the shelf in good time', s.y >= 11.9, { ...s, threadLeftWhenSettingOff: left });
    await t.shot('room-25');
    s = await t.liftToShelf('s.room !== s0.room', 480);
    t.check('solved: two past selves hold the heavy plate, a third leaves the switch on, you ride the lift', s.room === 26, s);
  } },

  26: { name: 'Loosening', async run(t) {
    // Through door 1 and up onto the near bank (two tiles up), to x `to` on it.
    const toBank = (to) =>
      t.move([
        { hold: 'right', until: 's.x >= 7.9', max: 200 },
        { hold: 'right jump', steps: J },
        { hold: 'right', until: `s.x >= ${to}`, max: 120 },
        { until: SETTLED, max: 120 },
      ]);
    // From the bank's edge, wait for the ferry, ride it over, and walk on to x `to`.
    const cross = async (to) => {
      await t.wait('s.ferry !== null && s.ferry <= 13.05', 900);
      await t.walkTo(14.3);
      await t.wait('s.ferry >= 19.95', 600);
      return t.walkTo(to, 300);
    };
    let s = await t.st();
    t.check('the loom holds three: three pegs', s.keep === 3, s);
    // The pit is too far to jump, from the near bank's edge.
    await t.walkTo(4.6);
    await t.nextLoop();
    await toBank(11.8);
    s = await t.move([
      { hold: 'right jump', steps: J },
      { hold: 'right', steps: 4 },
      { hold: 'right jump', steps: J },
      { hold: 'right', until: 's.x >= 23 || s.dying', max: 200 },
    ]);
    t.check('the spike pit is too wide to jump', s.dying, s);
    await t.fresh();
    await t.walkTo(4.6);
    await t.nextLoop();
    s = await toBank(9.4);
    t.check('a second past self holds plate c on the near bank', s.y === 3 && s.x >= 9.2, s);
    await t.nextLoop();
    await toBank(11.9);
    s = await cross(25.6);
    t.check('a third rides the ferry over and holds plate b', s.x >= 25.6 && s.y === 3, s);
    await t.nextLoop();
    await toBank(11.9);
    s = await cross(26.5);
    const left = +((20 * 60 - s.frame) / 60).toFixed(1);
    t.check('you ride across with time to spare', s.x >= 26.5, { ...s, threadLeftWhenSettingOff: left });
    await t.shot('room-26');
    s = await t.leave();
    t.check('solved: three past selves, one job each', s.room === 27, s);
  } },

  27: { name: 'Two Left', async run(t) {
    // The lift starts at the top and rests at the bottom from about frame 200 to 260: board it then, ride up,
    // and walk along the shelf to x `to`.
    const rideUp = async (to) => {
      await t.atFrame(205);
      await t.boardLift();
      await t.wait('s.y >= 11.9', 400);
      return t.liftToShelf(`s.x >= ${to}`, 300);
    };
    let s = await t.st();
    t.check('the loom holds two: two pegs', s.keep === 2, s);
    await wallClimbProbe(t, 12, 12);
    s = await rideUp(22.6);
    t.check('the lift (running by itself) carries you up to the heavy plate', s.y === 12 && s.x >= 22.6, s);
    await t.nextLoop();
    s = await rideUp(23.8);
    s = await t.frames(20);
    t.check('two on the heavy plate: the exit door opens', s.gates[0] === 1, s);
    await t.nextLoop();
    s = await rideUp(25.5);
    const left = +((20 * 60 - s.frame) / 60).toFixed(1);
    t.check('you reach the open door with time to spare', s.gates[0] === 1, { ...s, threadLeftWhenSettingOff: left });
    await t.shot('room-27');
    s = await t.leave();
    t.check('solved: two past selves, as many as the loom holds', s.room === 28, s);
  } },

  28: { name: 'Last Echo', async run(t) {
    let s = await t.st();
    t.check('the loom holds one: one peg', s.keep === 1, s);
    s = await t.leave(400);
    t.check('alone, the door at the far end stays shut', s.room === 28 && s.gates[0] === 0, s);
    await t.fresh();
    await t.walkTo(3.9);
    await t.nextLoop();
    // Over the low step (x 14–18) and on to the door.
    await t.move([
      { hold: 'right', until: 's.x >= 12.6', max: 200 },
      { hold: 'right jump', steps: J },
      { hold: 'right', until: 's.x >= 19', max: 120 },
    ]);
    s = await t.walkTo(27.5, 400);
    const left = +((20 * 60 - s.frame) / 60).toFixed(1);
    t.check('one past self holds the plate: the door opens', s.gates[0] === 1, { ...s, threadLeftWhenSettingOff: left });
    await t.shot('room-28');
    s = await t.leave();
    t.check('solved: the last time you need your past', s.room === 29, s);
    const h = await homecoming(t);
    t.check('in the last room, the past self you just left stands where it held the plate', h.recorded === 1, h);
  } },

  29: { name: 'Release', async run(t) {
    let s = await t.move([{ steps: 150 }]);
    let h = await homecoming(t);
    t.check('no thread: time doesn\'t run, and no past selves of its own', s.frame === 0 && s.echoes === 0, s);
    t.check('standing still at the start, no one comes yet', h.waiting > 20 && h.coming === 0 && h.home === 0, h);
    await t.move([{ hold: 'right', until: 's.x >= 9', max: 300 }]);
    h = await homecoming(t);
    t.check('walking on, the earliest rooms\' past selves come first', h.coming + h.home > 0 && h.waiting > 0, h);
    const start = Date.now();
    s = await t.move([
      { hold: 'right', until: 's.x >= 12.6', max: 300 },
      { hold: 'right jump', steps: J },
      { hold: 'right', until: 's.x >= 29.4', max: 400 },
    ]);
    h = await homecoming(t);
    t.check('by the exit, every past self has appeared and is on its way or home', h.waiting === 0 && h.home > 0, { ...h, walkMs: Date.now() - start });
    await t.shot('room-29-walk');
    await t.move([{ steps: 200 }]);
    h = await homecoming(t);
    t.check('a moment later, all of them are home', h.waiting === 0 && h.coming === 0, h);
    s = await t.leave();
    t.check('the exit opens the ending', s.room === ROOM_COUNT + 1, s);
  } },
};

/** How many beads room `n` (1-based) has in the journey so far. */
const beads = (t, n) =>
  t.page.evaluate(async (n) => {
    const { journey } = await import('/src/weave/journey.ts');
    return journey.threads().find((x) => x.room === n - 1)?.marks.filter((m) => m.kind === 'gem').length ?? 0;
  }, n);

/** Leave room `n` (already heading for the exit), and check its gem was woven in as a bead. */
async function leaveWithGem(t, n, what) {
  const s = await t.leave();
  const b = await beads(t, n);
  t.check(`${what}, and leaving with it weaves a bead into the room's row`, s.room === n + 1 && b === 1, { ...s, beads: b });
}

/** Each gem: the obvious route doesn't take it, the intended way does, and leaving with it weaves a bead. */
const GEMS = {
  1: async (t) => {
    await t.climbLedge(6.5, 8, 2);
    await t.climbLedge(12.6, 14, 4);
    let s = await t.climbLedge(16.9, 21, 8);
    t.check('the climb up the steps passes under the gem', s.y === 8 && s.gem === 'there', s);
    await t.page.keyboard.press('KeyR');
    await t.sleep(400);
    await t.climbLedge(6.5, 8, 2);
    await t.climbLedge(12.6, 14, 4);
    await t.walkTo(14.9);
    await t.move([{ until: SETTLED, max: 60 }]);
    s = await t.move([{ hold: 'jump', steps: J }, { until: SETTLED, max: 120 }]);
    t.check('a plain jump from the middle block falls short of it', s.gem === 'there', s);
    s = await t.move([{ hold: 'jump', steps: J }, { steps: 8 }, { hold: 'jump', steps: J }, { until: SETTLED, max: 160 }]);
    t.check('the double jump takes it', s.gem === 'you' && s.y === 4, s);
    await t.shot('gem-1');
    await t.climbLedge(16.9, 21, 8);
    await leaveWithGem(t, 1, 'you climb on with it');
  },

  2: async (t) => {
    await t.climbLedge(4.4, 6, 5);
    await t.climbLedge(8.9, 12, 8);
    await t.climbLedge(14.9, 18, 11);
    let s = await t.climbLedge(20.9, 24, 14);
    t.check('the climb up the pillars passes under the gem', s.y === 14 && s.gem === 'there', s);
    await t.page.keyboard.press('KeyR');
    await t.sleep(400);
    await t.climbLedge(4.4, 6, 5);
    await t.climbLedge(8.9, 12, 8);
    await t.walkTo(14.6);
    s = await t.move([
      { hold: 'jump', steps: J },
      { steps: 8 },
      { hold: 'jump', steps: J },
      { hold: 'right', steps: 25 },
      { hold: 'right', until: `(s.y === 11 && ${SETTLED}) || s.y < 8`, max: 200 },
    ]);
    t.check('a full double jump straight up from the edge of the second pillar takes it, drifting right onto the third', s.gem === 'you' && s.y === 11, s);
    await t.shot('gem-2');
    await t.climbLedge(20.9, 24, 14);
    await leaveWithGem(t, 2, 'you keep it to the top');
  },

  3: async (t) => {
    const over = async () => {
      await t.climbLedge(4.5, 7, 3);
      return t.climbLedge(10.5, 14, 5);
    };
    await t.page.keyboard.press('KeyR');
    await t.sleep(300);
    let s = await over();
    t.check('in your first loop, walking over the steps takes it (but the door is still shut)', s.gem === 'you', s);
    await t.nextLoop();
    await t.move([{ steps: 60 }]);
    s = await over();
    t.check('...so in the next loop your past self gets there first, and takes it', s.gem === 'past', s);
    await t.fresh();
    await t.nextLoop();
    s = await over();
    t.check('a first loop spent elsewhere: you take it', s.gem === 'you', s);
    await t.shot('gem-3');
    await leaveWithGem(t, 3, 'the door has fallen');
  },

  4: async (t) => {
    await t.walkTo(6.6);
    await t.nextLoop();
    await t.move([{ steps: 60 }]);
    let s = await t.walkTo(22, 300);
    t.check('a past self that goes straight to the plate takes the gem first', s.gem === 'past', s);
    await t.fresh();
    await t.atFrame(100);
    await t.walkTo(6.6);
    await t.nextLoop();
    s = await t.walkTo(9);
    t.check('a past self that waits a little: you take the gem on the way past', s.gem === 'you', s);
    await t.shot('gem-4');
    await t.walkTo(22, 300);
    await t.wait('s.gates[0] === 1', 300);
    await leaveWithGem(t, 4, 'it still steps on in time to open the door');
  },

  5: async (t) => {
    const toShelf = () =>
      t.move([
        { hold: 'jump', steps: 12 },
        { steps: 4 },
        { hold: 'jump', until: 's.y >= 6.3', max: 90 },
        { hold: 'left', until: 's.x <= 2.2 && s.y >= 5.9', max: 120 },
        { until: SETTLED, max: 120 },
      ]);
    let best = 0;
    for (const gap of [10, 16, 22, 30]) {
      await t.walkTo(5);
      const top = await t.page.evaluate(async ([gap, J]) => {
        let top = 0;
        const watch = setInterval(() => (top = Math.max(top, window.__rc.state().y)), 4);
        await window.__rc.move([{ hold: 'jump', steps: J }, { steps: gap - J }, { hold: 'jump', steps: J }, { until: 's.stillFor >= 4', max: 240 }], true);
        clearInterval(watch);
        return top;
      }, [gap, J]);
      best = Math.max(best, top);
    }
    let s = await t.st();
    t.check(`from the floor, a double jump can't reach it (feet reach row ${best.toFixed(2)})`, s.gem === 'there', s);
    await t.page.keyboard.press('KeyR');
    await t.sleep(400);
    await t.walkTo(6.2);
    await t.nextLoop();
    await t.walkTo(4.3);
    await toShelf();
    await t.nextLoop();
    await t.walkTo(4.3);
    await toShelf();
    s = await t.move([{ hold: 'right', until: 's.x >= 2.6', max: 40 }, { hold: 'right jump', steps: J }, { hold: 'right', until: `s.y <= 1.02 && ${SETTLED}`, max: 160 }]);
    t.check('with both plates held by past selves: up onto the shelf, and a hop off it to the right takes it', s.gem === 'you', s);
    await t.shot('gem-5');
    s = await t.walkTo(24, 300);
    t.check(`and you still cross the spikes in time (${((8 * 60 - s.frame) / 60).toFixed(1)} s of thread left at the door)`, s.x >= 24 && !s.dying && s.gem === 'you', s);
    await leaveWithGem(t, 5, 'out through the door');
  },

  6: async (t) => {
    await t.page.keyboard.press('KeyR');
    await t.sleep(300);
    await t.walkTo(4.2);
    await t.frames(200);
    await t.walkTo(8);
    await t.nextLoop();
    await t.move([{ steps: 60 }]);
    let s = await t.walkTo(5);
    t.check('a past self that goes straight to the plate takes the gem first', s.gem === 'past', s);
    await t.fresh();
    await t.atFrame(50);
    await t.walkTo(4.2);
    await t.frames(200);
    await t.walkTo(8);
    await t.nextLoop();
    s = await t.walkTo(5);
    t.check('a past self that waits a moment: you take it on the way', s.gem === 'you', s);
    s = await t.walkTo(15, 300);
    t.check('and it still holds the plate in time for door 1', s.x >= 15, s);
    await t.shot('gem-6');
    await t.wait('s.gates[1] === 1', 400);
    await leaveWithGem(t, 6, 'then it steps off and door 2 opens');
  },

  7: async (t) => {
    await t.page.keyboard.press('KeyR');
    await t.sleep(300);
    await t.walkTo(4.2);
    await t.nextLoop();
    await t.walkTo(16.2);
    await t.nextLoop();
    await t.move([{ steps: 60 }]);
    let s = await t.walkTo(13.5, 300);
    t.check('a second past self that sets off at once takes it on its walk to plate b', s.gem === 'past', s);
    await t.fresh();
    await t.walkTo(4.2);
    await t.nextLoop();
    await t.atFrame(90);
    await t.walkTo(16.2);
    await t.nextLoop();
    s = await t.walkTo(13.5, 300);
    t.check('a second past self that sets off late: you\'re through door 1 first, and take it', s.gem === 'you', s);
    await t.shot('gem-7');
    await t.wait('s.gates[1] === 1', 400);
    await leaveWithGem(t, 7, 'it still reaches plate b');
  },

  8: async (t) => {
    await t.walkTo(4.2);
    await t.frames(175);
    await t.walkTo(7.2);
    await t.nextLoop();
    let s = await t.walkTo(17.5, 300);
    s = await t.move([{ until: SETTLED, max: 60 }]);
    t.check('walking into the waiting chamber passes under it', s.gem === 'there', s);
    s = await t.move([{ hold: 'jump', steps: J }, { until: SETTLED, max: 120 }]);
    t.check('a plain jump falls short of it', s.gem === 'there', s);
    s = await t.move([{ hold: 'jump', steps: J }, { steps: 8 }, { hold: 'jump', steps: J }, { until: SETTLED, max: 160 }]);
    t.check('a double jump while you wait takes it', s.gem === 'you', s);
    await t.shot('gem-8');
    await t.wait('s.gates[2] === 1', 400);
    await leaveWithGem(t, 8, 'then the last door opens');
  },

  9: async (t) => {
    const board = async () => {
      await t.walkTo(3.0);
      await t.wait('s.ferry <= 4.1', 600);
      return t.walkTo(4.7);
    };
    const toPerch = async () => {
      await t.wait('s.x >= 11.0', 540);
      return t.move([
        { hold: 'right jump', steps: 7 },
        { hold: 'right', steps: 8 },
        { hold: 'right jump', steps: 9 },
        { hold: 'right', until: 's.x >= 14.3', max: 180 },
        { until: SETTLED, max: 180 },
      ]);
    };
    // From the ferry, as it passes the perch: a double jump can't reach it.
    await board();
    await t.wait('s.x >= 12.5', 540);
    let s = await t.move([{ hold: 'jump', steps: J }, { steps: 8 }, { hold: 'jump', steps: J }, { until: 's.vy === 0 && s.y <= 3.02 || s.dying', max: 200 }]);
    t.check('from the ferry, a double jump can\'t reach it', s.gem === 'there', s);
    await t.fresh();
    await board();
    await toPerch();
    await t.nextLoop();
    await board();
    s = await toPerch();
    t.check('in your final loop, up onto the perch after your past self', s.y === 8, s);
    s = await t.move([{ hold: 'jump', steps: J }, { until: SETTLED, max: 120 }]);
    t.check('a jump from the perch takes it', s.gem === 'you' && s.y === 8, s);
    await t.shot('gem-9');
    s = await t.move([
      { hold: 'right', until: 's.x >= 16.4', max: 60 },
      { hold: 'right jump', steps: J },
      { hold: 'right', steps: 10 },
      { hold: 'right jump', steps: J },
      { hold: 'right', until: '(s.y === 3 && s.x >= 22) || s.dying', max: 200 },
    ]);
    t.check(`then a leap from the perch to the far bank (${((16 * 60 - s.frame) / 60).toFixed(1)} s of thread left)`, s.y === 3 && s.x >= 22 && !s.dying, s);
    await leaveWithGem(t, 9, 'out through the door your past self holds open');
  },

  10: async (t) => {
    let best = 0;
    for (const gap of [10, 16, 22, 30]) {
      await t.walkTo(6.2);
      const top = await t.page.evaluate(async ([gap, J]) => {
        let top = 0;
        const watch = setInterval(() => (top = Math.max(top, window.__rc.state().y)), 4);
        await window.__rc.move([{ hold: 'jump', steps: J }, { steps: gap - J }, { hold: 'jump', steps: J }, { until: 's.stillFor >= 4', max: 240 }], true);
        clearInterval(watch);
        return top;
      }, [gap, J]);
      best = Math.max(best, top);
    }
    let s = await t.st();
    t.check(`from the floor, a double jump can't reach it (feet reach row ${best.toFixed(2)})`, s.gem === 'there', s);
    for (const gap of [6, 12, 20]) {
      await t.page.keyboard.press('KeyR');
      await t.sleep(300);
      await t.boardLift();
      s = await t.move([
        { hold: 'left', until: 's.x <= 8.2', max: 60 },
        { hold: 'left jump', steps: J },
        { hold: 'left', steps: gap },
        { hold: 'left jump', steps: J },
        { hold: 'left', until: SETTLED, max: 200 },
      ]);
      if (s.gem !== 'there') break;
    }
    t.check('alone, leaping off the lift at rest can\'t reach it', s.gem === 'there', s);
    await t.page.keyboard.press('KeyR');
    await t.sleep(400);
    await t.atFrame(60);
    await t.walkTo(12.6);
    await t.nextLoop();
    await t.boardLift();
    await t.move([{ hold: 'left', until: 's.x <= 8.2', max: 60 }]);
    await t.wait('s.y >= 10.5', 600);
    s = await t.move([
      { hold: 'left jump', steps: J },
      { hold: 'right', until: 's.x >= 12.4 || s.y < 11', max: 200 },
      { until: SETTLED, max: 120 },
    ]);
    const left = +((16 * 60 - s.frame) / 60).toFixed(1);
    t.check('as your past self\'s lift nears the top, a hop off its left edge takes it and curls back onto the shelf', s.gem === 'you' && s.y === 12 && s.x >= 12.4, { ...s, threadLeft: left });
    await t.shot('gem-10');
    await leaveWithGem(t, 10, 'you walk on to the exit');
  },

  12: async (t) => {
    await t.walkTo(15.9); // clear of plate b (x 17)
    await t.stepWhenSawsUp(14);
    await t.nextLoop();
    await t.walkTo(12.2);
    await t.nextLoop();
    await t.boardLift();
    let s = await t.wait('s.y >= 9.9', 600);
    t.check('riding the lift up passes under it', s.gem === 'there', s);
    s = await t.move([{ hold: 'jump', steps: J }, { steps: 8 }, { hold: 'jump', steps: J }, { until: SETTLED, max: 160 }]);
    t.check('a double jump from the top of the lift takes it', s.gem === 'you', s);
    await t.shot('gem-12');
    await t.wait('s.y >= 9.9', 600);
    s = await t.liftToShelf('s.room !== s0.room', 600);
    const b = await beads(t, 12);
    t.check('then along the shelf and out, and leaving with it weaves a bead into the room\'s row', s.room === 13 && b === 1, { ...s, beads: b });
  },

  14: async (t) => {
    await t.walkTo(4.2);
    await t.nextLoop();
    let s = await t.walkTo(23, 360);
    t.check('walking across the bridge passes over it', s.gem === 'there' && !s.dying, s);
    await t.fresh();
    await t.walkTo(4.2);
    await t.nextLoop();
    await t.walkTo(11.2);
    s = await t.move([
      { until: 's.y <= 3.4 || s.dying', max: 200 },
      { hold: 'right jump', steps: J },
      { hold: 'right', until: '(s.y >= 4.98 && s.vy === 0) || s.dying || s.y < 1.5', max: 200 },
      { hold: 'right', until: 's.x >= 23 || s.dying', max: 200 },
    ]);
    t.check('stand on a tile until it drops with you: the gem on the way down, then an air jump back up onto the bridge, and on across', s.gem === 'you' && s.y === 5 && s.x >= 23 && !s.dying, s);
    await t.shot('gem-14');
    await leaveWithGem(t, 14, 'on across what\'s left of the bridge');
  },

  15: async (t) => {
    await t.page.keyboard.press('KeyR');
    await t.sleep(300);
    await t.walkTo(6.2);
    await t.nextLoop();
    await t.move([{ steps: 60 }]);
    let s = await t.walkTo(8);
    t.check('a past self that goes straight to the plate takes the gem first', s.gem === 'past', s);
    await t.fresh();
    await t.atFrame(90);
    await t.walkTo(6.2);
    await t.nextLoop();
    s = await t.walkTo(11);
    t.check('a past self that waits a moment: you take it on the way', s.gem === 'you', s);
    s = await t.sparkClimb(1, 14, 10);
    t.check('then the spark climb to the ledge, as before', s.y === 10, s);
    await t.shot('gem-15');
    await leaveWithGem(t, 15, 'through the door it holds open');
  },

  16: async (t) => {
    const cross = (jumpAt) =>
      t.move([
        { hold: 'right', until: `s.x >= ${jumpAt ?? 99} || s.x >= 23.2 || s.dying`, max: 300 },
        ...(jumpAt ? [{ hold: 'right jump', steps: J }, { hold: 'right', until: 's.x >= 23.2 || s.dying', max: 300 }] : []),
      ]);
    await t.frames(240);
    await t.walkTo(23.2);
    const arrived = (await t.st()).frame;
    await t.nextLoop();
    let s = await cross();
    t.check('walking across passes under it', s.gem === 'there' && !s.dying, s);
    await t.fresh();
    await t.frames(240);
    await t.walkTo(23.2);
    await t.nextLoop();
    await t.walkTo(15.6);
    s = await t.move([{ hold: 'jump', steps: J }, { until: 's.y < 4.5 || (s.vy === 0 && s.stillFor > 30) || s.dying', max: 200 }]);
    t.check('a jump in place on the bridge: the tile has gone when you land', s.y < 4.5 || s.dying, s);
    await t.fresh();
    await t.frames(240);
    await t.walkTo(23.2);
    const arrived2 = (await t.st()).frame;
    await t.nextLoop();
    s = await cross(15.4);
    t.check('a jump forward as you cross takes it, landing on fresh tiles', s.gem === 'you' && !s.dying && s.x >= 23.2, s);
    await t.shot('gem-16');
    await t.walkTo(25.6);
    await t.atFrame(arrived2 + 20);
    await leaveWithGem(t, 16, 'the past self still crosses late and holds the plate');
  },

  17: async (t) => {
    await t.frames(240);
    await t.walkTo(24);
    await t.sparkClimb(-1, 20.5, 10);
    await t.walkTo(11.6);
    const onPlate = (await t.st()).frame;
    await t.nextLoop();
    await t.walkTo(11);
    let s = await t.sparkClimb(1, 14, 10);
    t.check('the spark climb to the exit ledge passes under it', s.y === 10 && s.gem === 'there', s);
    await t.walkTo(23);
    s = await t.move([{ hold: 'jump', steps: J }, { steps: 8 }, { hold: 'jump', steps: J }, { until: SETTLED, max: 160 }]);
    t.check('a double jump from the ledge takes it', s.gem === 'you' && s.y === 10, s);
    await t.shot('gem-17');
    await t.walkTo(24.5);
    await t.atFrame(onPlate + 20);
    await leaveWithGem(t, 17, 'out through the door');
  },

  18: async (t) => {
    await t.frames(240);
    await t.walkTo(17.2);
    const onPlate = (await t.st()).frame;
    await t.nextLoop();
    await t.walkTo(16.2);
    let s = await t.sparkClimb(1, 19, 14);
    t.check('the spark climb to the exit ledge passes it by', s.y === 14 && s.gem === 'there', s);
    await t.fresh();
    await t.frames(240);
    await t.walkTo(17.2);
    await t.nextLoop();
    await t.walkTo(17.6);
    await t.move([{ until: SETTLED, max: 60 }]);
    s = await t.move([{ hold: 'jump', steps: J }, { steps: 8 }, { hold: 'jump', steps: J }, { until: SETTLED, max: 160 }]);
    t.check('a double jump from the plateau on the way takes it', s.gem === 'you' && s.y === 5, s);
    await t.walkTo(16.2);
    s = await t.sparkClimb(1, 19, 14);
    t.check('and the spark climb still reaches the exit ledge', s.y === 14, s);
    await t.shot('gem-18');
    await t.walkTo(27);
    await t.atFrame(onPlate + 20);
    await leaveWithGem(t, 18, 'out through the door');
  },

  19: async (t) => {
    const cross = (double) =>
      t.move([
        { hold: 'right', until: 's.x >= 11.4 || s.dying', max: 200 },
        { hold: 'right jump', steps: J },
        ...(double ? [{ hold: 'right', steps: 6 }, { hold: 'right jump', steps: J }] : []),
        { hold: 'right', until: 's.x >= 26.6 || s.dying', max: 300 },
      ]);
    await t.atFrame(75);
    await t.walkTo(2.9);
    await t.nextLoop();
    let s = await cross(false);
    t.check('the hop over the gap passes under the gem', s.x >= 26.6 && !s.dying && s.gem === 'there', s);
    await t.fresh();
    await t.atFrame(90);
    await t.walkTo(2.9);
    await t.nextLoop();
    s = await cross(true);
    t.check('a double jump over the gap takes it, and you still get across', s.x >= 26.6 && !s.dying && s.gem === 'you', s);
    await t.shot('gem-19');
    await leaveWithGem(t, 19, 'you keep moving');
  },

  20: async (t) => {
    await t.walkTo(7);
    await t.nextLoop();
    await t.walkTo(7.4);
    await t.nextLoop();
    let s = await t.walkTo(15.05);
    t.check('walking out passes under it', s.gem === 'there', s);
    await t.move([{ until: SETTLED, max: 60 }]);
    s = await t.move([{ hold: 'jump', steps: J }, { until: SETTLED, max: 120 }]);
    t.check('a plain jump falls short', s.gem === 'there', s);
    s = await t.move([{ hold: 'jump', steps: J }, { steps: 8 }, { hold: 'jump', steps: J }, { until: SETTLED, max: 160 }]);
    t.check('a double jump takes it', s.gem === 'you', s);
    await t.shot('gem-20');
    await leaveWithGem(t, 20, 'out while your past selves hold the door');
  },

  21: async (t) => {
    const shelf = async () => {
      await t.walkTo(5.6);
      return t.move([
        { hold: 'jump', steps: 12 },
        { steps: 4 },
        { hold: 'jump', until: 's.y >= 6.3', max: 90 },
        { hold: 'left', until: 's.x <= 2.4 && s.y >= 5.9', max: 120 },
        { until: SETTLED, max: 120 },
      ]);
    };
    await shelf();
    await t.nextLoop();
    await shelf();
    await t.nextLoop();
    await t.walkTo(16.6);
    await t.nextLoop();
    let s = await t.walkTo(5.6);
    s = await t.move([{ hold: 'jump', steps: J }, { steps: 8 }, { hold: 'jump', steps: J }, { until: SETTLED, max: 160 }]);
    t.check('a double jump from the floor can\'t reach it', s.gem === 'there', s);
    s = await shelf();
    s = await t.move([{ hold: 'jump', steps: J }, { until: SETTLED, max: 120 }]);
    t.check('up on the shelf, a plain jump falls short', s.gem === 'there' && s.y === 6, s);
    s = await t.move([{ hold: 'jump', steps: J }, { steps: 8 }, { hold: 'jump', steps: J }, { until: SETTLED, max: 160 }]);
    t.check('a double jump from the shelf takes it', s.gem === 'you' && s.y === 6, s);
    await t.shot('gem-21');
    await leaveWithGem(t, 21, 'then down and out through both doors');
  },

  22: async (t) => {
    await t.walkTo(10.6);
    await t.nextLoop();
    await t.walkTo(4.6);
    let s = await t.move([{ hold: 'right jump', steps: J }, { hold: 'right', until: 's.x >= 9 && s.stillFor === 0', max: 120 }]);
    t.check('a plain jump over the switch passes under it', s.gem === 'there' && s.switches[0] === true, s);
    await t.fresh();
    await t.walkTo(10.6);
    await t.nextLoop();
    await t.walkTo(4.6);
    s = await t.move([{ hold: 'right jump', steps: J }, { hold: 'right', steps: 8 }, { hold: 'right jump', steps: J }, { hold: 'right', until: '(s.vy === 0 && s.y <= 1.02) || s.dying', max: 160 }]);
    t.check('a double jump over the switch takes it, landing past the switch (still on)', s.gem === 'you' && s.x >= 8.2 && s.switches[0] === true, s);
    await t.shot('gem-22');
    await leaveWithGem(t, 22, 'out while the switch stays on');
  },

  24: async (t) => {
    const cross = (jump) =>
      t.move([
        { hold: 'right', until: 's.x >= 14.6', max: 200 },
        ...(jump ? [{ hold: 'right jump', steps: J }, { hold: 'right', steps: 8 }, { hold: 'right jump', steps: J }] : []),
        { hold: 'right', until: 's.x >= 23.5 || s.dying', max: 300 },
      ]);
    const setUp = async () => {
      await t.walkTo(9.6);
      await t.frames(180);
      await t.walkTo(1.6);
      await t.nextLoop();
      await t.walkTo(11);
      return t.wait('s.gates[0] === 1', 400);
    };
    await t.page.keyboard.press('KeyR');
    await t.sleep(300);
    await setUp();
    let s = await cross(false);
    t.check('walking across the sunk spikes passes under it', s.gem === 'there' && !s.dying, s);
    await t.fresh();
    await setUp();
    s = await cross(true);
    t.check('a double jump as you cross takes it, landing before the spikes come back', s.gem === 'you' && !s.dying && s.x >= 23.5, s);
    await t.shot('gem-24');
    await t.wait('s.gates[1] === 1', 400);
    await leaveWithGem(t, 24, 'out once your past self is back on b');
  },

  25: async (t) => {
    const board = () =>
      t.move([
        { hold: 'right', until: 's.x >= 6', max: 120 },
        { hold: 'right jump', steps: J },
        { hold: 'right', until: 's.x >= 8.4', max: 60 },
        { until: SETTLED, max: 120 },
      ]);
    const go = (to) =>
      t.move([
        { hold: 'right', until: 's.x >= 6', max: 120 },
        { hold: 'right jump', steps: J },
        { hold: 'right', until: `s.x >= ${to}`, max: 400 },
      ]);
    await go(23.6);
    await t.nextLoop();
    await go(24.6);
    await t.nextLoop();
    await go(20);
    await t.nextLoop();
    await board();
    await t.wait('s.y >= 11.9', 700);
    let s = await t.liftToShelf('s.x >= 19.9', 300);
    t.check('along the shelf, it\'s overhead', s.gem === 'there' && s.y === 12, s);
    s = await t.move([{ until: SETTLED, max: 60 }, { hold: 'jump', steps: J }, { until: SETTLED, max: 160 }]);
    t.check('a jump from the shelf takes it', s.gem === 'you' && s.y === 12, s);
    await t.shot('gem-25');
    await leaveWithGem(t, 25, 'out through the door on the shelf');
  },

  23: async (t) => {
    await t.page.keyboard.press('KeyR');
    await t.sleep(300);
    await t.walkTo(14.6);
    await t.nextLoop();
    await t.walkTo(12.4);
    await t.nextLoop();
    await t.move([{ steps: 60 }]); // a human's moment to react: a past self that set off at once is ahead
    let s = await t.walkTo(12.4);
    t.check('past selves that set off at once go through the tunnel first, and take it', s.gem === 'past', s);
    await t.fresh();
    await t.atFrame(90);
    await t.walkTo(14.6);
    await t.nextLoop();
    await t.atFrame(90);
    await t.walkTo(12.4);
    await t.nextLoop();
    s = await t.walkTo(12.4);
    t.check('past selves that wait: you go through first and take it', s.gem === 'you', s);
    await t.shot('gem-23');
    await t.wait('s.gates[0] === 1', 400);
    await leaveWithGem(t, 23, 'the switch still ends up on (three crossings)');
  },

  26: async (t) => {
    const toBank = (to) =>
      t.move([
        { hold: 'right', until: 's.x >= 7.9', max: 200 },
        { hold: 'right jump', steps: J },
        { hold: 'right', until: `s.x >= ${to}`, max: 120 },
        { until: SETTLED, max: 120 },
      ]);
    const board = async () => {
      await t.wait('s.ferry !== null && s.ferry <= 13.05', 900);
      return t.walkTo(14.3);
    };
    const setUp = async () => {
      await t.walkTo(4.6);
      await t.nextLoop();
      await toBank(9.4);
      await t.nextLoop();
      await toBank(11.9);
      await board();
      await t.wait('s.ferry >= 19.95', 600);
      await t.walkTo(25.6, 300);
      await t.nextLoop();
      await toBank(11.9);
      return board();
    };
    const landed = "(s.vy === 0 && s.y <= 3.02) || s.dying";
    await setUp();
    await t.wait('s.ferry >= 15.6', 300);
    let s = await t.move([{ hold: 'jump', steps: J }, { until: landed, max: 160 }]);
    t.check('a plain jump from the ferry falls short', s.gem === 'there' && !s.dying && s.y === 3, s);
    s = await t.wait('s.ferry >= 19.95', 600);
    t.check('riding across passes under it', s.gem === 'there', s);
    await t.fresh();
    await setUp();
    await t.wait('s.ferry >= 15.3', 300);
    s = await t.move([{ hold: 'jump', steps: J }, { steps: 8 }, { hold: 'jump', steps: J }, { hold: 'right', until: landed, max: 200 }]);
    t.check('a double jump from the ferry takes it; it doesn\'t carry you, so steer to land back on it', s.gem === 'you' && !s.dying && s.y === 3, s);
    await t.shot('gem-26');
    await t.wait('s.ferry >= 19.95', 600);
    await t.walkTo(26.5, 300);
    await leaveWithGem(t, 26, 'on across');
  },

  27: async (t) => {
    const rideUp = async (to) => {
      await t.atFrame(205);
      await t.boardLift();
      await t.wait('s.y >= 11.9', 400);
      return t.liftToShelf(`s.x >= ${to}`, 300);
    };
    await rideUp(22.6);
    await t.nextLoop();
    await rideUp(23.8);
    await t.nextLoop();
    let s = await rideUp(25.5);
    t.check('the ride up and along the shelf passes over it', s.gem === 'there', s);
    await t.fresh();
    await rideUp(22.6);
    await t.nextLoop();
    await rideUp(23.8);
    // From the very start of the next loop, in one go: right to the gem, then back and onto the lift.
    s = await t.move([
      { until: 's.frame <= 3', max: 1300 },
      { hold: 'right', until: 's.x >= 20.05', max: 200 },
    ]);
    t.check('it\'s the other way from the lift: you take it', s.gem === 'you', s);
    s = await t.move([
      { hold: 'left', until: 's.x <= 14.3', max: 200 },
      { until: 's.lifts[0] <= 1.05', max: 300 }, // don't jump into it while it's still coming down
      { hold: 'left jump', steps: J },
      { hold: 'left', until: 's.x <= 10.2', max: 120 },
      { until: SETTLED, max: 120 },
    ]);
    t.check('run back, wait for the lift to come down, and board it', s.y === 2 && s.x <= 11 && s.frame <= 262, s);
    await t.shot('gem-27');
    await t.wait('s.y >= 11.9', 400);
    await leaveWithGem(t, 27, 'up, along the shelf and out');
  },

  28: async (t) => {
    await t.page.keyboard.press('KeyR');
    await t.sleep(300);
    const toDoor = () =>
      t.move([
        { hold: 'right', until: 's.x >= 12.6', max: 300 },
        { hold: 'right jump', steps: J },
        { hold: 'right', until: 's.x >= 19', max: 120 },
        { hold: 'right', until: 's.x >= 27', max: 300 },
      ]);
    await t.walkTo(3.9);
    await t.nextLoop();
    await t.move([{ steps: 90 }]);
    let s = await toDoor();
    t.check('a past self that goes straight back to the plate takes the gem first', s.gem === 'past', s);
    await t.fresh();
    await t.atFrame(90);
    await t.walkTo(3.9);
    await t.nextLoop();
    s = await t.walkTo(3.6);
    t.check('a past self that waits: you take it back first', s.gem === 'you', s);
    await t.shot('gem-28');
    await toDoor();
    await t.wait('s.gates[0] === 1', 300);
    await leaveWithGem(t, 28, 'it still steps on in time to open the door');
  },
};

/** The last room's past selves: still to come, on their way, home, and how many are recorded ones. */
const homecoming = (t) => t.page.evaluate(async () => (await import('/src/echo/echo.ts')).echoRoom.homecoming());

/**
 * Rooms 10 and 12: can wall jumps reach the high shelf (top row `shelfY`, starting at x `shelfX`) without the lift?
 * Starts the wraith clinging to the left wall at each height, air jump unused (the best a careful climber can
 * do), and tries jumping away with the double jump at different moments. The jump that carried furthest
 * when the rooms were designed (from 14 up, double jump 28 steps after leaving the wall) is among them.
 */
async function wallClimbProbe(t, shelfY, shelfX) {
  let made = null;
  let furthest = 0;
  for (let h = shelfY; h <= 15; h++) {
    for (const away of [1, 6]) {
      for (const dj of [16, 28, 40]) {
        await t.page.evaluate((h) => window.__rc.cling(1, h), h);
        const s = await t.page.evaluate(async ([away, dj, shelfY, shelfX]) => {
          let maxX = 0;
          const watch = setInterval(() => {
            const s = window.__rc.state();
            if (s.y >= shelfY && s.x > maxX) maxX = s.x;
          }, 4);
          const s = await window.__rc.move([
            { hold: 'left', steps: 2 },
            { hold: 'left jump', steps: 1 },
            { hold: 'right jump', steps: away },
            { hold: 'right', steps: dj },
            { hold: 'right jump', steps: 18 },
            { hold: 'right', until: `(s.y === ${shelfY} && s.x >= ${shelfX - 0.8} && s.stillFor >= 4) || s.y < ${shelfY - 0.05}`, max: 400 },
          ], true);
          clearInterval(watch);
          return { ...s, maxX };
        }, [away, dj, shelfY, shelfX]);
        furthest = Math.max(furthest, s.maxX);
        if (s.y === shelfY && s.x >= shelfX - 0.8) made = { h, away, dj, ...s };
      }
    }
  }
  t.check(`wall jumps can't reach the high shelf (furthest at shelf height: x ${furthest.toFixed(1)}, shelf starts at ${shelfX})`, !made, made ?? undefined);
  await t.page.keyboard.press('KeyR');
  await t.sleep(400);
}

/** Rooms 10 and 12: from the lift at rest, a full double jump mustn't reach the shelf (top row `shelfY`). */
async function liftJumpProbe(t, shelfY, board = t.boardLift) {
  let highest = 0;
  for (const gap of [10, 16, 22, 30]) {
    await t.page.keyboard.press('KeyR');
    await t.sleep(300);
    await board();
    const s = await t.page.evaluate(async ([gap, J]) => {
      let top = 0;
      const watch = setInterval(() => (top = Math.max(top, window.__rc.state().y)), 4);
      await window.__rc.move([{ hold: 'jump', steps: J }, { steps: gap - J > 0 ? gap - J : 1 }, { hold: 'jump', steps: J }, { until: 's.stillFor >= 4', max: 240 }], true);
      clearInterval(watch);
      return top;
    }, [gap + J, J]);
    highest = Math.max(highest, s);
  }
  t.check(`a double jump from the resting lift falls short of the shelf (feet reach row ${highest.toFixed(2)}, shelf top ${shelfY})`, highest < shelfY - 0.25);
  await t.page.keyboard.press('KeyR');
  await t.sleep(400);
}

/** The title screen: what starts the game and what doesn't. */
async function titleChecks(context, url, check) {
  const view = async () => {
    const { page, errors } = await openRoom(context, url, 'title');
    const s = () =>
      page.evaluate(async () => {
        const { echoRoom } = await import('/src/echo/echo.ts');
        const { gc } = await import('/src/core/config.ts');
        return { title: gc.splashScreen, passage: !!document.querySelector('.quote-overlay.visible'), room: echoRoom.state().room + 1, frame: echoRoom.state().frame, muted: gc.muted };
      });
    return { page, s, errors };
  };
  {
    const { page, s, errors } = await view();
    let a = await s();
    check('the plain address opens on the title, with the thread not running', a.title && !a.passage && a.frame === 0, a);
    if (shotsDir) await page.screenshot({ path: `${shotsDir}/title.png` });
    for (const [key, what] of [['KeyM', 'M (mute)'], ['Digit2', '2 (graphics quality)'], ['Shift', 'Shift alone']]) {
      await page.keyboard.press(key);
      a = await s();
      check(`${what} leaves you on the title`, a.title, a);
    }
    await page.keyboard.press('KeyM'); // unmute
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(300);
    a = await s();
    check('an arrow key leaves the title, and the first passage opens', !a.title && a.passage && a.room === 1, a);
    await page.waitForTimeout(400);
    check('the same key press doesn\'t also dismiss the passage', (await s()).passage);
    await page.waitForSelector('.quote-overlay.ready', { timeout: 8000 });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    await page.keyboard.press('KeyX');
    await page.waitForTimeout(200);
    a = await s();
    check('in the room, keys never bring the passage back', !a.passage && !a.title, a);
    check('no page errors', errors.length === 0, errors);
    await page.close();
  }
  {
    const { page, s } = await view();
    await page.keyboard.press('Backquote');
    await page.waitForTimeout(200);
    await page.keyboard.type('xyz');
    let a = await s();
    check('~ opens the console, and typing in it leaves you on the title', a.title, a);
    await page.keyboard.press('Backquote');
    await page.mouse.click(640, 360);
    await page.waitForTimeout(300);
    a = await s();
    check('a click leaves the title', !a.title && a.passage, a);
    await page.close();
  }
  {
    const { page, s } = await view();
    await page.keyboard.press('KeyR');
    await page.waitForTimeout(300);
    const a = await s();
    check('R leaves the title like any key', !a.title && a.passage, a);
    await page.waitForSelector('.quote-overlay.ready', { timeout: 8000 });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    const restart = await page.evaluate(async () => (await import('/src/echo/echo.ts')).echoRoom.takeRestart());
    check('...without starting room 1 over behind the passage', !restart);
    await page.close();
  }
  {
    // The speaker icon (top right) is a mute button, and the choice is remembered.
    const { page, s } = await view();
    const box = await page.locator('canvas').boundingBox();
    const speaker = { x: box.x + box.width * (1262 / 1280), y: box.y + box.height * (20 / 720) };
    const cursorAt = async (x, y) => {
      await page.mouse.move(x, y);
      return page.evaluate(() => document.querySelector('canvas').style.cursor);
    };
    check('over the speaker icon, the pointer becomes a hand; elsewhere it doesn\'t', (await cursorAt(speaker.x, speaker.y)) === 'pointer' && (await cursorAt(box.x + 640, box.y + 360)) === '');
    let a = await s();
    const before = a.muted;
    await page.mouse.click(speaker.x, speaker.y);
    await page.waitForTimeout(200);
    a = await s();
    check('clicking the speaker icon mutes, and leaves you on the title', a.muted === !before && a.title && !a.passage, a);
    if (shotsDir) await page.screenshot({ path: `${shotsDir}/title-muted.png` });
    await page.reload();
    await page.waitForTimeout(500);
    a = await s();
    check('reloading the page, it stays muted', a.muted === !before, a);
    await page.keyboard.press('KeyM');
    a = await s();
    check('M unmutes it, the same setting as the icon', a.muted === before && a.title, a);
    await page.mouse.click(speaker.x, speaker.y);
    await page.mouse.click(speaker.x, speaker.y);
    await page.waitForTimeout(200);
    a = await s();
    check('two clicks on the icon: back as it was, still on the title', a.muted === before && a.title, a);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(300);
    a = await s();
    check('a click anywhere else still leaves the title', !a.title && a.passage, a);
    await page.close();
  }
  {
    const { page } = await openRoom(context, `${url}?room=3`, 'title');
    const a = await page.evaluate(async () => ({ title: (await import('/src/core/config.ts')).gc.splashScreen, room: (await import('/src/echo/echo.ts')).echoRoom.state().room + 1 }));
    check('?room=3 skips the title and starts on room 3', !a.title && a.room === 3, a);
    await page.close();
  }
}

/**
 * Saved progress: going through an exit saves the journey; the plain address then offers to continue from the
 * title, or (N twice, or two clicks on the line) to begin again. Addresses naming a room neither load nor save.
 */
async function saveChecks(context, url, check) {
  const errors = [];
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  const s = () =>
    page.evaluate(async () => {
      const { echoRoom } = await import('/src/echo/echo.ts');
      const { gc } = await import('/src/core/config.ts');
      const { journey } = await import('/src/weave/journey.ts');
      const { splashScreen } = await import('/src/scene/splash-screen.ts');
      const t0 = journey.threads().find((t) => t.room === 0);
      return {
        title: gc.splashScreen,
        resuming: splashScreen.resuming(),
        passage: !!document.querySelector('.quote-overlay.visible'),
        room: echoRoom.state().room + 1,
        ending: echoRoom.atEnding(),
        woven0: t0 ? t0.segments.reduce((n, seg) => n + seg.length, 0) : 0,
        saved: localStorage.getItem('tapestry.journey'),
      };
    });
  const load = async (address = url) => {
    await page.goto(address);
    await page.waitForFunction(() => document.querySelector('canvas'));
    await page.waitForTimeout(700);
  };

  // A new journey: play room 1 through its exit.
  await load();
  let a = await s();
  check('with nothing saved, the title offers a new journey', a.title && !a.resuming && a.saved === null, { ...a, saved: !!a.saved });
  await page.keyboard.press('ArrowRight');
  await prepare(page, true);
  let played = [];
  await ROOMS[1].run(kit(page, played));
  await page.waitForTimeout(300);
  a = await s();
  check('room 1 played through to its exit', played.every((r) => r.ok) && a.room === 2, played.filter((r) => !r.ok));
  const saved = a.saved;
  const parsed = saved && JSON.parse(saved);
  check('going through the exit saves the journey: room 2 next, room 1\'s thread woven', parsed?.room === 1 && parsed.threads.some((t) => t.room === 0 && t.segments.length > 0), parsed && { room: parsed.room, threads: parsed.threads.length });
  check('the save is small (under 20 KB for one room)', saved && saved.length < 20000, saved?.length);
  const steps0 = parsed?.threads.find((t) => t.room === 0)?.steps;
  check('...and keeps the time spent in room 1 (for the weave speed)', steps0 > 60 && steps0 < 60 * 60, steps0);
  const woven = a.woven0;

  // Coming back: the title offers to continue.
  await load();
  a = await s();
  check('reloading, the title offers to continue, on room 2, with room 1\'s thread back', a.title && a.resuming && a.room === 2 && a.woven0 > 0 && Math.abs(a.woven0 - woven) <= 1, { ...a, saved: !!a.saved, woven });
  if (shotsDir) await page.screenshot({ path: `${shotsDir}/title-continue.png` });
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  a = await s();
  check('a key continues: room 2 (which has no passage)', !a.title && !a.passage && a.room === 2, { ...a, saved: !!a.saved });
  await installDriver(page);
  const room2 = await page.evaluate(() => window.__rc.state());
  check('...standing at room 2\'s start', room2.x < 4 && room2.y <= 2, room2);

  // Beginning again with N: the first asks, the second forgets.
  await load();
  await page.keyboard.press('KeyN');
  await page.waitForTimeout(200);
  a = await s();
  check('N once asks first: still on the title, the save kept', a.title && a.resuming && a.saved === saved, { ...a, saved: !!a.saved });
  if (shotsDir) await page.screenshot({ path: `${shotsDir}/title-begin-again.png` });
  await page.keyboard.press('KeyN');
  await page.waitForTimeout(300);
  a = await s();
  check('N again begins again: room 1 with its passage, the save gone, nothing woven', !a.title && a.passage && a.room === 1 && a.saved === null && a.woven0 === 0, { ...a, saved: !!a.saved });
  await load();
  a = await s();
  check('...and reloading after that, the title offers a new journey', a.title && !a.resuming && a.room === 1, { ...a, saved: !!a.saved });

  // Asking, then pressing another key, just continues.
  await page.evaluate((v) => localStorage.setItem('tapestry.journey', v), saved);
  await load();
  await page.keyboard.press('KeyN');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  a = await s();
  check('N then another key continues instead (room 2, the save kept)', !a.title && a.room === 2 && a.saved === saved, { ...a, saved: !!a.saved });

  // The same with the mouse, on the "N to begin again" line.
  await load();
  const box = await page.locator('canvas').boundingBox();
  const line = await page.evaluate(() => {
    // Find the clickable box by probing the line's row (game y 82–100), right to left.
    return import('/src/scene/splash-screen.ts').then(({ splashScreen }) => {
      for (let x = 1280; x > 0; x -= 4) if (splashScreen.onBeginAgain(x, 90)) return x - 30;
      return null;
    });
  });
  check('the "N to begin again" line is there to click', line !== null, line);
  const at = { x: box.x + (box.width * (line ?? 0)) / 1280, y: box.y + box.height * ((720 - 90) / 720) };
  await page.mouse.move(at.x, at.y);
  const cursor = await page.evaluate(() => document.querySelector('canvas').style.cursor);
  check('over it, the pointer becomes a hand', cursor === 'pointer', cursor);
  await page.mouse.click(at.x, at.y);
  await page.waitForTimeout(200);
  a = await s();
  check('a click on it asks first', a.title && a.saved === saved, { ...a, saved: !!a.saved });
  await page.mouse.click(at.x, at.y);
  await page.waitForTimeout(300);
  a = await s();
  check('a second click begins again', !a.title && a.room === 1 && a.saved === null, { ...a, saved: !!a.saved });

  // Addresses naming a room leave the save alone.
  await page.evaluate((v) => localStorage.setItem('tapestry.journey', v), saved);
  await load(`${url}?room=5`);
  a = await s();
  check('?room=5 starts on room 5, not the saved room, and leaves the save as it was', a.room === 5 && !a.title && a.saved === saved && a.woven0 === 0, { ...a, saved: !!a.saved });

  // A damaged save is set aside: a new journey, no errors.
  await page.evaluate(() => localStorage.setItem('tapestry.journey', '{"v":1,"room":'));
  await load();
  a = await s();
  check('a damaged save: the title offers a new journey', a.title && !a.resuming && a.room === 1, { ...a, saved: !!a.saved });

  // Saved at the ending: continuing weaves the tapestry, with room 1's thread in it.
  await page.evaluate((v) => localStorage.setItem('tapestry.journey', JSON.stringify({ ...JSON.parse(v), room: 29 })), saved);
  await load();
  a = await s();
  check('saved at the ending, the title offers to continue to it', a.title && a.resuming && a.ending, { ...a, saved: !!a.saved });
  if (shotsDir) await page.screenshot({ path: `${shotsDir}/title-continue-ending.png` });
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(500);
  a = await s();
  check('...and a key goes on to the ending, with room 1\'s thread', !a.title && a.ending && a.woven0 > 0, { ...a, saved: !!a.saved });

  check('no page errors', errors.length === 0, errors);
  await page.close();
}

/**
 * The loom's limit, tried in room 7 (Relay: one past self holds plate a so another can reach plate b) with the
 * dev-only `?loom=N`. Until a room of its own uses it, this is where it's checked.
 */
async function loomChecks(context, url, check) {
  const relay = async (n) => {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(n === undefined ? `${url}?room=7` : `${url}?room=7&loom=${n}`);
    await prepare(page, true);
    const t = kit(page, []);
    const pegs = () => page.evaluate(async () => (await import('/src/echo/echo.ts')).echoRoom.state().keep);
    return { page, t, errors, pegs };
  };
  {
    const { page, t } = await relay();
    check('a room without a loom of its own keeps up to six past selves', (await t.st()).keep === 6);
    await page.close();
  }
  {
    const { page, t, errors } = await relay(1);
    let s = await t.st();
    check('a loom of one: one peg, empty', s.keep === 1 && s.echoes === 0, s);
    await t.walkTo(4.2);
    await t.nextLoop();
    s = await t.st();
    check('after the first loop, the peg is filled', s.echoes === 1, s);
    await t.frames(24);
    await t.walkTo(16.2, 300);
    await t.nextLoop();
    s = await t.frames(30);
    const unravelling = await page.evaluate(async () => (await import('/src/echo/echo.ts')).echoRoom.unravelling());
    check('after the second, still one past self: the oldest unravelled', s.echoes === 1 && unravelling, { ...s, unravelling });
    await t.shot('loom-unravel');
    s = await t.leave(400);
    check('...so Relay can\'t be done: the past self who held plate a is gone', s.room === 7, s);
    check('no page errors', errors.length === 0, errors);
    await page.close();
  }
  {
    const { page, t } = await relay(2);
    await t.walkTo(4.2);
    await t.nextLoop();
    await t.frames(24);
    await t.walkTo(16.2);
    await t.nextLoop();
    await t.frames(18);
    await t.shot('loom-two');
    const s = await t.leave();
    check('a loom of two holds both past selves Relay needs: solved', s.room === 8, s);
    await page.close();
  }
}

/** The ending, opened directly: the wraith walks to the loom, the quote fades as it goes, the tapestry weaves, the wraith is released. */
async function endingChecks(context, url, check) {
  const { page, errors } = await openRoom(context, url, ROOM_COUNT + 1);
  const s = () =>
    page.evaluate(async () => {
      const { echoRoom } = await import('/src/echo/echo.ts');
      const { character } = await import('/src/character/character.ts');
      const { finalScene } = await import('/src/scene/final-scene.ts');
      const { gc } = await import('/src/core/config.ts');
      return {
        ending: echoRoom.atEnding(), title: gc.splashScreen, passage: !!document.querySelector('.quote-overlay.visible'),
        x: +(character.position().x / 40).toFixed(2), walked: +character.finalWalk().toFixed(2), released: finalScene.isReleased(),
      };
    });
  let a = await s();
  check(`?room=${ROOM_COUNT + 1} opens the ending, with no title and no passage`, a.ending && !a.title && !a.passage, a);
  check('the wraith starts at the left, the quote still whole', a.x < 2 && a.walked < 0.1, a);
  if (shotsDir) await page.screenshot({ path: `${shotsDir}/ending-start.png` });
  await page.keyboard.press('KeyR');
  await page.waitForTimeout(300);
  const restart = await page.evaluate(async () => (await import('/src/echo/echo.ts')).echoRoom.takeRestart());
  a = await s();
  check('R does nothing at the ending', a.ending && !restart && a.x > 0, a);
  await page.waitForFunction(() => window.__rc.state().x > 7.5, null, { timeout: 20000 });
  a = await s();
  check('halfway to the loom, the quote is half faded', a.walked > 0.4 && a.walked < 0.7, a);
  if (shotsDir) await page.screenshot({ path: `${shotsDir}/ending-halfway.png` });
  await page.waitForFunction(() => window.__rc.state().x > 15.5, null, { timeout: 30000 });
  await page.waitForTimeout(500);
  a = await s();
  check('the wraith stops in the middle, under the loom, and the quote is gone', Math.abs(a.x - 15.55) < 0.05 && a.walked === 1, a);
  await page.waitForTimeout(1500);
  const x = (await s()).x;
  check('...and stays there while the tapestry weaves', x === a.x, { before: a.x, after: x });
  const until = Date.now() + 30000;
  while (!(a = await s()).released && Date.now() < until) await page.waitForTimeout(250);
  if (shotsDir) await page.screenshot({ path: `${shotsDir}/ending-woven.png` });
  check('the tapestry finishes and the wraith is released', a.released, a);
  // Weave speed: each row takes as long as the time spent in its room says.
  const speed = await page.evaluate(async () => {
    const { rowMs, weaveDuration } = await import('/src/weave/tapestry.ts');
    const room = (r, seconds) => ({ room: r, segments: [], knots: [], marks: [], skipped: false, steps: seconds * 60 });
    const quick = Array.from({ length: 29 }, (_, r) => room(r, 15));
    const caught = quick.map((t) => (t.room === 5 ? room(5, 600) : t));
    return {
      s15: Math.round(rowMs(room(0, 15))), s60: Math.round(rowMs(room(0, 60))), s300: Math.round(rowMs(room(0, 300))), s3600: Math.round(rowMs(room(0, 3600))),
      quick: Math.round(weaveDuration(quick)), caught: Math.round(weaveDuration(caught)),
      // Rows start 260 ms apart: when room 6 (held ten minutes) and room 11 (15 s) are done.
      room6Done: Math.round(5 * 260 + rowMs(caught[5])), room11Done: Math.round(10 * 260 + rowMs(caught[10])),
    };
  });
  check('a room passed in 15 s weaves in about a second; one of five minutes in over three', speed.s15 < 1100 && speed.s300 > 3000, speed);
  check('longer in a room, slower its row, but never past 3.8 s', speed.s15 < speed.s60 && speed.s60 < speed.s300 && speed.s300 < speed.s3600 && speed.s3600 <= 3800, speed);
  check('a quick journey weaves in under 9 s', speed.quick < 9000, speed);
  check('a room held for ten minutes is still weaving after the quick rooms five rows below it are done', speed.room6Done > speed.room11Done, speed);
  check('no page errors', errors.length === 0, errors);
  await page.close();
}

// ── Running ──────────────────────────────────────────────────────────────────

const started = Date.now();
const server = await createServer({ root, logLevel: 'error', server: { port: 0, strictPort: false, hmr: false } });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, headless: true } : { channel: 'chrome', headless: true },
);

async function runGroup(group) {
  const t0 = Date.now();
  const results = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  let heading;
  try {
    const check = (name, ok, detail) => results.push({ name, ok: !!ok, detail });
    if (group === 'title') {
      heading = 'title screen';
      await titleChecks(context, url, check);
    } else if (group === 'save') {
      heading = 'saved progress';
      await saveChecks(context, url, check);
    } else if (group === 'loom') {
      heading = 'the loom\'s limit';
      await loomChecks(context, url, check);
    } else if (group === 'ending') {
      heading = 'the ending';
      await endingChecks(context, url, check);
    } else if (String(group).startsWith('gem:')) {
      const n = Number(group.slice(4));
      heading = `the gem in room ${n}, ${ROOMS[n].name}`;
      const { page, errors } = await openRoom(context, url, n);
      await GEMS[n](kit(page, results));
      if (errors.length) results.push({ name: 'no page errors', ok: false, detail: errors });
    } else {
      const room = ROOMS[group];
      heading = `room ${group}, ${room.name}`;
      const { page, errors } = await openRoom(context, url, group);
      await room.run(kit(page, results));
      if (errors.length) results.push({ name: 'no page errors', ok: false, detail: errors });
    }
  } catch (e) {
    results.push({ name: 'the check itself ran to the end', ok: false, detail: String(e.message ?? e).split('\n')[0] });
  }
  await context.close();
  return { heading: `${heading ?? `room ${group}`}  [${Math.round((Date.now() - t0) / 1000)} s]`, results };
}

const queue = [...groups];
const done = [];
await Promise.all(
  Array.from({ length: Math.min(jobs, queue.length) }, async () => {
    while (queue.length) {
      const group = queue.shift();
      const { heading, results } = await runGroup(group);
      done.push(results);
      const note = (r) => {
        if (!r.ok && r.detail !== undefined) return '  ' + JSON.stringify(r.detail);
        const left = r.detail?.threadLeftWhenSettingOff;
        return left === undefined ? '' : `  (${left} s of thread left when setting off)`;
      };
      const lines = results.map((r) => `  ${r.ok ? 'ok  ' : 'FAIL'}  ${r.name}${note(r)}`);
      console.log(`${heading}\n${lines.join('\n')}`);
    }
  }),
);

await browser.close();
await server.close();
const all = done.flat();
const failed = all.filter((r) => !r.ok).length;
const time = Math.round((Date.now() - started) / 1000);
console.log(`\n${all.length} checks, ${failed ? `${failed} FAILED` : 'all passed'}  [${Math.floor(time / 60)}m ${time % 60}s]`);
process.exit(failed ? 1 : 0);
