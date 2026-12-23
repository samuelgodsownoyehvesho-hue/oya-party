# OYA! PARTY

A sunlit 3D browser multiplayer party game inspired by everyday Nigerian street, market, rooftop, and compound life — built with **Three.js**, **TypeScript**, **Vite**, and a lightweight **Node.js WebSocket** room server.

- **44 unique 3D minigames** across 6 categories (*Street*, *Sports*, *Territory*, *Hustle*, *Chaos*, *Brain*) — zero repeats per party session.
- **6 sculpted, rigged animated 3D characters** (*Aunty Sade*, *Dr. Amara*, *Kola Dispatch*, *Oga Musa*, *Zainab Fresh*, *Tobi Alté*) with `idle`, `walk`, `run`, `jump`, and `wave` animations.
- **2–4 player online private rooms** via shareable `/?room=CODE` invite links, plus automatic **AI bots** filling open seats for instant solo play.
- **Desktop & mobile ready** — `WASD` / `Arrow Keys` + `Space` on desktop, responsive touch joystick + Action button on mobile, and Web Audio procedural SFX.

## Quick Start

```bash
npm install
npm start
```

Open `http://localhost:3001` in your browser. Share the room invite link (`http://localhost:3001/?room=CODE`) or open multiple tabs to play together in real time.

### Development

```bash
# Terminal 1 — WebSocket multiplayer server
npm run server

# Terminal 2 — Vite dev server with HMR
npm run dev
```

## Asset Credits

All 3D character and world prop `.glb` models are sourced from [Grab3D](https://grab3d.com/) under the **CC0 1.0 Public Domain** license.
