# Design: "Lamplight"

## Concept

The HUD shows only what you could see by the lights aboard a pirate brigantine at night. Every colour in the interface is a real light in the world, and each light has one job.

| Token | Hex | Light in the world | Job in the UI |
|---|---|---|---|
| `--amber` | `#f2a33a` | Your own lanterns, the lit gun deck | You: readiness, your actions, gold |
| `--emerald` | `#3fe0a0` | Ghostlight, the curse | Relics, the compass needle, ghost ships, cursed fog |
| `--flame` | `#ef5a2e` | Powder fire | Damage and danger: low hull, in irons, enemy fire |
| `--moon` | `#c3d2db` | Moonsilver | Neutral text, wind, headings |
| `--navy` | `#8fb4ff` | Royal Navy searchlights | Being seen, the Navy |
| `--tar-0…3` | `#070c0e`–`#1d2c32` | Pitch-tarred oak | Surfaces (opaque, never blurred) |
| `--brass` | `#a38450` | Fittings | Hardware only: rims, rings. Never a signal. |

The world palette follows the same rule. Five weather states (noon, crimson sunset, midnight bioluminescence, hurricane, cursed emerald) are complete light settings, and the emerald curse rolls in physically around ghost galleons.

## Type

- **Display:** an 18th-century English book face. `"Big Caslon", "Caslon", "Baskerville Old Face", "Baskerville"…`. William Caslon cut his roman in the early 1720s, the height of the golden age of piracy. Single weight, so `font-synthesis: none` and no bold anywhere.
- **Working HUD:** a humanist sans. `"Gill Sans Nova", "Gill Sans", "Gill Sans MT", "Seravek", "Corbel"…`. Figures use `lining-nums tabular-nums`.
- No webfonts are loaded (the brief bans `.woff`), so both stacks are system faces that exist on Windows, macOS and iOS.
- Scale 1.25. Kickers are italic display, never tracked capitals; no mono anywhere.

## Signature components

1. **Gunport racks.** Nine lids per broadside. A lid swings open to show the amber lit gun deck when its gun is loaded, slams shut on firing, and a fuse line runs along the bottom while the crew reloads. They flip in the same 45 ms bow-to-stern rhythm as the guns.
2. **Wind rose.** A 32-point rose with point-of-sail arcs drawn relative to the wind: a dark powder-red wedge for *in irons*, rising amber for the faster points. The ship arrow, wind arrow and a streaming pennant move live.
3. **The cursed brass compass.** A real 3D instrument rendered into the HUD glass: lathe-turned brass bowl, printed rose card, an emerald needle on a damped spring that shivers in the curse, and a gimbal that swings with the hull.
4. **Spyglass.** Right-click narrows the field of view, adds chromatic aberration toward the lens rim in the post pass, and frames the view in a brass draw tube with the sighted ship's particulars engraved underneath.
5. **Carved transom banners.** Battle banners are a carved, gilt-lettered stern board lowered on a halyard.
6. **Lantern mode select.** Three lanterns hung from one rope on the title. Lighting one chooses the voyage; each is lit in its mode's own light (amber, emerald, flame).

## Layout

```
┌──────────────────────────────────────────────────────────────────┐
│ ▌Bounty board                    (boss name board)   ◉ 250 ◆ 0 ? II │
│                                                                  │
│ ship's log                      readout                          │
│ (italic lines)                                                   │
│                       the sea, the ship                          │
│                     (aim ribbon on the water)                    │
│ ┌──────┐ ┌───────────────────────────────────────────┐ ┌──────┐  │
│ │ wind │ │ Port ▣▣▣▣▣▣▣▣▣  [1][2][3][4]  ▣▣▣▣▣▣▣▣▣ Stbd │ │compass│  │
│ │ rose │ │ Hull ▭▭▭▭▭▭▭▭▭▭  Sail ■■□  Lanterns  Crew   │ │  3D   │  │
│ └──────┘ └───────────────────────────────────────────┘ └──────┘  │
└──────────────────────────────────────────────────────────────────┘
```

The bottom cluster rides the swell: it tilts a quarter of the ship's roll (off under reduced motion).

## Motion

- **Swell.** HUD tilt follows the hull's roll.
- **Gunport lids.** 120 ms ease-out flips in the broadside rhythm.
- **Banners** lower in 260 ms. **Log lines** slide in 220 ms and fade.
- **World feedback.** 65 ms hit-stop on magazine hits; trauma-squared camera shake along the blast direction; recoil roll away from the side that fired; the compass needle on a damped spring.
- No glows, no blur, no glassmorphism. All UI motion is off under `prefers-reduced-motion`.

## Guide: "Spyglass sightings"

The first-run guide looks at each part of the ship through a round, brass-rimmed lens cut out of the dark (a spread shadow, not a blur). A sagging rope line runs from a tarred plank card, lashed at the top, to the lens rim. Twelve sightings span the title and the voyage. It is opt-in (Show me / Not now, shown once), keyboard-driven (← → Esc, focus trapped), announced through `aria-live`, docks to the top or bottom edge on phones, and can be reopened from `?`.

## What this deliberately leaves behind (ledger check)

| Past signature | Avoided by |
|---|---|
| Paper/ink base + one signal colour | Tarred-oak base with five lights, each one meaning |
| Heraldic tinctures (Keep of the Iron Oath) | Colour comes from light sources in the scene, not a heraldic code; no hatching, no escutcheon |
| Palatino + Optima; Instrument Serif + Plex Mono; any mono | Caslon/Baskerville + Gill Sans, no mono |
| Instrument panels, seven-segment readouts, screws (Bench) | Physical ship parts: gunport lids, hull strakes, a real 3D compass |
| Pennon coach marks, service-manual balloons, ticket bubbles | Round spyglass lens + rope line + lashed plank |
| Split-flap counters, stamps, route maps | Carved transom boards, lanterns on a rope |

## References and what each became

- **Mark Finch, "Effective Water Simulation from Physical Models", *GPU Gems* ch. 1 (NVIDIA).** The six Gerstner swells, their steepness limit and the analytic normals in `oceanShader.js` and `core/waves.js`.
- **Sea of Thieves, "The Technical Art of Sea of Thieves" (SIGGRAPH 2018), and the Atlas GDC 2019 water talk.** Foam at compressed crests, more foam in storms, subsurface colour on backlit wave tops.
- **Kelvin wake pattern (19.47° half-angle, arcsin 1/3).** The V-shaped wake arms drawn in the water shader.
- **Age-of-sail gunnery: gunport lids, slow match and linstock, firing on the up-roll.** The gunport rack, the fuse-line reload and the roll-adjusted aiming ribbon.
- **Royal Museums Greenwich stern and horn lanterns.** The lantern mode selector, the stealth lantern toggle and the amber "your light" colour.
- **William Caslon's roman of the 1720s.** The display type.
- **Assassin's Creed IV: Black Flag (2013), naval combat.** Studied as the best-in-class reference for chainshot slowing ships and fire barrels dropped astern. Our mechanics, art and UI are original.
- **NN/g on onboarding tutorials.** The guide is opt-in and contextual rather than a forced deck of cards.

## Release 2: crew, captains and cameras

- **Captain's Logbook.** The sign-in screen uses the same tarred-plank grammar as every other sheet, not a paper ledger (paper/ink is retired in the ledger). Each captain is a plank lit by an amber edge when active; rank reads in amber because notoriety is *yours*. Crests are painted flags on their own fly colours. Striking a captain takes a second, explicit click.
- **Shanty lyric banner.** Bottom-centre, set in the display face over the sea with only a text shadow, so it reads like a line of the log rather than a widget. The bosun's callout switches it to powder-flame. The **M** and **N** keys sit under it as small rope-coloured pills and stay visible whenever you're at sea.
- **Camera tag.** A small italic tag names the camera for two seconds after **C**. Cinematic views dim the HUD to a quarter so the shot carries the moment.
- **Ship craft.** The default livery became sable and gilt (from the reference images): near-black oak with gold wales, rails, balustrades and stern gallery, and sable canvas with gilt bolt-ropes and a gold crest. Gilt is a material (metalness 0.85), never a UI colour, so the "brass is hardware" rule holds.
- **Distance.** One fog law for sea, land, ships, particles and the sky's horizon band, so the world recedes into a single haze. The horizon carries cheap silhouettes instead of real ships.
