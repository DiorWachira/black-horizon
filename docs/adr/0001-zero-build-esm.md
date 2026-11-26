# ADR 0001: Zero-build ES modules with an import map

- **Status:** accepted (2026-11-26)

## Context

The brief asks for a GitHub Pages–ready repository with no build step and no external assets other than Three.js from a CDN. The game still needs real logic tests.

## Decision

- Ship plain ES modules. `index.html` declares an import map pointing `three` at `https://esm.sh/three@0.187.0`.
- Keep all rules and maths in `js/core/` with **no** Three.js import, so `node --test` can exercise them directly.
- Implement the single post-processing pass by hand rather than importing `three/addons` (fewer moving parts, one CDN dependency).
- E2E tests run Playwright against a static server with SwiftShader and drive the game through `window.__bh`.

## Consequences

- No minification and no tree-shaking; the CDN serves Three.js already minified, and our own code is about 450 KB unminified, loaded in parallel.
- Offline play needs a vendored copy of Three.js (documented in the README).
- Contributors can edit and refresh; there is nothing to compile.
