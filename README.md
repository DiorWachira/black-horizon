# Curse of the Black Horizon

A complete 3D naval action-adventure that runs in the browser with **no build step and no asset files**. Every hull, sail, island, wave, cloud, particle and sound is generated in code with Three.js r187 and the Web Audio API.

Sail an 18-gun brigantine through a cursed Caribbean. Fight with rolling broadsides and four kinds of shot, slip past Royal Navy searchlights with your lanterns doused, raise sunken relics, face ghost galleons that rise out of emerald fog, and fight off the Kraken.

![A broadside at noon](docs/screenshots/broadside.png)

| | |
|---|---|
| ![Midnight bioluminescence](docs/screenshots/midnight.png) | ![Hurricane](docs/screenshots/hurricane.png) |
| ![Ghost captain in the Cursed Armada](docs/screenshots/armada.png) | ![The Kraken](docs/screenshots/kraken.png) |
| ![Port Tortuga shipwright](docs/screenshots/shipwright.png) | ![Title: three lanterns, three voyages](docs/screenshots/title.png) |

## Play

```powershell
npm start
```

Then open <http://localhost:5173>. Any static server works; there is nothing to build. A WebGL 2 browser is required (current Chrome, Edge, Firefox or Safari).

### Three voyages

- **Open-Sea Voyage (amber lantern).** Roam a seeded archipelago of twelve islands. Take bounties from the board (sink a Navy frigate, plunder a merchant, run down a smuggler, raise a relic, wake the Kraken), sail into Port Tortuga to dock, repair and refit. Every third relic raises a Cursed Ghost Galleon. The weather turns through noon, sunset, midnight and hurricane on its own; press **T** to change it.
- **Cursed Armada (emerald lantern).** Five named ghost captains, back to back, inside a storm ring that tightens around you. Later captains bring escorts, vanish into their fog and reappear on your flank, ram, and fire double volleys. The last fights inside a maelstrom.
- **Maelstrom Gauntlet (flame lantern).** Hold the rim of a whirlpool that pulls every hull inward while waves of cursed raiders, Navy frigates and ghosts come at you and the hurricane worsens. Your best wave is kept.

### Controls

| Key | Action |
|---|---|
| **W / S** | Sail trim: furled (0 %), half sail (50 %, tightest turns), full billow (100 %, fastest) |
| **A / D** | Helm to port / starboard |
| **Q / E** | Port / starboard broadside, rippling bow to stern at 45 ms per gun |
| **Left-click** | Fire the broadside on the side the camera faces |
| **Mouse** | Look around (click the sea to capture the mouse). Looking up raises the guns |
| **Right-click (hold)** | Spyglass: zoom, ship class, hull, sails, crew and loot |
| **1 / 2 / 3** | Roundshot / chainshot / grapeshot |
| **4 or Space** | Drop a powder keg off the stern |
| **F** | Grapple and board a ship whose crew has broken, or dock at Port Tortuga |
| **L** | Douse or light the lanterns (stealth at night) |
| **R** | Bow mortar (after the swivels-and-mortar refit) |
| **T** | Change the weather (Voyage) |
| **Esc** | Heave to (pause), settings, shipwright |
| **?** | The captain's book: controls, glossary, how the sea works, and the guided tour |
| Arrow keys | Turn the camera without a mouse |

On touch screens a helm pad and fire buttons appear.

### Tactical shot guide

| Shot | Best against | What it does |
|---|---|---|
| **Roundshot** | Hulls | Heavy damage, can start deck fires; holed ships flood, list and slow. Rare magazine hits freeze the frame for 65 ms and blow out the side |
| **Chainshot** | Sails | Shreds canvas (holes appear in the cloth), cutting speed and turning |
| **Grapeshot** | Crews | Five-ball spread, strong up close and weak at range. Break a crew's morale, then board with **F** for double gold and quick repairs |
| **Powder keg** | Pursuers | Floats astern, arms after a moment, and blows a fire-and-water geyser when a hull comes near (or when it's shot) |

Sailing tips: square sails are fastest on a **broad reach** (wind over the stern quarter). Pointing within about 30° of the wind puts you **in irons**: you stall and drift astern. Tack 45° either side of it. The **aiming ribbon** on the water swings as the hull rolls, so fire on the up-roll for range.

## How it works

### Folder map

```
index.html                 HUD, title, dialogs, import map
404.html                   GitHub Pages "lost at sea" page
css/styles.css             "Lamplight" design tokens and every component
js/main.js                 State machine, fixed 60 Hz loop, weather director, camera, input, the three modes, debug API
js/core/                   Pure simulation (no Three.js), unit-tested in Node
  waves.js                 Gerstner swells, heightAt() inversion, maelstrom vortex
  sailing.js               True-wind-angle polar, trim stages, steerage way
  ballistics.js            Ammo table, trajectories, damage, listing, boarding, broadside schedule
  economy.js               Shipwright tiers, livery, stats, validated save file
  ai.js                    Detection (lanterns, night, fog, searchlights), broadside tactics, leading
  ik.js                    FABRIK solver for the tentacles
  cloth.js                 Verlet sail cloth with tearing
  weather.js               Five atmospheric states and blending
  modes.js                 Ship classes, ghost captains, gauntlet waves, bounties
js/shaders/oceanShader.js  Gerstner vertex shader + fBm ripples, Fresnel, absorption, foam, Kelvin wakes, bioluminescence
js/shaders/atmosphereShader.js  Sky dome, sun/moon, god-rays, clouds, stars, lightning, rain, fog banks
js/world/archipelago.js    Islands, palms, sea stacks, watchtowers, relic buoys, Port Tortuga
js/entities/shipwright.js  Lofted hulls, gunports, masts, sails, figureheads, flags
js/entities/vessel.js      Buoyancy, sailing, heel, guns, fires, sinking, hit zones (shared by every ship)
js/entities/playerBrigantine.js  The player's ship: trim, lanterns, broadsides, kegs, refits, livery
js/entities/enemiesAndMonsters.js  Sloops, merchants, frigates, raiders, ghost galleons, the Kraken
js/combat/ballisticsAndFX.js  Projectiles, kegs, particles, splinters, plumes, rings, shake, hit-stop, aiming ribbon
js/ui/hud.js, guide.js, shipyardAndMap.js  HUD, first-run guide and help, shipwright, 3D compass, spyglass
js/audio/navalAudio.js     Web Audio synthesis: sea, wind, rain, creaks, guns, thunder, score
```

### The sea

- **Six Gerstner swells** (wavelengths 64 m down to 5 m) are packed once per frame by `packWaves()` from the wind direction and storm strength. The same packed numbers go to the GPU and to `heightAt()` on the CPU, so a hull floats on exactly the crest you see. Steepness is normalised so Σ Q·k·A ≤ 0.95 and crests never fold over.
- **The vertex shader** displaces a 240 × 240 grid (2 m cells) that follows the camera, snapped to whole cells so vertices never swim. Fourteen concentric square rings carry the sea to the horizon and share the grid's edge vertices exactly. It outputs analytic normals and the surface **Jacobian**.
- **The fragment shader** adds four octaves of gradient-noise ripples (with analytic derivatives) along the wind, then shades with Schlick **Fresnel** against the same sky function the dome uses, **Beer-Lambert absorption** from abyssal navy to turquoise reef shallows (island reefs are passed as uniforms), backlit **crest translucency**, a sharp sun glint or a broad moon path, **whitecaps** where the Jacobian compresses, **Kelvin wakes** (arms at 19.47°, transverse ripples and a bow wave) for up to ten ships, **bioluminescent** plankton stirred by hulls at night, lantern pools on the water, and horizon fog that blends into the sky.
- **Buoyancy** samples the surface at bow, stern and both beams every 60 Hz tick, then drives heave, pitch and roll through spring-dampers. Wind heel, turning heel, flooding list and broadside recoil are added on top. Bow slams throw spray.

### Weather

`core/weather.js` defines five complete light settings, and `main.js` blends between them: **Sun-bleached noon**, **Crimson sunset squall**, **Midnight starlight and bioluminescence**, **Hurricane tempest** (6 m seas, slanted GPU rain, forked lightning with distance-delayed thunder) and **Cursed emerald maelstrom**. The sky dome draws the gradient, sun and moon discs, Mie glow, god-rays through partial cloud, rolling fBm clouds lit from the sun's side, twinkling stars, lightning wash and the emerald curse band. Ghost galleons drag the curse with them as you get close. The environment map is the same sky, prefiltered with PMREM every few seconds, so brass and wet wood pick up the weather.

### Ships and combat

- Every hull is **lofted** from stations (square transom, full body, fine bow) with plank textures generated on a canvas, gunports with hinged lids and run-out guns, masts, yards that brace to the wind, booms that swing to leeward, and **verlet-cloth sails** that billow, luff and tear (chainshot holes are real holes in the mesh).
- Broadsides fire **bow to stern, 45 ms apart**. Each gun gets a muzzle flash with a real point-light burst from a fixed pool, a star-burst sprite, sparks, a smoke bank that drifts downwind, a shockwave ring and recoil. Hits throw splinters and smoke, and can start deck fires. Misses raise towering plumes. Magazine hits trigger a **65 ms hit-stop**. Camera shake is trauma-squared and pushed along the blast direction.
- Enemy captains spot you by lookout range (shrinks at night with lanterns doused, and in fog), searchlight cones, gunfire and damage. They close, hold you on the beam at their preferred range, lead their shots, steer off the rocks, and flee when wounded (merchants run sooner).
- **The Kraken** has six tentacles, each a 14-joint FABRIK chain with an S-curve ripple and a hooked tip. They rise, sway, wind up and slam the deck, or reach and grip the hull, which slows you and crushes the timbers. Shoot the glowing weak spots to kill each arm.

### Sound

Everything in `navalAudio.js` is synthesised: brown-noise surf that swells with each wave, hull wash scaled by speed, band-passed wind that howls with the gale, rain hiss, stick-slip timber creaks, cannon with distance delay (343 m/s), stereo position and wave-shaper drive, splintering wood, splashes, keg blasts, rolling thunder, the Kraken's bellow and a ship's bell. The score is generative and crossfades between an original 6/8 shanty in D Dorian, a battle ostinato with timpani and horn swells, and an eerie cursed drone with glass tones.

## Design

The interface concept is **"Lamplight"**: the HUD shows only what you could see by the lights aboard a pirate brigantine at night, and every colour is a real light in the world, each with one job. Amber is your own lanterns (your ship and readiness), emerald is ghostlight (the curse and the compass), flame is powder fire (danger), moonsilver is neutral and searchlight blue is the Navy. The full rationale is in [docs/DESIGN.md](docs/DESIGN.md).

Signature pieces: **gunport racks** whose lids swing open as each gun is loaded; a **32-point wind rose** with point-of-sail arcs; a real **3D brass compass** with a cursed emerald needle; the **spyglass** with chromatic aberration in a brass draw tube; **carved transom banners**; and a **lantern mode select** on the title. The first-run guide, "Spyglass sightings", looks at each part of the ship through a round brass-rimmed lens with a rope line to a lashed plank card.

### References and what each became

- [Mark Finch, "Effective Water Simulation from Physical Models", GPU Gems ch. 1](https://developer.nvidia.com/gpugems/gpugems/part-i-natural-effects/chapter-1-effective-water-simulation-physical-models): the six Gerstner swells, steepness limit and analytic normals.
- ["The Technical Art of Sea of Thieves", SIGGRAPH 2018](https://history.siggraph.org/?p=84316) and the [Atlas GDC 2019 water talk](https://gpuopen.com/gdc-presentations/2019/gdc-2019-agtd6-interactive-water-simulation-in-atlas.pdf): crest foam that grows in storms, and subsurface colour on backlit wave tops.
- [Kelvin wake pattern](https://en.wikipedia.org/wiki/Kelvin_wake_pattern): wake arms at 19.47° (arcsin 1/3).
- [Naval artillery in the Age of Sail](https://en.wikipedia.org/wiki/Naval_artillery_in_the_Age_of_Sail) and [gunports](https://wikipedia.com/wiki/Gunport): gunport lids, slow match, firing on the roll. These became the gunport rack, the fuse-line reload and the roll-adjusted aiming ribbon.
- [Royal Museums Greenwich ship lanterns](https://www.rmg.co.uk/collections/object?type%5B0%5D=lantern): the lantern mode selector and the amber "your light" colour.
- [William Caslon (Britannica)](https://www.britannica.com/biography/William-Caslon): an English roman of the 1720s, the golden age of piracy. It became the display type.
- [Assassin's Creed IV: Black Flag naval combat (PC Gamer)](https://www.pcgamer.com/assassins-creed-4-black-flag-review/%E2%80%9D): studied as the genre benchmark for chainshot and dropped fire barrels. All mechanics, art and UI here are original.
- [NN/g on mobile tutorials](https://www.nngroup.com/articles/mobile-tutorials/): why the guide is opt-in and contextual rather than a forced deck of cards.

## Tests

```powershell
npm test
```

Runs 46 unit tests on the pure simulation: wave inversion and steepness, sea heights per weather, the sailing polar and in-irons behaviour, ballistics, damage per shot type, listing, boarding, the shipwright economy and save validation, AI tactics, FABRIK, cloth, weather blending and modes.

```powershell
npx playwright install chromium
```

```powershell
npm run test:e2e
```

Runs Playwright against a static server with SwiftShader, driving the game through `window.__bh` (`advance(seconds)`, `press(code)`, `spawn(kind)`, `kraken()`, `start(mode)` and so on). It covers sailing and trim, in irons, buoyancy in a hurricane, lanterns and weather, a 45-second random-input stress test, the rolling broadside, chainshot and grapeshot, boarding, kegs, enemy return fire, the Kraken, all three modes, relics and the ghost galleon, sinking and retrying, the shipwright, the guide (invite → tour across screens → Esc → never shown again), the help drawer, keyboard navigation, pause, and no overflow at 375 px.

```powershell
npm run screenshots
```

Refreshes the images in `docs/screenshots/`. Run it on its own, not alongside the e2e suite.

URL switches: `?lowfx=1` (low effects for slow machines and CI), `?seed=N` (archipelago layout), `?mode=voyage|armada|gauntlet` (skip the title), `?nolock` (no pointer lock; drag to look).

## Deploy to GitHub Pages

1. Push the repository to GitHub.
2. In **Settings → Pages**, set **Source** to **GitHub Actions**.
3. The `Deploy to GitHub Pages` workflow stages `index.html`, `404.html`, `css/`, `js/` and `.nojekyll`, and publishes them on every push to `main`. The `CI` workflow runs the unit and e2e tests.

Everything uses relative paths, so the game works from a project subpath such as `https://<user>.github.io/black-horizon/`.

To play offline, download `https://esm.sh/three@0.187.0` (or the `three` npm package's `build/three.module.js`) into `js/vendor/three.module.js` and point the import map in `index.html` at it.

## Known limits

- Needs WebGL 2. Older devices should use **Esc → Quality → Low**, which takes effect on the next load.
- Shadows only cover the area around your ship (a ±55 m shadow camera follows you).
- Ships collide with islands and each other as circles, not hull shapes.
- No gamepad support yet.
- The pointer is captured on the first click at sea. Press **Esc** to release it (this also pauses).

## Licence

MIT. See [LICENSE](LICENSE).
