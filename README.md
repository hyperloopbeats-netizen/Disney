# BreachLedger

A dark-fantasy siege action game for the browser, built with React, Three.js and Vite.
You lead a squad through a walled town, break enemy groups, switch formations and stances,
collect loot and spend Scrap on weapons and upgrades across a five-act campaign.

## Run it

```sh
bun install
bun run dev        # http://localhost:3000
```

`npm install` and `npm run dev` work too.

## Checks

```sh
bun run typecheck  # TypeScript, strict mode
bun run test       # simulation tests (node:test via tsx)
bun run build      # production build in dist/
```

GitHub Actions runs all three on every push to `main` and on pull requests.

## Controls

| Action | Default key |
| --- | --- |
| Move | W A S D or arrow keys |
| Cleave | Q or left click |
| Breach Slam / Rally / Volley | E / R / F |
| Dodge | Space |
| Brace (hold) | Shift |
| Formations | 1 to 4 |
| Stances | Z X V B |
| Recall wounded | H |
| Orders menu (formations, stances, recall) | G |
| Sanctum / Armory / Codex | I / U / C |
| Pause / Mute | P or Escape / M |

Every key can be changed in Settings, which also has volume and graphics quality.
On phones and tablets the game shows touch controls and starts at Low graphics.
The first match walks new players through the basics in three short steps.

## Code map

- `src/game/core/simulation.ts`: the fixed-step simulation's state, its step order and its public API.
- `src/game/core/systems/`: the simulation's systems, each a set of functions that take the simulation:
  `commander.ts` (player movement and attacks), `soldiers.ts` (squad and enemy AI, the boss),
  `combat.ts` (hits, projectiles, props, the gate), `spawning.ts` (match reset and spawns),
  `economy.ts` (shop, upgrades, hero XP) and `world.ts` (loot, orbs, telegraphs, story, match end).
- `src/game/core/mathUtils.ts`: shared math helpers.
- `src/game/core/hudSnapshot.ts`: the HUD data the simulation hands to React.
- `src/game/core/banking.ts`: saves a match's rewards once, salvaging items past the 40-item limit.
- `src/game/core/rng.ts`: the seeded random generator; the same level seed plays the same match.
- `src/game/core/spatialGrid.ts`: neighbour lookups for soldier separation.
- `src/game/core/keyBindings.ts`: rebindable keys.
- `src/game/core/ledger.ts`: the hash-chained ledger. Checkpoints are a save-integrity check, not anti-cheat: the save and the hash both live in the browser.
- `src/game/scene/`: Three.js rendering, models and effects.
- `docs/`: concept art and the original Godot C# design reference (not shipped with the game).
