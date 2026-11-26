# Plan: Black Horizon

## Goal

A complete, zero-build, zero-asset 3D naval action-adventure in Three.js r187 that runs from GitHub Pages: sail a brigantine on a physically driven sea, fight with rolling broadsides and four shot types, and play three modes (Open-Sea Voyage, Cursed Armada, Maelstrom Gauntlet).

**Done means:** every mode playable start to finish; unit and e2e tests green; screenshots reviewed in every weather state; README with controls, architecture and deployment.

**Out of scope:** multiplayer, saving mid-battle state, gamepad support (a follow-up).

## Milestones

| # | Milestone | Status |
|---|---|---|
| 1 | Pure simulation core in `js/core/` with unit tests: waves, sailing polar, ballistics, economy, AI, FABRIK, cloth, weather, modes | Done |
| 2 | Sea and sky shaders sharing one sky function; procedural archipelago and Port Tortuga | Done |
| 3 | Shipwright (lofted hulls, sails, guns, figureheads), `Vessel` physics, player and enemies, Kraken | Done |
| 4 | Combat and FX: ballistics, kegs, particles, plumes, splinters, shake, hit-stop, aim ribbon | Done |
| 5 | Web Audio: ambience, guns, impacts, thunder, generative score | Done |
| 6 | HUD, shipwright modal, compass, spyglass, guide, help, three modes | Done |
| 7 | E2E tests, screenshot review, README, CI and Pages | Done |

## Risk register

| Risk | Mitigation |
|---|---|
| CPU buoyancy drifts from the GPU surface, so ships float above or below the waves | One packed wave set (`packWaves`) feeds both the shader and `heightAt`; a unit test checks the inversion to 3 cm |
| Gerstner crests fold into loops in storms | Steepness normalised so Σ Q·k·A ≤ 0.95, unit-tested across sea states |
| Frame-rate and GC stutter with many ships and particles | Fixed 60 Hz step, instanced projectiles, splinters and particles, scratch vectors, a fixed light pool (no shader recompiles) |
| SwiftShader in CI is slow | `?lowfx=1` drops pixel ratio, ocean density, shadows and particle counts; the debug API `advance()` runs the sim without rendering |
| The esm.sh CDN is unavailable | The fault screen explains it; the README documents vendoring Three.js locally |
| `requestAnimationFrame` stalls in background tabs | The guide's waits use a `setTimeout` fallback; the sim only advances on real frames or `advance()` |

## Decisions

- **No bundler (ADR 0001).** ES modules plus an import map, as the brief requires. The `js/core/` modules have no Three.js import, so Node can unit-test them.
- **One `Vessel` class** for the player and every enemy, so buoyancy, damage and sinking behave the same for everyone.
- **Own post pass** (one full-screen shader for aberration, damage vignette, curse grade and grain) instead of the addons `EffectComposer`, to keep the dependency to `three` alone.
- **The sea's skirt** is concentric square rings that share the inner grid's edge vertices exactly, so there are no T-junction cracks; wave amplitude fades out with distance so the coarse rings never alias.

## Follow-ups

- Gamepad controls.
- A minimap or chart table screen.
- Fully vendored Three.js for offline play.

## Release 2 (polish, immersion, persistence)

| # | Milestone | Status |
|---|---|---|
| 8 | Captain's Logbook: profiles, ranks, auto-save, export/import (`js/data/profileManager.js`, unit-tested) | Done |
| 9 | Crew shanties with context triggers, lyric banner, M/N (`js/audio/seaShanties.js`) | Done |
| 10 | Close-up craft: rigging, helm, rudder, ensign, deck furniture, crew, grapnels | Done |
| 11 | Cinematic cameras and 0.35× tracking (`js/camera/cinematicCam.js`) | Done |
| 12 | Distance detail, horizon life, unified fog, sky-reflecting water | Done |
| 13 | Headless verification (`tests/e2e/upgrade.spec.js`, `tests/smoke.mjs`) | Done |
