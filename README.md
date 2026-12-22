# OVERTHINK

A small, cozy-tense pixel platformer about climbing out of your own head. Dig through clutter, cross
the silence of an unanswered message, outrun a deadline, and light a lantern for every small win.

## The problem

Overthinking rarely feels like one big problem. It is a pile, a silence and a clock, all at once, and
advice does not help much while you are inside it. OVERTHINK turns each of those feelings into something
you can walk through, push back on, or talk to.

| What it feels like | In the game | What you can do about it |
| --- | --- | --- |
| Too much to do, nowhere to start | **Messy Floor**: piles of old tasks and laundry | Dig one block at a time; every pile becomes scrap you can build with |
| No reply, so you fill the silence yourself | **Unread District**: ledges that fade if you freeze on them, buzzing PINGs | Keep moving, brace a ledge, mute the noise, or park it for LATER |
| Time running out | **Deadline Shaft**: heat rising from below | Break it into smaller pieces; valves and switches push it back down |
| Progress that never feels like enough | **Small-Win Lanterns** | Each one stays lit for good, and can always be collected later |
| The voice that says "just start tomorrow" | **Thought Spirits** guarding each gate | Answer back. What you say decides how the spirit changes the room |
| One specific worry you cannot put down | **Worry Board** | Type it, and it becomes a room you can finish |

## Ways to play

Story Climb is the default and has no clock. The other two sit behind the mode pill on the title and the elevator.

- **Story Climb**: the bedroom, three floors, and up to four rooms made from your own worries.
- **Daily Climb**: three remixed floors built from today's UTC date, the same for everyone. Ends with a time and a
  spoiler-free emoji grid to share. The clock waits while you answer a spirit, and there are no streaks.
- **Endless Summit**: new floors under a slowly turning sky. Run out of Flow and it says "Paused at Floor X"; `R` tries
  that floor again, and the climb is still there tomorrow.

A faint cyan **Best** ghost walks your fastest run of each story floor and of today's climb. Turn it off in the pause menu.

## Controls

| Key | Action | Key | Action |
| --- | --- | --- | --- |
| A / D, arrows | Move | E | Interact, talk |
| Space, W, Up | Jump | M | Mute pulse |
| J, left-click | Dig, swat, place | R | Back to checkpoint |
| K, right-click | Place a block | Tab | AI Log |
| S (hold) | Aim down | Esc | Pause, close |

At a spirit, `1` and `2` pick a comeback and `Enter` lets you type your own. Game keys are off while you type.

## A 90-second demo

Clear floor 3 once beforehand, so the bedroom window is ready for the ending.

1. **Pin a worry.** Play, walk right to the corkboard, press `E`, pick "Thesis slides due Friday", then Enter room.
2. **Show the receipt.** Press `Tab`: which model answered, how fast, its JSON, and what it changed. `Tab` again.
3. **Climb to the gate** and answer the spirit. Watch the reply rebuild the doorway, then walk out for the small win.
4. **Take the elevator**, open the mode pill, and show today's Daily Climb.
5. **Open the window** in the bedroom. Every lantern you have lit is a lit window in the city.

## How the AI works

One serverless function, `api/director.ts`, with three actions. It never blocks play: you can walk away while a spirit
thinks, and lighting a floor's lanterns opens its gate without any AI at all.

| Action | When | What it changes |
| --- | --- | --- |
| `spirit_react` | You answer a Thought Spirit | A golden step, a plank bridge, a tool, or cooled heat and PINGs |
| `world_tweak` | You clear a floor or take the elevator | Ledge hold time, PING interval, heat speed, a whisper, a bedroom note |
| `compile_worry` | You pin a worry | A new playable room on the elevator |

```
browser ── /api/director ──> 1. Gemini  gemini-3.5-flash-lite   (4.5 s, shared with its backup, gemini-3.1-flash-lite)
   │                         2. Groq    openai/gpt-oss-20b      (3.5 s)
   │                         3. local rules, always available
   └── offline or no server: the same local rules run in the browser
```

Every answer is parsed with Zod, clamped to safe limits, then parsed again, whichever provider wrote it. The model picks
from a fixed list of outcomes; the engine does the building, so a strange answer cannot make a room impossible.
The Daily Climb does not ask the Director to tune its rooms, so its layout and hazards stay the same for everyone.

**When someone is not okay.** If a player's words sound like real danger, the game stops playing a character: fixed, kind
words replace the AI's, helplines stay on screen, and the gate opens anyway. A word list in English and Filipino catches
the clear cases before anything leaves the browser, and both models are asked to flag what the list misses. It is a safety
net, not a diagnosis, and it will not catch everything. Before launching, check the helplines in `src/game/care.ts`.

| File | Role |
| --- | --- |
| `src/game/aiContract.ts`, `aiClamp.ts` | Schemas for every request and response; limits and re-validation |
| `src/game/aiFallback.ts` | The local rules, shared by server and browser |
| `src/game/care.ts` | Spotting real danger, the fixed words, and the helplines |
| `server/` | Prompts, providers, failover, and the `npm run dev` plugin |
| `src/game/directorClient.ts`, `directorBridge.ts` | Fetch, cache and log; telemetry out, changes in |
| `src/game/remix.ts`, `climb.ts` | Seeded floors; rules, scoring and sharing for the replay modes |
| `src/game/save.ts`, `ghost.ts` | Everything kept in `localStorage`; the Best ghost |

## Run it locally

```bash
npm install
cp .env.example .env.local
npm run dev
```

Add your keys to `.env.local`, or leave them empty: the game is fully playable on the local rules. `npm run dev` serves
`/api/director` too, so the Vercel CLI is not needed.

```bash
npm run build     # type-check and production build
npm run verify    # every room solvable, every AI answer safe, every save readable (under a minute)
```

`npm run verify` drives the real movement code through every story floor, 60 worry rooms, the next 40 Daily Climbs and
several Endless ones. It does not simulate PING knockback or the speed of the heat.

## Deploy to Vercel

1. Import the repository. Vercel detects Vite, and `vercel.json` covers the function.
2. Under Project Settings → Environment Variables, add `GEMINI_API_KEY` and `GROQ_API_KEY`. Either one alone works too.
3. Deploy. If you change a key later, redeploy so the function picks it up.

Never prefix the keys with `VITE_`: that would ship them to the browser. The endpoint accepts short, validated requests
only and turns away calls made by other sites, but it has no rate limit, so keep an eye on your quota if the link gets around.

## Privacy

Progress, records and ghosts stay in the browser's `localStorage`. Words typed to a spirit or pinned to the board are sent
to the AI provider to shape the room, unless the game spots real danger in them first. They are never written to the save,
only kept in the open tab for the AI Log and its cache. "Reset save" clears all of it.
