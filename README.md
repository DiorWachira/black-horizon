# Curse of the Black Horizon

**Play it now: <https://diorwachira.github.io/black-horizon/>** (WebGL 2 browser, keyboard and mouse; touch controls on phones)

A complete 3D naval action-adventure that runs in the browser with **no build step and no asset files**. Every hull, sail, island, wave, cloud, particle and sound is generated in code with Three.js r187 and the Web Audio API.

Sail a three-masted, galleon-built man-of-war (two tiers of guns, 18 on the weather deck) through a cursed Caribbean. Fight with rolling broadsides and four kinds of shot, slip past Royal Navy searchlights with your lanterns doused, raise sunken relics, face ghost galleons that rise out of emerald fog, and fight off the Kraken.

![The galleon at sunset under full canvas](docs/screenshots/ship.png)

| | |
|---|---|
| ![Midnight bioluminescence](docs/screenshots/midnight.png) | ![Hurricane](docs/screenshots/hurricane.png) |
| ![Ghost captain in the Cursed Armada](docs/screenshots/armada.png) | ![The Kraken](docs/screenshots/kraken.png) |
| ![Crew on deck, helm wheel and guns](docs/screenshots/deck.png) | ![Low-water bow cam](docs/screenshots/bow-cam.png) |
| ![The Captain's Logbook](docs/screenshots/logbook.png) | ![The sea chart with waypoints](docs/screenshots/chart.png) |
| ![Minimal HUD: only the compasses](docs/screenshots/minimal-hud.png) | ![The sailing score banner](docs/screenshots/shanty.png) |
| ![Port Tortuga shipwright](docs/screenshots/shipwright.png) | ![Title: three lanterns, three voyages](docs/screenshots/title.png) |

## Play

```powershell
npm start
```

Then open <http://localhost:5173>. Any static server works; there is nothing to build. A WebGL 2 browser is required (current Chrome, Edge, Firefox or Safari).

### Captain's Logbook

On launch the logbook asks who takes the helm. Create a captain (name, ship name and a starting flag crest that is flown on sail, flag and ensign) or sign in as an existing one. Each captain keeps their own gold, notoriety rank (*Swab → Deckhand → Privateer → Pirate Lord → Dread Sovereign*), shipwright refits, livery, raised relics, ghost captains beaten, ships sunk and boarded, and playtime. The game saves every 15 seconds at sea, on every payout, and when the page closes. **Export captain (.json)** downloads a backup; **Import save** restores it in any browser. Reloading the same tab continues the same captain; a new tab asks again. Open the logbook from the title or the captain chip in the HUD.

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
| **C** | Camera: tactical helm cam → low-water bow cam → cinematic battle cam |
| **G** | Sea chart: the archipelago, your ship, relics and objectives; click to set up to five waypoints |
| **H** | Hide the HUD except the wind rose and the compass (remembered per captain) |
| **M** | Sailing score on or off (the sea and the guns still sound) |
| **N** | Next track |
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

Sailing tips: square sails are fastest on a **broad reach** (wind over the stern quarter). Pointing within about 18° of the wind puts you **in irons**: you stall and drift gently astern. Close-hauled sailing (about 25–55° off the wind) still makes good speed, so tack about 30° either side of the wind to work upwind. The **aiming ribbon** on the water swings as the hull rolls, so fire on the up-roll for range.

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
js/audio/sailingScore.js   The original sailing score: string ostinatos, horns, choir, timpani (or your own licensed files)
js/ui/seaChart.js          The sea chart (G), waypoints and their beacons
js/data/profileManager.js  Captain profiles, notoriety ranks, auto-save, export/import (pure, unit-tested)
js/camera/cinematicCam.js  Bow cam, battle cam, 0.35x slow-motion ball tracking
js/ui/captainsLog.js       The Captain's Logbook screen
js/assets/assetHooks.js    Optional: plug in your own .glb ship model and .hdr environment
```

### The sea

- **Eight layered Gerstner swells** (wavelengths 190 m down to 5 m, including two long ocean swells from a distant storm) are packed once per frame by `packWaves()` from the wind direction and storm strength. The same packed numbers go to the GPU and to `heightAt()` on the CPU, so every hull is floated on exactly the crest you see: heave, pitch and roll come from four hull points (bow, stern, port and starboard beams) every 60 Hz tick. Steepness is normalised so Σ Q·k·A ≤ 0.95 and crests never fold over. (Gerstner was chosen over FFT: it gives the CPU an exact, cheap height query for buoyancy and costs no compute passes in WebGL.)
- **Long-range sea.** A 320 × 320 grid of 2 m cells (640 m across) follows the camera, snapped to whole cells so vertices never swim. 110 concentric square rings carry the water out to 14 km and share the grid's edge vertices exactly. Each swell fades only where the mesh grows too coarse to carry it (fewer than about three vertices per wavelength), so the long swell rolls all the way to the horizon while short chop fades with distance. The vertex shader outputs analytic normals and the surface **Jacobian**.
- **The fragment shader** blends two scrolling, mipmapped ripple **normal maps** baked at load from tileable noise (one broad and wind-stretched, one fine and capillary; their alpha channels carry foam patterns). It then shades with Schlick **Fresnel** between deep-water absorption (`#001e36`, through Beer-Lambert to turquoise reef shallows near islands) and reflections of the physical sky, adds **subsurface scattering** through thin, backlit crests, sun **glitter** from the fine map, **whitecaps** where crests steepen (Jacobian plus crest height), **hull-contact foam** where the water meets each ship, **Kelvin wakes** (arms at 19.47°, transverse ripples and a bow wave) for up to ten ships, **bioluminescence** at night, lantern pools, and fog that matches the land and sky.

### Lighting, materials and post-processing

- **Physical sky.** The sky dome uses the Preetham atmospheric scattering model from three.js' `THREE.Sky` (Rayleigh and Mie scattering with turbidity), ported into the shared sky shader so the dome, the sea's reflections and the environment lighting are the same sky. It is synced to the directional sun light; storms, night and the curse blend their own palettes over it.
- **Image-based lighting.** `PMREMGenerator` prefilters that sky into `scene.environment` every few seconds, so the ship, islands and water get matching global illumination and specular reflections as the weather turns.
- **Soft shadows.** The sun casts PCF shadows with a widened filter radius around the ship. Three.js r187 deprecates `PCFSoftShadowMap` and would log a warning for it, so `PCFShadowMap` with `shadow.radius` gives the soft edge instead.
- **PBR ship.** Hull, deck, gilt trim and brass are `MeshPhysicalMaterial`. Near the waterline the hull planks darken, lose roughness and gain a clearcoat film, so they read as soaked by the swell. The canvas is matte with a cloth sheen at grazing angles, and the plank texture doubles as a bump map.
- **Post-processing.** `EffectComposer` runs RenderPass → `UnrealBloomPass` (a subtle bloom: only HDR highlights such as sun glitter, the sun disc, lanterns and muzzle flashes cross its threshold) → the lens pass (spyglass chromatic aberration, damage and curse grading, film grain, in linear light) → `OutputPass` (**ACES Filmic** tone mapping and sRGB) → `SMAAPass` anti-aliasing. If the addons can't load, the game falls back to its built-in lens pass. `?nopost` forces the fallback.

### Plug in your own ship model or HDR

Everything is procedural by default, so no files are needed. To use your own art, edit [`js/assets/assetHooks.js`](js/assets/assetHooks.js):

- **`.glb` ship model.** Put it in `assets/` (for example `assets/my-galleon.glb`) and set `SHIP_GLB.url`. The game expects the bow toward +Z, up +Y and the waterline at y = 0; use `rotationY`, `scale` (`'fit'` sizes it to the 38 m galleon) and `waterline` to adjust. The procedural visuals hide while guns, sails' physics, hit zones and four-point buoyancy keep running underneath.
- **`.hdr` environment.** Put an equirectangular HDR in `assets/` and set `HDRI.url`. It becomes the image-based lighting for every PBR material; set `background: true` to show it as the backdrop too. The weather sky, sea reflections and day cycle keep working.

The Pages workflow copies an `assets/` folder automatically when one exists.
- **Buoyancy** samples the surface at bow, stern and both beams every 60 Hz tick, then drives heave, pitch and roll through spring-dampers. Wind heel, turning heel, flooding list and broadside recoil are added on top. Bow slams throw spray.

### Weather

`core/weather.js` defines five complete light settings, and `main.js` blends between them: **Sun-bleached noon**, **Crimson sunset squall**, **Midnight starlight and bioluminescence**, **Hurricane tempest** (6 m seas, slanted GPU rain, forked lightning with distance-delayed thunder) and **Cursed emerald maelstrom**. The sky dome draws the gradient, sun and moon discs, Mie glow, god-rays through partial cloud, rolling fBm clouds lit from the sun's side, twinkling stars, lightning wash and the emerald curse band. Ghost galleons drag the curse with them as you get close. The environment map is the same sky, prefiltered with PMREM every few seconds, so brass and wet wood pick up the weather.

### Ships and combat

- Every hull is **lofted** from stations (square transom, full body, fine bow) with plank textures generated on a canvas, gunports with hinged lids and run-out guns, masts, yards that brace to the wind, booms that swing to leeward, and **verlet-cloth sails** that billow, luff and tear (chainshot holes are real holes in the mesh).
- Broadsides fire **bow to stern, 45 ms apart**. Each gun gets a muzzle flash with a real point-light burst from a fixed pool, a star-burst sprite, sparks, a smoke bank that drifts downwind, a shockwave ring and recoil. Hits throw splinters and smoke, and can start deck fires. Misses raise towering plumes. Magazine hits trigger a **65 ms hit-stop**. Camera shake is trauma-squared and pushed along the blast direction.
- Enemy captains spot you by lookout range (shrinks at night with lanterns doused, and in fog), searchlight cones, gunfire and damage. They close, hold you on the beam at their preferred range, lead their shots, steer off the rocks, and flee when wounded (merchants run sooner).
- **The Kraken** has six tentacles, each a 14-joint FABRIK chain with an S-curve ripple and a hooked tip. They rise, sway, wind up and slam the deck, or reach and grip the hull, which slows you and crushes the timbers. Shoot the glowing weak spots to kill each arm.

### The sailing score

`js/audio/sailingScore.js` plays an original, swashbuckling orchestral score while you cruise: four themes written for this game (*Black Horizon*, *Canvas and Salt*, *The Cursed Doubloons* and *Run Before the Wind*). Each has a driving string ostinato, a horn section carrying the melody, a choir pad on the chords, timpani on the downbeats and cymbal swells into each phrase; on the second pass the violins double the tune. When you're out of combat with at least half sail set, it starts after five seconds of cruising. The moment a hostile ship closes, a gun fires or the Kraken rises, it stops, the bosun calls *"Man the guns, Captain!"* (Web Speech, where available) over a war drum, and the battle music takes over. **M** turns the score off without muting the sea or the guns; **N** skips to the next track.

The film soundtracks people associate with pirates are copyrighted, so the game doesn't reproduce them. If you hold a licence for music you'd rather hear, list the files in `MUSIC.tracks` in [`js/assets/assetHooks.js`](js/assets/assetHooks.js) and put them in `assets/`; they play in order in place of the synthesised themes.

### Sea chart and waypoints

**G** opens a chart of the archipelago centred on your ship: islands by name, Port Tortuga, unraised relics, the current objective, nearby ships by faction, and your heading. Click the sea to drop up to five waypoints (click one to remove it), or use the buttons to mark the objective, Port Tortuga or the nearest relic; scroll to zoom. The brass compass then leads to waypoint 1, an amber column of light marks it at sea (visible kilometres away, the next ones fainter), and reaching it rings the bell and hands over to the next. The game pauses while the chart is open. **H** hides everything except the wind rose and the compass for a clean view.

### Cameras

`js/camera/cinematicCam.js` adds two views to the helm cam. The **low-water bow cam** skims a metre over the crests ahead of the stem, looking up at the prow and the canvas. The **cinematic battle cam** sweeps low broadside arcs; with an enemy within 500 m it frames the duel across your deck. Fire a full broadside (seven or more guns) in this mode and time drops to **0.35×** while the camera rides behind the middle ball into the target, then cuts back. A long-range kill (over 140 m) earns a short slow-motion look at the stricken ship. The HUD dims while a cinematic view is up.

### Close-up craft

Your ship is a three-masted galleon: courses, topsails and topgallants on the fore and main, a spanker and topsail on the mizzen, a spritsail under a 15 m bowsprit, a two-tier stern castle with two rows of lit windows down each side and across the stern, a great poop lantern, a painted frieze, plank relief, and a second tier of run-out guns between the wales. The deck is solid oak (an earlier build drew it facing downward, so it was culled and the ship looked hollow), and the hull is planked inside the bulwarks too. It also has a raised quarterdeck and forecastle with turned balustrades and steps, gilded wales, a stern gallery with gilt frames, a carved crest and quarter galleries, guns run out on carriages through ports in the bulwark, ratlines climbing every mast to the tops and crosstrees, fore-and-aft stays and backstays, a bowsprit with its jib (a true triangular cloth), a spoked helm wheel and a hinged rudder that both turn with **A/D**, masthead pennants on every mast and a stern ensign carrying your crest, brass deck lanterns, hatch gratings, a capstan, casks and the ship's boat. Ten low-poly crew stand at the helm, the guns, on the ratlines, in the fore top and at the bow; they counter-lean against the roll, bend their knees in a seaway, and gun crews jump back with the recoil. Boarding (**F**) throws four iron grapnels that arc across and pull taut ropes between the hulls.

### Speed

Every ship sails about twice as fast as the first release: your galleon makes 32–40 knots on a broad reach at full billow (17–23 m/s top speed across the rigging refits), gathers way in a few seconds, and answers the helm sooner. Enemy classes were raised in proportion (sloops and raiders are still quicker than you; merchants are slower). The sails read the true wind plus a share of your own motion, so the canvas stays full instead of being taken aback when you outrun the breeze.

### Distance and the horizon

Ships within 420 m are drawn in full. Out to 1.5 km they lose deck detail and their sails update a third as often. Beyond that they are not drawn at all; the simulation keeps sailing them. The horizon stays alive with cheap, hazy ship silhouettes that always sail kilometres off, and gulls wheel over your masts by day. The sea, the islands, the ships, the particles and the sky's horizon band now share one fog law, so distant land sits on the sea and melts into the haze instead of hanging in front of it. The water mirrors the sky with Schlick Fresnel, takes extra upwelling light from the sky, and breaks sunlight into glitter from a finer ripple layer.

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

Runs 56 unit tests on the pure simulation, the captain profiles (create, persist, rank, migrate a pre-logbook save, export/import, repair broken stores) and the score data (bars, ranges, licensed-track override): wave inversion and steepness, sea heights per weather, the sailing polar and in-irons behaviour, ballistics, damage per shot type, listing, boarding, the shipwright economy and save validation, AI tactics, FABRIK, cloth, weather blending and modes.

```powershell
npx playwright install chromium
```

```powershell
npm run test:e2e
```

Runs Playwright against a static server with SwiftShader, driving the game through `window.__bh` (`advance(seconds)`, `press(code)`, `spawn(kind)`, `kraken()`, `start(mode)` and so on). It covers sailing and trim, in irons, buoyancy in a hurricane, lanterns and weather, a 45-second random-input stress test, the rolling broadside, chainshot and grapeshot, boarding, kegs, enemy return fire, the Kraken, all three modes, relics and the ghost galleon, sinking and retrying, the shipwright, the guide (invite → tour across screens → Esc → never shown again), the help drawer, keyboard navigation, pause, and no overflow at 375 px. `upgrade.spec.js` covers this release: creating a captain on launch and finding them (gold, relics, rank, crest) after a reload; a second captain, switching, and export → strike → import; the score starting after a cruise, **N**, **M**, and the bosun's callout when a frigate closes; **Q/E** broadsides with smoke, plumes and live audio; **C** cycling the cameras and the 0.35× tracking shot; the crew, wheel, rudder and grappling hooks; and the distance detail levels. `navigation.spec.js` covers the chart (**G**), placing, removing and reaching waypoints, the compass and beacon, the minimal HUD (**H**) and its persistence, and making way 25° off the wind.

`node tests/smoke.mjs http://localhost:5173` is a 30-second headless check: it creates a captain through the logbook, sails, and reports console errors and WebGL warnings.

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
- The ocean is Gerstner-based, not FFT. FFT spectra need render-to-texture compute passes, and the game needs exact CPU height queries for buoyancy, which Gerstner gives for free.
- Ships collide with islands and each other as circles, not hull shapes.
- No gamepad support yet.
- The score is synthesised, so it sounds like a sampled orchestra's cousin rather than a recording. The bosun's spoken callout uses the browser's Web Speech voice where one exists; otherwise the war drum and the banner carry it.
- Captains live in this browser's localStorage. Clearing site data deletes them, so export a backup first.
- Headless Chrome (SwiftShader) prints "GPU stall due to ReadPixels" driver notices while it copies the WebGL canvas to its software compositor. The game never reads pixels back; `tests/smoke.mjs` counts these separately.
- The pointer is captured on the first click at sea. Press **Esc** to release it (this also pauses).

## Licence

MIT. See [LICENSE](LICENSE).
