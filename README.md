# Race Me 🚲

A comic bike race on the real streets of Eindhoven, starring the family from the comics.
Plain JavaScript and [three.js](https://threejs.org), no build step. Map data © OpenStreetMap contributors (ODbL).

## Play
Online: open the site's front page (`index.html`). Locally:
```bash
npm start            # then open http://localhost:8080
```
Phones on the same Wi-Fi can open `http://<this computer's IP>:8080`.

**Keyboard:** ↑/W pedal · ←/→ lanes · Space jump · F throw · ↓/S brake · Esc menu
**Phone:** hold to pedal, swipe ←/→ to switch lanes, tap JUMP to jump and 🎾 to throw (both buttons bottom left).

Pick a family member and race two computer riders to one of six real places: Nettorama & Action, the Evoluon, Burger King, KFC WoensXL, the PSV Stadium and Albert Heijn. Every route starts somewhere else: a street or a bike path in a different neighbourhood (Grasrijk, Zandrijk, Meerrijk, Bosrijk, Sliffert, Park Meerland). The whole real route is ridden in stages of up to 3 minutes. The bike follows the street; you pedal, switch lanes, dodge or jump cones, bins and puddles, jump the roadworks barriers, and grab ⚡ boosts.

Points: ⭐ stars (high ones only in a jump), jumps, passing riders, and bonking them with 🎾 tennis balls (they throw back). ⚡ and 🎾 are first come, first served: the rivals grab them too, and they bump into cones, so races stay close. Every trick grows a combo (up to ×5) that a crash resets; the finish adds a place and time bonus. Each trip keeps its high score, and ends with a podium ceremony (gold, silver, bronze, confetti) in front of a comic drawing of the destination.

Autumn: tree-lined routes with leaves falling from the trees and lying everywhere, heaps of leaves that burst when you ride through, pigeons that flap off as you come, duck families on little ponds, neighbours walking their dogs on the pavements (the dogs bark as you pass), parked cars, pumpkins on doorsteps, cats, letterboxes, blue bike-path signs and bikes painted on the bike paths, benches and bushes.

## Routes
Add or change destinations and their starts (`from`) in `DESTINATIONS` in `tools/build-map.mjs`, then run `npm run build-map`.
That script downloads bike routes (routing.openstreetmap.de) and the streets around them (Overpass API), and caches the downloads in `tools/.cache/`.

## Code map
| File | What it does |
|---|---|
| `index.html` | The game page |
| `demo3d/main.js` | World building, the road-following camera, lane riding, obstacles, jumps, tennis balls, points, the race and the podium |
| `demo3d/buildings.js` | OSM outlines → houses with doors, windows, tiled gable roofs, chimneys, ink edges |
| `demo3d/textures.js` | Hand-drawn canvas textures: facades, roof tiles, trees, lamps, bikes, sky, props |
| `demo3d/ui.js` | Start screen, character picker, HUD, countdown, finish card |
| `src/MapData.js` | Loads the map and answers "what's under the bike?" (bike path, road, grass, water, building) |
| `src/ChunkRenderer.js` | Draws the comic-style street map tiles used as the ground |
| `src/RouteTracker.js` | Progress along the route, checkpoints, distance to go |
| `assets/characters/*.webp` | Front/side/back drawings, walking and riding, cut from turnaround sheets |
| `assets/landmarks/*.webp` | Comic drawings of the destinations |
| `tools/cut-turnarounds.py` | `python tools/cut-turnarounds.py name=sheet.png[:flip][:fill][:light]` cuts a sheet into the three views |
| `tools/cut-landmarks.py` | Cuts a destination drawing out of its white background |

`2d.html` is the first, top-down 2D prototype (Phaser 3, `src/scenes/`).
