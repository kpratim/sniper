# Dead Road

Four sniper missions for desktop browsers (Desert, Warehouse, Ship and Jungle), built with three.js (WebGPU, with a WebGL2 fallback). Story and radio script: [docs/STORY.md](docs/STORY.md). Asset sources: [CREDITS.md](CREDITS.md).

## Run

```bash
npm install
npm run dev
```

Then open http://localhost:5188. `npm run build` type-checks and writes a static site to `dist/`; `npm test` runs the unit tests.

## Controls

| Input | Action |
|---|---|
| W A S D, Shift | Move, sprint |
| C (or Ctrl on a Mac) | Go prone or stand |
| Right mouse | Scope: click to toggle, or hold |
| Left mouse | Fire (through the scope only) |
| Wheel | Zoom, 6x to 64x |
| Space | Hold breath |
| R | Reload |
| N | Night vision on or off (Jungle) |
| Esc or P | Pause |

The rifle is zeroed at 600 m, except on Jungle, where a laser sets the sight (see below). Reticle ticks are true milliradians at every zoom level.

The bullet flies straight: there is no wind to allow for.

The last kill of the mission plays as a slow-motion close-up of three to four seconds. The mission is frozen while it runs. Click to skip it.

## Story

"Start story" plays Desert, Warehouse and Ship in order, with a page of story before each and the ledger after it: 18 names, the saved ones crossed out. You can leave it and continue later from the title screen. Each mission can also be played alone. Jungle is not part of the story.

## Missions

| Mission | Where the hostages are | First shot |
|---|---|---|
| Desert | In five trucks on the road | Stops the trucks, hit or miss |
| Warehouse | In an old storage hall with an open front | Goes unheard while the train passes. Otherwise it alerts everyone |
| Ship | On the deck of a freighter at anchor | The same, with a pump on board instead of a train |
| Jungle | In a camp on the far bank of a river, at night | The same, with howling monkeys instead of a train, 20 terrorists, and lights that can be shot out |

The mission is chosen on the title screen, which loads that map. The browser remembers the choice. Only Desert has vehicles.

## Rules

- Kill all 14 terrorists, or all 20 on Jungle. The six hostages have a green outline in the scope.
- Hitting a hostage, or killing one with an explosion, ends the mission at once.
- Every fuel drum bursts at one hit. On Desert, the drums on the scout truck take the truck with them. On the other maps, a pallet of drums kills those right beside it, takes away the cover it gave and alerts everyone, even under noise. Drums on a shelf set off the ones next to them.

## Jungle

- **Night vision:** N switches it on and off. People and animals are hard to see without it. The green outline of the hostages works both ways.
- **Laser:** in the scope, a red dot shows where the bullet lands, up to 670 m away, and the distance is shown beside it. There is no need to aim higher for distance.
- **Monkeys:** eight howler monkeys sit in the trees by the camp. They can be shot, and this is a goal, not a rule: the mission can be won without it. The others jump away. A monkey shot while they howl makes the howling go on for 6 s more. A shot in the quiet still alerts everyone.
- **Other animals:** four capybaras, a tapir and a jaguar on the bank, three caimans in the river and three herons in the shallows. All can be shot. A bullet landing near them makes them run, dive or fly up. They change nothing in the mission, and the result screen counts them.
- **How the animals are made:** no model files. When the jungle loads, `src/models/beasts.ts` sculpts each animal from bones, muscles and skin, with hair, scales or feathers, on up to three other threads. `src/world/animals.ts` and `monkeys.ts` move them: feet stay where they are set down, animals graze and look round, and a shot one goes limp. A bullet is tested against the head where it is drawn, also while grazing. Hair is drawn only when an animal is large in the picture.
- **Lights:** seven lanterns and two lit windows can be shot out. Where no other light reaches, a falling man is then noticed only from 8 m away instead of 22 m. The shot itself is heard like any other, so wait for the monkeys to howl. The camp fire cannot be put out.
- **Twenty men:** six more than elsewhere, but each hits Wren less often, so that together they are as dangerous as the 14 on the other maps.

## Levels

Chosen on the title screen, for the story and for single missions.

| Level | What changes |
|---|---|
| Easy | Enemy shots hit 40% less often and do 30% less damage |
| Normal | Nothing. All numbers under Difficulty are for this level |
| Hard | No eye symbol, and the green outline does not show through walls, trucks and canvas. Enemy fire as on Normal |

## Goals

Each mission has four goals. They count only when the mission is won, on any level, and can be collected over several wins.

| Desert | Warehouse | Ship | Jungle |
|---|---|---|---|
| Save the ledger | 5 quiet kills | 7 quiet kills | 6 quiet kills |
| 80% accuracy | Save the radio | Find the Broker within 20 s | Shoot 5 monkeys |
| Under 3 minutes | Stop a witness | The marksman never fires | The marksman never fires |
| Never be hit | Never be hit | 80% accuracy | Never be hit |

- The Broker counts as found in time if he falls before the search begins.
- A witness is stopped when he falls before the red ring runs out.
- Each mission's picture on the title screen shows the goals reached as green dots, the hardest level won, and the fastest time on that level.

Results are kept in the browser (`deadroad.best`), and so is the level (`deadroad.level`).

## Quiet kills (all maps but Desert)

Until the alarm, the scope shows:

- A bar at the top: how long the noise lasts, or how long until it comes back.
- An eye beside the crosshair: another terrorist would see this man fall (not on Hard).
- A red ring with "!": this man has seen something and shouts when the ring has run out (3 s).

## Four men to look for

| Man | How to spot him | Why he matters |
|---|---|---|
| Spotter | Binoculars | Without him they need 25 s to find Wren, not 9 |
| Officer | Pistol, points at the others | Moves them to new cover. When he falls, they stand about for 5 s |
| Marksman | Long rifle, scope glints for 3 s | Then one dangerous shot. Shoot him first, or move 2 m |
| Clerk (Desert, Warehouse) | Leather satchel | Destroys the ledger or the radio in 40 s. Saving it helps in the next mission |

On the Ship, a fifth man, the Broker, hides among the crew. He has no green outline.

Saved evidence (`deadroad.clues`) and the story (`deadroad.story`) are kept in the browser when a mission is won.

## Difficulty

| Number | File | Meaning |
|---|---|---|
| `CRUISE` | `src/game/convoyModel.ts` | Truck speed, m/s |
| `SEARCH` | `src/game/roles.ts` | Seconds before they find Wren, with and without the spotter |
| `OFFICER` | `src/game/roles.ts` | Seconds between his orders, and how long they stand about when he falls |
| `MARKSMAN` | `src/game/roles.ts` | Seconds of glint and rest, chance to hit, damage |
| `WORK` | `src/game/roles.ts` | Seconds the clerk needs to destroy the evidence |
| `HUNT` | `src/game/roles.ts` | Seconds until each radio line while the Broker is searched for; the last two are hints |
| `STARE` | `src/game/roles.ts` | How close and how long the crosshair has to rest on the Broker before he draws his pistol |
| `LEVELS` | `src/game/goals.ts` | What each level changes, compared with Normal |
| `GOAL` | `src/game/goals.ts` | What the goals ask for: time, accuracy, seconds to find the Broker, quiet kills, monkeys |
| `RESCUE` | `src/game/threat.ts` | How fast they get accurate, how accurate, and damage per hit |
| `PACE` | `src/game/hostile.ts` | Seconds they stay up to shoot and down in cover |
| `SHIELD` | `src/game/hostile.ts` | How far a terrorist shows from behind a hostage, m |
| `NOISE` | `src/game/notice.ts` | Seconds of noise that covers a shot, and of quiet between |
| `NOTICE` | `src/game/notice.ts` | How far they notice a falling man or a body, how wide they see, and seconds until a witness shouts |
| `HANDLING` | `src/game/player.ts` | Seconds between two shots, and to change an empty magazine |
| `FUSE` | `src/game/harm.ts` | Hits before a truck's fuel tank or ammunition blows up |
| `BURST` | `src/game/drums.ts` | How hard fuel drums burst on all maps but Desert, and how far they set each other off |
| `LASER` | `src/game/ballistics.ts` | How far the laser sets the sight, m |
| `FRIGHT` | `src/game/monkeys.ts` | What scares the monkeys, how long they howl when one is shot, and how big a target they are |
| `GAITS` | `src/world/animals.ts` | Length of a stride, how high feet are lifted, how much the back bends at a run, how deep the head goes to graze |
| `LAYERS` | `src/materials/furMaterial.ts` | How many layers the hair is drawn in: more is thicker and slower |
| `KINDS` | `src/game/animals.ts` | How fast each other animal is, what scares it, and how big a target it is |
| `LAMP` | `src/game/lamps.ts` | How big a target a lantern is, how far lights reach, and how far a fall is noticed in the dark |
| `CAMP_CREW` | `src/game/mission.ts` | Number of terrorists on Jungle. `src/maps/jungle.ts` must have as many positions |

Loudness of the train, the pump, the howling, the night insects, the sea, the sea wind, the hall echo and the low tone of danger: `PLACE` in `src/audio/audio.ts`.

## Layout

| Folder | Contents |
|---|---|
| `src/game` | Ballistics, hit zones, convoy, people's behaviour, threat model, who notices what before the alarm (`notice.ts`), the special men (`roles.ts`), evidence carried between missions (`clues.ts`), chapters, story pages and the ledger (`story.ts`), levels, goals and best results (`goals.ts`), mission state, who a shot can hurt, falling bodies, kill camera |
| `src/maps` | Warehouse, Ship and Jungle: mission texts, solid blocks, positions of people, paths, what stops a bullet |
| `src/world` | Desert terrain, rocks and plants, sky, ruin, power line; how the warehouse and the ship are drawn; fuel drums that burst (`drums.ts`); the jungle and its plants (`jungle.ts`, `plants.ts`), monkeys, other animals (`animals.ts`) and laser |
| `src/models` | Trucks, people, rifle, poses |
| `src/materials` | Terrain, truck paint, cloth and scan shaders; steel, concrete, wood, ground and sea (`buildMaterial.ts`) |
| `src/lighting` | Sun and shadow cascades, time of day per map (`mood.ts`), night sky (`night.ts`), haze, temporal upscaling, colour grade |
| `src/fx`, `src/audio`, `src/ui` | Particles, explosions, blood (`blood.ts`), sparks and bullet holes, synthesised sound (sea, wind and echoes per map in `places.ts`), HUD and menus |
| `scripts` | Asset download, compression, and the generators for trucks, people, ruin and smoke |

## Assets

Built assets are in `public/assets`. To rebuild the scans, run `npm run assets:fetch` and then `npm run assets:build`. Trucks, people, the ruin and the smoke atlas come from `scripts/bake-*.mjs`.

Every map uses scanned PBR sets (colour, normal, roughness, occlusion). `src/materials/scans.ts` lists which scan serves which surface, and which scans each map loads. To swap one, add its Poly Haven name to `scripts/fetch-assets.mjs` and `SURFACES` in `scripts/build-assets.mjs`, run both scripts with that name as argument, and change its entry in `FILES`. Cardboard boxes, glass and the sea have no scan; their surfaces are computed.

The sky, the light and the reflections of every map come from HDRI photos: a late afternoon for Desert, a low sun with clouds for Warehouse plus a real empty warehouse for the light inside the hall, and a partly cloudy day for Ship. The sea reflects the photographed sky. `node scripts/fetch-assets.mjs hdri` downloads the four photos and `npm run assets:skies` packs them into `public/assets/sky` (about 1 MB). The photos are turned so that their sun matches the sun of the map; the strength of sun and sky is set in `src/lighting/mood.ts`.

People are generated by `node scripts/bake-people.mjs [name]`, where the name is `wren`, `a`, `b`, `c`, `d`, `hostage_a`, `hostage_b` or `weapons`. One figure takes about 20 seconds, Wren about 40. Heads, hands and boots are sculpted in `scripts/lib/head.mjs`; shirts and trousers are draped over the body by a cloth simulation in `scripts/lib/clothes.mjs` and `scripts/lib/figure.mjs`. Wren's ghillie jute is about 1,300 small cards laid over hood, shoulders and pack; `ghillieMaterial` in `src/materials/clothMaterial.ts` splits each card into threads. Add `TIMES=1` in front to see how long each part takes.

`warehouse.webp` and `ship.webp` in `public/assets/art` are pictures taken in the game. The other still pictures are made by `node scripts/generate-art.mjs [name]`, where the name is `loading`, `won`, `lost`, `oda` or `icon`. It needs `GEMINI_API_KEY` in `.env`, and each picture is a paid request to Google. Put `REUSE=1` in front to compress an existing picture again without a request. The game itself never uses the key.

A soldier can be replaced by a skinned GLB with the same file name in `public/assets/models/` (for example `fighter_a.glb`), within these limits:

- Joints must match `src/models/skeleton.ts` in order, position and rest pose. They are matched by index, not by name.
- Name the nodes `body#0`, `body#1` and so on, from most to least detailed.
- Colour comes from vertex attributes (`COLOR_0` and `_MISC`, as written by `scripts/bake-people.mjs`). The fourth `_MISC` channel is the kind of surface: 0 cloth, 0.25 webbing, 0.5 leather or rubber, 0.75 skin and hair, 1 eye. Image textures in the file are ignored.

A stock character from an asset store needs re-rigging to this skeleton first.

## Development links

These work with `npm run dev` only, apart from `?map`, `?q` and `?webgl`.

- `?map=desert`, `?map=warehouse` and `?map=ship` open a mission.
- `?act=rescue` starts with the trucks just stopped (Desert) or at the edge (the other two).
- `?shot=ridge` and `?shot=road` hold a fixed camera.
- `?q=low`, `?q=high` and `?q=ultra` set the quality.
- Picture size is set in `src/lighting/quality.ts`. High uses a canvas of up to 1.5 pixels per window pixel and draws 68% of it along each side (50% on Desert, which costs more). When frames stay above `LATE` milliseconds for a few seconds, the picture gets smaller until the page is reloaded.
- `?webgl` forces the WebGL2 fallback.

In the browser console of the dev server, `dbg.start()` followed by one of these shows people close up:

- `dbg.lineup('idle')` stands the four soldiers in a row. Other poses: `aim`, `kneel`, `run`, `cover`.
- `dbg.lineup('hands')` shows the hostages. Other poses: `held`, `duck`, `march`, `freed`. `dbg.lineup('shield')` shows terrorists behind hostages, `dbg.lineup('roles')` and `dbg.lineup('roles2')` the four special men at rest and at work.
- `dbg.falls(8, 'chest')` shows how they land. Other hits: `head`, `leg`, `blast`. The first number is the seconds to simulate.
- `dbg.look(1.5, 1.35, 16.2, 1.5, 0.95, 12, 34)` places the camera in front of them.
