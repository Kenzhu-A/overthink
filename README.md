# Wickward
A lantern-lit stealth game where an AI Director rewrites the hunter as you play.

## Run
`npm install`, copy `.env.example` to `.env`, add `GEMINI_API_KEY` and `GROQ_API_KEY`, then `npm run dev`. `npm run build` type-checks and bundles. On Vercel, set the same two variables. Never commit `.env`.

## AI
`gemini-3.5-flash-lite` first; Groq `openai/gpt-oss-20b` on error, 429 or a 4.5s timeout; `src/game/director.ts` if both fail or offline. Zod clamps every value. Answers are cached by seed, night, district and playstyle.

## Architecture
`api/director.ts` endpoint; `src/game/`: `engine` (fixed-step simulation), `renderer` (canvas), `worldGen` (seeded map), `audio` (Web Audio), `schema` (contract), `director` (client + fallback), `meta` (modes, Codex, sharing). `src/App.tsx` and `src/Screens.tsx` hold the UI.

## Modes and controls
Daily Tide (UTC date seed, streak), Deep Descent (endless nights), Blind Wick (one wick, harsher relics, double stamps).
WASD/arrows move, Shift run, Space chime, E light or take, 1/2 pick relic, F or right-click flare, Tab Director Feed, P pause, R restart after a run. Touch: drag to move, on-screen Light and Chime.
