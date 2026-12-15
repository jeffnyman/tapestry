# Tapestry: design outline

The wraith is caught in a hell of its own making: short rooms that loop. When a room's thread burns out, time goes back to the start, and every earlier loop returns as a past self, an echo doing exactly what you did. Getting out means planning a loop so that it becomes the help you'll need later.

The echo rooms are the game (`src/echo/`: `rooms.ts` holds the rooms, `echo.ts` the loop). This document is the plan and the record of what's built. Decisions are marked as decided; everything else is a draft to react to.

## Rules (decided)

1. **Short rooms.** Each room fits on one screen and is built around challenges that need your past selves.
2. **The loop.** A thread burns down across the top of the screen. When it runs out, time returns to the start of the room and every earlier loop replays as a ghost. Each room has its own fixed thread length, part of that room's design. There's no key to end a loop early.
3. **Ghosts are echoes.** They do exactly what you did. Nothing in the present can touch them, block them or change them. There are no paradoxes. A ghost even walks its old path over a bridge that has since broken: it floats, as an echo would.
4. **The past acts on the present, never the reverse.** A ghost can press a plate, break a bridge or take a spark, and the room reacts. Nothing you do now changes what a ghost does.
5. **Everything else starts over with each loop.** Doors, saws, ferries, lifts, bridges and sparks are back as they were at the start, so you and your past selves share the same rhythm.
6. **Dying restarts the current loop,** past selves included. It costs a few seconds, never progress.
7. **Letting go.** R forgets every past self in the room and starts it over. It's always there if you've locked yourself out of a solution.
8. **The ending weaves only your own path.** The past selves were you, so every loop you lived is a pass through that room's row in the cloth. Rooms where you struggled are thick with threads, and weave slowly: each row takes as long as the time you spent in that room says, every attempt counted (added 2026-12-13), so the rooms that held you are still weaving after the ones below them are done.

Rule 4 gives the "past self who gets in your way" without changing the past. Take the spark in loop 1, and from then on your ghost takes it before you can. Run over the crumbling bridge, and your ghost breaks it ahead of you. You have to plan what your past self *shouldn't* do, or let go with R. That's the theme made literal: you are trapped by your own past actions, and you get out by seeing them clearly.

### Hints (decided)

Each room shows its name bottom-left and a short line bottom-right. The line names controls or a new rule, the first time it matters, and nothing more. Puzzles leave players to work out *why* something happens; the room shows its workings honestly instead (see below). Several rooms have no line at all.

## How a room shows its workings

- **The thread** across the top burns down; a small dot per past self sits before it. When it runs out the screen flashes softly and time goes back.
- **Threads in the room** tie each plate to what it moves, brighter while someone stands on it. A solid thread means "while held"; a dashed one means "while free" (a door open only while the plate is free, saws that stop while it's held).
- **Past selves** are pale and see-through, the oldest faintest.
- A door tied to the thread itself (room 3) has a line running straight up to the thread.

## What ghosts interact with

| Element | With ghosts | Status |
|---|---|---|
| Plates (held / free) | Open doors and sink spikes while anyone stands on them, or only while no one does (dashed thread) | built |
| Doors, spike strips | Moved by plates; slide into the floor | built |
| Saws, ferries, lifts | Start over with each loop, so ghosts and you share their timing. Ferries and lifts rest a second at each end. A plate can drive one: a lift that runs only while held, saws that stop while held | built |
| Crumbling bridges | Each tile falls a moment after anyone's step (you or a ghost) and stays down until time loops. Following a ghost that crossed first only works if you're within a few frames of it | built |
| Sparks | One more jump in the air, for whoever touches it first, ghost or you; gone until time loops | built |
| Switches | Flip every time anyone steps on them (jumping over doesn't count), so how many ghosts cross matters | built (rooms 22, 23, 25) |
| Heavy plates | Need two bodies at once; one slab per body, lit as each is stood on | built (rooms 20, 21, 25, 27) |
| Gems | Back each loop; whoever touches it first takes it, ghost or you; counts only if you leave holding it, and is woven in as a bead | built (every room but 11, 13 and 29) |

### How many past selves (partly decided)

A room keeps at most **six** past selves (three until 2026-12-12); when a seventh loop ends, the oldest quietly fades. No room needs more than three, so the cap only matters after mistakes: a messy run's past selves pile up and get in the way (taking sparks and gems, flipping switches, breaking bridges early) until R clears them, or until they fade six loops later.

Decided 2026-12-11: a *small, visible* limit per room, only in rooms built around it. The room's loom holds N threads, shown as N empty pegs beside the dots before the thread; each past self fills one, and when they're full the oldest unravels. A loom that holds one thread means each new loop replaces your past self instead of adding to it, so one past self has to do everything, in order. Rooms without a loom keep the quiet limit (now six) and show no pegs. The limit shrinks through chapter 6 (three, two, one) to none in the final room, where you walk out with no past selves at all: the limit becomes the shape of the ending. Showing the limit of three everywhere was rejected: it almost never matters, and using it means waiting out three loops, which R already does instantly.

## Rooms built (1–29)

Thread lengths are in seconds. "Past self" means the loop before; rooms needing more say so.

| # | Room | Thread | The idea | Hint line |
|---|---|---|---|---|
| 1 | Waking | none | Steps up to a high ledge; the last rise needs the double jump | ← → to move. ↑ to jump, and again in the air to jump higher. |
| 2 | Thread | 20 | A short climb up pillars while the thread burns; most leave before it ends | The thread above is burning down. |
| 3 | Again | 8 | The exit door is tied to the thread itself: it falls once time has looped and a past self walks beside you | When the thread burns out, time goes back to the start. |
| 4 | One | 9 | A past self holds the plate that opens the exit door | Your past self does exactly what you did. |
| 5 | Two | 8 | Two plates (one on a wall shelf): a door and a spike strip. Two past selves | Every past self returns. (R starts the room over.) |
| 6 | Timing | 9 | One plate opens door 1 and closes door 2: the past self holds it until you're through, then steps off | One plate can open one door and close another. |
| 7 | Relay | 8 | Plate b is behind door 1 (plate a): one past self holds a so another can reach b. Three loops | Every loop you live comes back. |
| 8 | Errands | 13 | In: a held and b free. Out: b held. One past self holds a, then crosses to b | (none) |
| 9 | Ferry | 16 | A ferry over spikes; the plate is on a perch reachable only from the ferry (10 tiles from the bank) | Everything in the room starts over with each loop. |
| 10 | Lift | 16 | A past self holds the plate that drives your lift up to the high shelf | Some things move only while someone holds them. |
| 11 | Stillness | 14 | Three saws in step in a low tunnel; a past self stops them while they're up in their slots | Even a saw can be made to wait. |
| 12 | Both Hands | 18 | Lift and saws together: two past selves, or one that holds the lift plate and then stops the saws | (none) |
| 13 | Crossing | 14 | The ferry through a tunnel with two saws; a past self on the bank stops them | (none) |
| 14 | Crumble | 12 | A crumbling bridge to the exit, plate on this side. Explore the bridge first, and your past self breaks it ahead of you | A floor that breaks stays broken, until time goes back. |
| 15 | Spark | 14 | The exit ledge needs the spark. Use it in your first loop, and your past self takes it first | A spark gives one more jump, to whoever touches it first. |
| 16 | After You | 16 | The plate is across the bridge: your past self must cross late, so you can cross first | (none) |
| 17 | Patience | 16 | One spark, needed by your past self (to the plate) and by you (to the exit): it must take it later than you | (none) |
| 18 | Last Step | 18 | Across the bridge is the plate, above it the exit and the spark: cross late, and leave the spark alone | (none) |
| 19 | Footing | 12 | A crumbling bridge over spikes, with a gap to jump. Door 1, where the bridge begins, is open only while the plate behind you is free; door 2, partway along, only while it's held. A past self must step back onto the plate after you're through door 1 and before you reach door 2, and you can't wait on the bridge: arrive early and the floor falls from under you. Crossing straight, the past self can step on anywhere from about 0.5 s to 2.5 s into the loop, and hopping onto fresh tiles buys more | (none) |
| 20 | Weight | 10 | A heavy plate opens the exit door. Alone it won't hold; with your past self it holds, but step off and it lets go. Two past selves hold it while you leave. Three loops | Some plates need two. |
| 21 | Three | 14 | The heavy plate is on a wall shelf and opens door 1; behind it, plate b opens the exit. Two past selves on the shelf, a third on b: four loops, three past selves at once | (none) |
| 22 | Switch | 10 | In order: a switch, a plate, door 1 (the plate), the exit (open while the switch is on). The past self who holds the plate flips the switch on going by; walk over it yourself and you flip it back off. Jump it | A switch flips each time anyone touches it. |
| 23 | Even | 14 | The switch is in a low tunnel everyone must walk through, with no room to jump. Whoever ends up past it has crossed it an odd number of times, so it's on only if an odd number of you go through: you and the past self on the plate make two, so a third must come along. Three loops. (Changed from the draft's two switches, which two loops could solve by jumping, repeating room 21) | (none) |
| 24 | One Thread | 12 | The loom holds one (one peg). Plate b, by the left wall, opens the exit door; plate a sinks a spike strip ten tiles long, too long to jump. One past self must hold a while you cross, then walk back to b while you reach the door. A second past self would make it easy, but the first unravels. About 6 s to spare after a 3 s wait on a | This loom holds only one thread. |
| 25 | Many | 18 | Room 10's lift and shelf. The lift runs only while two hold the heavy plate, which is under the shelf past a low tunnel with a switch (no room to jump); the shelf's door is open while the switch is on. The two on the heavy plate both crossed the switch, and you ride the lift without crossing it, so a third past self must walk through and stay. Four loops, three past selves, every piece of chapter 5 | (none) |
| 26 | Loosening | 20 | Chapter 6 begins: Relay with a ferry, plenty of time, and three pegs showing. Plate a opens door 1; plate c on the near bank runs the ferry; plate b across the spike pit (ten tiles, too far to jump) opens the exit. One past self for each, then you ride across, with about 8 s to spare | (none) |
| 27 | Two Left | 20 | Room 10's lift and shelf, but the lift runs by itself (starts at the top, comes down, rests, carries you up). On the shelf, a heavy plate by the exit door. Two pegs: two past selves ride up and stand on it, exactly as many as the loom holds, then you walk out, with about 10 s to spare | (none) |
| 28 | Last Echo | 20 | A wide, quiet room with one low step. One peg: one past self holds the plate by the start, and the door at the far end opens. The last time you need your past. About 16 s to spare | (none) |
| 29 | Release | none | No thread, no pegs, no past selves of its own: an easy walk to the exit over one low step, opened by Ecclesiastes 1:9 (“no new thing under the sun”). As you walk, the past selves of every earlier room appear, faint, where they stood when you left that room (or, for a room you didn't play this session, on its plates), and drift into you, the earliest rooms first, each room's arrival a quiet note a step higher than the last. Timed so that walking straight to the door, the last arrive as you reach it. The user's image: "your past selves all coming back to roost in you" | (none) |

Rooms 14 and 15 expect the player to make the mistake first; the room is about noticing it.

## Chapters

Chapters are a design tool; players won't see them. Timing gets gentler as the game goes on, and the thinking gets deeper.

1. **Alone** (1–3, built). Movement first, then the loop arrives safely, with nothing to solve: the thread burns down, time loops back, and there you are, a past version of you walking the room.
2. **Echo** (4–8, built). One plate, one door, one past self; then two at once; then a past self whose path depends on another (Relay), and one doing two jobs in sequence (Errands).
3. **Timing** (9–13, built). Moving things start over with every loop, so you and your past selves share their rhythm: ferries, lifts and saws, some driven by plates.
4. **Consequence** (14–19, built). The past gets in your way: sparks already taken, bridges already broken. You learn what your past self must *not* do, and when it must do things *later*. It ends with Footing (19), where a crumbling bridge you can't stand still on makes you time your crossing to your past self (added 2026-12-12 at the user's request, to use crumbling floors as a race).
5. **Many** (20–25, built). Three past selves and longer chains of help, with two new pieces, heavy plates and switches, and the loom that holds only so many threads.
6. **Release** (26–29, built). Generous timing and gentle rooms, while the loom holds fewer and fewer threads. The final room has no thread: you walk out alone, and the tapestry is woven.

That's 29 rooms, all built. The ending follows whichever room is last, with one tapestry row per room, and the colors spread across however many rooms there are, so adding rooms needs no other change.

## Chapters 5 and 6: what they added

- **Heavy plate** (built). A plate with `need: 2`: it holds only while two bodies stand on it (you and a past self, or two past selves). It's split into two slabs, each sinking and lighting as someone stands on it, so one body visibly isn't enough; the glow comes when both are held. Its thread is doubled.
- **Switch** (built). A small lever on the floor that flips each time anyone steps onto it, you or a past self, and stays as it is between touches; like everything else it starts each loop off. It leans right and glows while on; its thread to its door is bright while on. Jumping over it doesn't flip it. How many past selves cross it, and whether you do, decides how it ends up. A gate names it like a plate (`plate: 's'`, 'pressed' = on).
- **The loom's limit** (built, decided above; first used in room 24). A room's `loom: N` shows N pegs (rings) by the thread, each filled while a past self is there. When a loop ends with them full, the oldest unravels where it stood when the loop ended, where it was doing its job: it lifts and fades while loose threads drift up from it, with a soft falling sigh. Rooms without `loom` keep the quiet six, no pegs, no unravelling. In dev, `?loom=N` gives any room a loom of N to try it (the checks play Relay with `?loom=1`, which can't be solved, and `?loom=2`, which can).
- **The quiet limit raised to six** (decided 2026-12-12). The user wondered about letting a messy run's past selves pile up instead of the oldest quietly fading. In dev, `?keep=N` / `?keep=none` changes the quiet limit (`npm run rooms -- --keep none` runs every check that way). Findings: no room without a loom needs more than three bodies to hold all its plates at once, so extra past selves can't open anything three couldn't; every check (243) passes with no limit. With six past selves the room still reads (you're the brightest), but the row of dots before the thread reaches the screen's left edge, so no limit at all would need another way to show the count. Decided with the user: six, which fits the dots (spaced a little closer for it) and lets a mess be felt.

### Passages (decided)

Spaced roughly evenly through the rooms, not tied to chapters: rooms 1, 4, 7, 10, 13, 16 and 18 kept the places they had in the old levels, then Anne Rice at 22 (Switch), Eliot's "Hell is oneself" at 25 (Many, the end of the hardest chapter), the second MacAvoy at 27 (Two Left), and Ecclesiastes at 29 (Release), just before the ending. All are in place. On 2026-12-15 the user's own four passages (Life, Destiny, Fate, Death), the longest in the game, were replaced with short public-domain quotations: Milton's "The mind is its own place" at 4, Marcus Aurelius's river of time (George Long's 1862 translation) at 10, Marlowe's "Why, this is hell, nor am I out of it" at 18, and Ecclesiastes 1:9 at 29. The ending's loom line, the user's own and the source of the title, stays.

## Gems (twenty-six built)

One optional gem per room is the aim. Decided 2026-12-12 with the user: a gem is woven into its room's row of the tapestry as a glass bead, not spent as spare thread (the rooms are generous already, so spare thread would rarely matter, and a bead can't upset any room's balance). The rules follow the sparks, so players already know them:

- **Each loop, the gem is back** in its place.
- **Whoever touches it first takes it,** a past self included. A past self that took it in its loop takes it again at the same moment every replay, so exploring for the gem in loop 1 means your past self steals it in loop 2 (the user: "if I don't re-grab the gem, my past self who did grab it takes it away from me").
- **It counts only if you're holding it when you go through the exit.** You can't take it early and leave in a later loop: that earlier you is now a past self, and keeps taking it. Dying or R puts it back.
- **Signals:** a bright burst and a rising glassy chime when you take it, and a small bead after the room's name while you hold it; a faint burst and one dull note when a past self takes it.
- **Every room must still be comfortable without its gem,** and a gem's check proves both that the obvious route doesn't take it and that the intended way does.

Built so far: one per chapter first, then the rest of chapters 1–6:

| # | Room | Where | The challenge |
|---|---|---|---|
| 1 | Waking | High over the middle block | Movement: a plain jump falls short; the double jump the room teaches passes through it |
| 2 | Thread | High over the gap between the second and third pillars | Movement: the climb passes under it; a double jump straight up from the second pillar's edge takes it, drifting onto the third |
| 3 | Again | On top of the middle step | The first lesson in stealing: grab it in your first loop and your past self takes it again in the next, so beat your earlier self there |
| 4 | One | On the plate | Your past self takes it the moment it arrives: make it late (it still opens the door in time) |
| 5 | Two | High off the right edge of the shelf with plate b | Out of reach from the floor: up onto the shelf, hop off it to the right through the gem, and on across the spikes (about 3 s to spare on the check's route, the tightest gem so far) |
| 6 | Timing | On the plate | Beat your past self to the plate; it must still arrive before you reach door 1, and step off before door 2 |
| 7 | Relay | Behind door 1, on the way to plate b | The second past self takes it on its walk to b unless it sets off late |
| 8 | Errands | High in the chamber where you wait for the last door | Movement: a double jump while you wait |
| 9 | Ferry | High above the perch | Reachable only from the perch: in your final loop, follow your past self up off the ferry, take it, then leap from the perch to the far bank (about 4 s to spare) |
| 10 | Lift | High beside the top of the lift | Out of reach from the floor or the lift at rest: as your past self's lift nears the top, hop off its left edge and curl back onto the shelf |
| 12 | Both Hands | High above the top of the lift | A short detour once you're up; kept light because the room is hard |
| 14 | Crumble | Under the bridge, near its start | Nothing reaches it but a falling floor: stand on a tile until it drops with you, take the gem on the way down, and air-jump back up onto the tiles still standing, then keep moving |
| 15 | Spark | On the plate | Beat your past self to the plate, then climb with the spark as before |
| 16 | After You | High over the middle of the bridge | Jump for it as you cross, but forward: a jump in place lands where the tile has already gone |
| 17 | Patience | High above the exit ledge | A short detour once you're up; the spark is puzzle enough |
| 18 | Last Step | High over the plateau | A double jump on the way to the spark |
| 19 | Footing | High over the gap | The hop over the gap passes under it; a double jump takes it, and you must still keep moving |
| 20 | Weight | High in the middle of the room | Movement: a double jump on the way out while your past selves hold the door; a plain jump falls short |
| 21 | Three | High above the wall shelf | Out of reach from the floor: in your final loop, follow your first two past selves up, double jump, then down and out through both doors |
| 22 | Switch | High over the switch | The room's own jump passes under it: double jump over the switch, and land past it, not on it |
| 23 | Even | In the tunnel past the switch | The first one through takes it: both past selves must set off late, and the switch still ends up on |
| 24 | One Thread | High over the middle of the spike strip | A double jump as you cross, while the spikes are down |
| 25 | Many | High over the shelf, near the ceiling | A jump on the way to the door; kept light because the room is hard |
| 26 | Loosening | High over the middle of the spike pit | A double jump from the ferry; the ferry doesn't carry you through the air, so steer to land back on it |
| 27 | Two Left | Under the shelf, the other way from the lift | The way you came in leads away from it: there's time to fetch it while the lift comes down, back a good second before it rests |
| 28 | Last Echo | On the plate | Room 4's idea one last time, as a bookend: take it back from your past self |

Rooms 11 (Stillness) and 13 (Crossing) have no gem: both are narrow saw tunnels with no good spot. A gem on the plate in 11 can't be taken without stepping on the plate, which pauses the saws and shifts their cycle, so your past self then stops them down in the tunnel; and in 13 a hop into a saw slot touches the stopped saw. Either room could get a gem later with a small addition to its layout (a ledge for a movement gem).

Chapter 5's rooms are mostly bare floors, so most of its gems are movement ones; a gem on a past self's path there would mean racing it from the same start, which you can at best tie. Room 29 (Release) has no gem on purpose: it's the quiet walk home, with no thread and no past selves of its own to race. The best gem spots are where a past self's job takes it over the gem, so the gem can only be had by a different solution.

## How rooms are built and checked

**Design rules learned so far:**

- Each room is built around one idea, so a player who gets stuck is stuck on a thought, not a jump.
- **Thread lengths allow cautious play:** a past self that waits longer than needed, or lets a saw cycle pass, still leaves a few seconds to get out (rooms 4, 8, 10, 11 and 12 were lengthened for this).
- **Wall jumps climb any wall almost to the ceiling,** and a careful climber (wall jumps only, keeping the air jump) can then jump away and double jump about 8 tiles out from it. Anything meant to be reached another way (a lift, a spark) stays at least 11 tiles from a climbable wall. (The first estimate, 4 tiles, came from loosely timed test jumps; the room checks found the real reach, and rooms 10 and 12 were rebuilt with their shelves 11 tiles out.)
- **A full running jump plus a double jump carries about 7 tiles across, and rises about 7¼ tiles.** A place meant to be reached only by ferry or lift stays further than that from any ledge, including the top of a resting lift (room 9's perch was moved to 10 tiles from the bank; room 12's shelf is 8 tiles above its resting lift).
- **Leave headroom.** A full jump from a ledge close to the ceiling hits it and falls short (room 10's shelf was lowered for this).
- **Sparks sit where a double jump peaks.** Taken lower, while the air jump is still unused, a spark is wasted.
- **Ferries and lifts rest a second at each end,** so stepping on and off is never a timing test.

**What each room is checked for:**

- Its solution, played in real time, including the cautious version where it matters.
- The shortcuts it must not allow: going alone, wall climbing, jumping past the mechanism.
- In consequence rooms, the mistake: that it really does cost you the room.
- Every screen it touches, looked at (title, passage, room), not just its state.
- Jumps in these checks are *held*, as a player holds them; the game cuts a jump short when the key is released early, so scripted taps understate what a player can reach.

**Running them:** `npm run rooms` plays every room in real time in a headless Chrome, with its own dev server, and reports each check as ok or FAIL (exit code 1 on any failure). It covers every room's solution, the shortcut and mistake probes, the cautious runs of rooms 8 and 12, the title screen and the ending. It takes a few minutes, three rooms at a time; `--rooms 9,14-18` checks only some, `--shots DIR` saves screenshots. Run it after changing any room, or the movement, or the loop. The checks are in `tools/rooms/check.mjs`, one entry per room: when a room is added, add its solution and its probes there too. Moves run inside the game one step at a time, through a small hook in the game loop (`gc.onStep`, unused by the game itself), so a busy machine can't change what happens; timing key presses from outside in milliseconds proved flaky. Screens still need looking at; the script checks state, not how things look.

## Playing and testing

- The plain address opens the title screen; a click or any key starts room 1. (Keys with other jobs don't: M mutes, 1–4 set graphics quality, ~ opens the console. Nor does a click on the speaker icon.)
- The speaker icon, top right, is the mute button: click it or press M. A faint M beside it on the title teaches the key. The choice is remembered between visits. (A page can't see the computer's own volume, so the icon shows only the game's setting.)
- **Saved progress** (added 2026-12-13): going through an exit saves the journey in the browser: the room you're now in, each finished room's thread (for the tapestry) and where its past selves stood (for the last room's homecoming). Coming back, the title says "Continue", with the room's number and name beneath, and a key or click goes back to the start of that room, with its passage if it has one. Progress inside a room isn't kept: its loops start again. N, or a click on "N to begin again", asks once ("N again to unpick it all and begin again") and on the second press forgets everything and starts room 1; any other key just continues. A save made at the ending stays, so the tapestry can be seen again. Points are rounded to whole pixels (a room is a few KB); a journey too big for the browser's storage is thinned until it fits. The code is `src/save.ts`.
- `?room=N` skips the title and starts on room N, and neither loads nor saves progress; one past the last room (`?room=30`) opens the ending. The console's `onward` skips to the next room.

## Not built yet

- Maybe gems in rooms 11 and 13, with small layout additions (see Gems).

## What carries over from the old game

Kept: the wraith and its movement (with the forgiving double jump, and wall jumps), backgrounds and palette, passages, the console, the woven ending. Reworked for the loop: the old power-up (now the spark) and crumbling blocks (now bridges), which no longer come back by themselves; the tapestry, which now weaves one row per room, a pass per loop of the attempt that solved it. Removed (2026-12-11): the 29 levels from Triangle: Back To Home and everything only they used (`?classic`, `?level=N`, ice, fans, gems, resting pegs, walking back to the previous level, the scrolling camera, the old cave backdrop, and the playtest search bot). A backup of the project from just before is at `../tapestry-before-classic-removal-2026-12-11.tgz`.
