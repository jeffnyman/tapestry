# Tapestry

A 2D platformer about a being whose past selves replay what it did.

## Develop

```sh
npm install
npm run dev        # http://localhost:5173
npm run typecheck
npm run build      # → dist/
npm run preview    # serve the build
```

Every push to `main` publishes the game to GitHub Pages (https://jeffnyman.github.io/tapestry/) through `.github/workflows/pages.yml`, which can also be run by hand from the Actions tab. It builds with `--base=./`, so the game works from that subfolder (or any other address).

The game opens on the title screen, then room 1. Going through an exit saves your progress in the browser (`src/save.ts`), so coming back the title offers to continue from the start of that room; N twice on the title begins again. `?room=N` skips the title screen and starts on room N (neither loading nor saving progress); one past the last room (`?room=30`) opens the ending. In dev, `&loom=N` gives the room a loom that holds N past selves (pegs by the thread; when they're full, the oldest unravels), to try the limit in any room, and `&keep=N` (or `&keep=none`) changes the quiet limit of six past selves in rooms without a loom. In dev, any room you didn't actually play is filled with a made-up route at the ending, so the full tapestry still shows.

## Room checks

`npm run rooms` plays every room in real time, as a player would, and checks that it works as designed: its solution (and a cautious version where timing matters), the shortcuts it must not allow (going alone, wall climbing, jumping past the mechanism), and in rooms 14–18 that the mistake really costs you the room. It also checks each room's gem (the obvious route doesn't take it, the intended way does, and leaving with it weaves a bead), the title screen, saved progress, the loom's limit and the ending. Each check prints ok or FAIL, and the command exits with 1 if any fail. It starts its own dev server, uses your installed Chrome (set `CHROME_PATH` for another Chromium browser), and takes a few minutes, three rooms at a time.

```sh
npm run rooms                          # every room, the title screen and the ending
npm run rooms -- --rooms 9,14-18       # only some (title, save, loom, ending, gems, gem:10 for those)
npm run rooms -- --shots shots/        # also save screenshots of key moments
npm run rooms -- --keep none           # every check with a different quiet limit on past selves
```

Run it after changing any room, the movement or the loop. The checks live in `tools/rooms/check.mjs`, one entry per room; a new room gets its solution and probes there too.

The page's icon is the wraith's head, `public/favicon.svg`. After changing it, run `node tools/icons.mjs` to re-render its PNG copies (for older browsers and phone home screens).

## Controls

- ← / A, → / D: move
- ↑ / W / Space: jump (again in mid-air for a double jump; hold against a wall to cling and jump off it)
- 1–4: render quality
- M, or click the speaker icon (top right): sound on or off, remembered for next time
- N twice on the title (when continuing a saved journey): begin again from room 1
- ~: console (cheats)

### How forgiving the jump is

Tapestry's jump is kinder than Triangle's:

- **Ledge grace:** a jump pressed a few frames after walking off an edge still counts as a ground jump.
- **Early presses:** a jump pressed a few frames before landing (or before touching a spark) happens as soon as it can.
- **Double jump at any moment:** the second jump can be pressed any time in the air, even while still rising or brushing a wall on the way up, and reaches the same peak as one pressed at the very top of the first jump. (It used to work only once falling, so a quick double-tap did nothing.)

## The rooms

The game is 29 rooms, then the ending (see `DESIGN.md` for the plan): chapter 1 (rooms 1–3: movement, then the loop arrives with nothing to solve), chapter 2 (rooms 4–8), chapter 3 (rooms 9–13: ferries, lifts and saws, some driven by plates), chapter 4 (rooms 14–19: crumbling bridges and sparks that past selves break and take too, ending with a bridge you can't stand still on), chapter 5 (rooms 20–25: heavy plates, which hold only while two stand on them; switches, which flip each time anyone steps on them; and a loom that holds only one past self), and chapter 6 (rooms 26–29: gentle again, with the loom's pegs showing and holding fewer, until the last room, with no thread at all, where your past selves from every room come home into you).

Each room with a thread runs on a loop: when the thread across the top burns out, time goes back to the start and every earlier loop plays again as a past self, doing exactly what you did. Plates open doors and lower spikes while anyone stands on them (a dashed thread means the opposite: open only while the plate is free), so the trick is to spend a loop becoming the help you'll need later. Dying restarts the current loop; R forgets your past selves and starts the room over. After the last room comes the ending. The rooms are in `src/echo/rooms.ts`, the mechanics in `src/echo/echo.ts`.

## Cheats

Press `~` to open the console, type a command, and press Enter (Esc or `~` closes it). The game waits while it's open, and keys typed into it don't move the wraith. `help` lists the commands.

| Word | Effect |
|---|---|
| `float` | Hold jump to rise; otherwise drift down slowly (toggle) |
| `phase` | Spikes and saws can't hurt you; spikes become solid ground (toggle) |
| `still` | Moving platforms and saws run at half speed (toggle) |
| `onward` | Skip to the next room (from the last room, to the ending) |

Some rooms have an optional gem (every room but 11, 13 and 29). Like a spark, it's back each loop and whoever touches it first takes it, past selves included, so a past self that took it in an earlier loop takes it again every replay. It counts only if you're holding it when you leave the room (a small bead shows after the room's name while you do), and it's woven into that room's row of the tapestry as a glass bead. In dev, `?room=30` previews the ending with beads where made-up players kept gems.

Anything done with a cheat on is woven into the tapestry in silver ghost thread. A skipped room keeps only what was walked before the skip. In dev, `?room=30&cheats` previews this.

## Layout

```
src/
  main.ts              boot + fixed-timestep game loop
  save.ts              saved progress between visits
  display.ts, input.ts, sfx.ts
  core/                vector, canvas context, global state, polygon animation + drawing
  character/           movement/collision (character.ts); the wraith puppet (animations.ts, wraith-parts.ts)
  assets/wraith/       the wraith's SVG body parts
  map/                 block types, building a room
  echo/                the rooms (rooms.ts) and the loop, past selves, plates and gates (echo.ts)
  particles/
  weave/               route recording (journey.ts), the tapestry drawing, dev demo routes
  story/               passages shown at certain rooms (quotes.ts) and the box that shows them
  scene/               scene orchestration, background, palette, title screen, ending
```

The world is y-up: the canvas is flipped with CSS, so text and graphics are drawn with `scale(1, -1)`.

## The place

The backdrop is an in-between place seen through mist: a sky wash, warp threads hanging from far above, drifting mist and rising motes, each with its own parallax (`src/scene/background.ts`). Its color follows the journey from room 1 to room 18, from rose-ash through a grey-violet low point to a pale dawn (`src/scene/palette.ts`), and platforms and hazards take their shades from it. Hazards stay the darkest shapes and the wraith the brightest.

## Passages

`src/story/quotes.ts` lists the passages shown when the wraith first enters certain rooms, at most one per room. Edit the `room` numbers to move them. The room waits while the box is open; any key or click closes it. Each shows once per playthrough. `?room=N` shows that room's passage, if it has one. Four passages are numbered past room 18 and don't show yet.

## The ending

After the last room the wraith walks into a bare room, toward the loom, while a quote from Leibniz fades away. Then its route through every room, recorded as you played (about 20 points per second), is woven into a tapestry, one row per room, top to bottom:

- **Each loop of time is its own pass of thread.** Only the attempt that solved the room is woven: a room solved alone is one fine thread, one solved with past selves is several passes side by side. Starting a room over with R unpicks its row, and a loop cut short by dying didn't happen.
- **Color** runs crimson → bone across the journey, paler where a room went easily, deeper where it was a struggle.
- **Embroidery:** knots for every death (even in loops that were unpicked), vertical stitches for wall-clings, gold flecks for sparks, loose loops for idling.
- **Speed:** rows start one after another, but each takes as long to weave as the time you spent in its room says (every attempt counted, from about 0.7 s for a room passed in seconds to 3.8 s for one that held you for many minutes), so the rooms that caught you are still weaving after the ones below them are done.

Then the closing words appear, and the wraith rises and fades. In dev, `?room=30` fills unplayed rooms with made-up routes; add `&run=clean` or `&run=struggle` to preview those kinds of player (default is a mix).
