# The cars

Three cars drive the stage. The **VARG R4** is that of the film. **Hoshi 22R** and **Kobold RX43** exist only in the game: their bodies are scripts in `pipeline/cars`, built with the tools of the film's car (implicit surfaces out of which panels are cut, see `car_core.py` of the film).
All names on them are invented. The menu entry *Car* changes the car while the wood stands behind it; `/?car=hoshi` in the address does the same. `src/cars.ts` is the only place in the game that knows them.

| | VARG R4 | Hoshi 22R | Kobold RX43 |
|---|---|---|---|
| body, m: length, width, roof | 3.86, 1.82, 1.48 | 4.29, 1.79, 1.43 | 3.85, 1.82, 1.46 |
| mass with driver, kg | 1218 | 1233 | 1248 |
| most torque, N m | 206 | 221, flat | 243 |
| drive at the front axle | 40 % | 47 % | 36 % |
| grip of the rear tyres against the front ones | 100 % | 102 % | 98 % |
| turning mass (yaw), kg m² | 1950 | 2130 | 1790 |
| the computer drives the stage in | 60.2 s | 60.1 s | 59.3 s |

## What all cars share

- **Axles, track and tyres** (± 1.23 m, ± .78 m, radius .325 m). Road, puddles, tracks, spray, wheel blur and the shade below the car reckon with them.
- **Cabin, driver, steering wheel, windscreen with its rain**: those of the film. From the seat a car with a body of its own shows only what lies in front of the windscreen (draws with `hero` = 1: bonnet, wings, mirrors). From outside it brings its own cage, dashboard and panes, the cabin of the film is not drawn (it would come through the lower roof).
- **The sound of the engine**, tyres, brakes and links, engine bay under a lost bonnet.

A table of best times belongs to every car by itself: its number is the fingerprint of the physics ([scores.md](scores.md)). The best run, its ghost and the list of this computer are kept per car.

## Another car

1. `src/cars.ts`: numbers of the physics, places of the parts that can break, windows, lamps. `node test/cars.test.ts` lets the computer drive it and drives a run again from its record.
2. `pipeline/cars/<car>_shape.py` (surfaces) and `<car>.py` (shut lines, panels, lamps, everything bolted on), its livery in `livery.py`.
3. `FILM_DIR=<film> BUILD_DIR=<folder> CHROME=<browser> PY=<python> sh pipeline/cars/make.sh <car>` makes `public/assets/cars/<car>/`. About eight minutes on four cores, no graphics card needed.

Python with `bpy` (Blender 5.2 as a module), `numpy<2.4`, `scipy`, `pillow`, `embreex`, `xatlas`; in `BUILD_DIR/cars` once `npm i @fontsource/russo-one @fontsource/barlow-condensed @fontsource/protest-revolution @fontsource/saira-extra-condensed` for the letters of the liveries.

| step | script | what it does |
|---|---|---|
| livery | `livery.py`, `raster.mjs`, `textures.py`, `atlas.py` | five straight views of the car as SVG in millimetres, 8192² |
| build | `build.py` with `kit.py`, `<car>.py`, `wheels.py`, `interior.py`, `paintshop.py` | the car in Blender, 2 million triangles; `shoot.py` takes pictures of it with Cycles |
| parts | `game_parts.py` | all triangles in car space |
| mesh | `game_mesh.py`, `game_reduce.mjs` | reduced to about 100,000 like the VARG R4 (errors in `rule()`), turned the right way round, what nobody sees left out, one atlas for all; tyres, brakes and links from the pack of the VARG R4 |
| look | `game_bake.py what=look` | colour, normals of the full mesh, roughness, clear coat, metal, dirt, look of the lamps through their covers |
| light | `game_bake.py what=light` | the 24 lobes of [ARCHITECTURE.md](ARCHITECTURE.md) by rays: 192 per texel, one bounce off the car, the ground (albedo .12) and the driver in the way |
| pack | `game_pack.py` | `exterior.pack` and pictures as in [ASSETS.md](ASSETS.md) |
| hurt | `../car/hurt.py` | `hurt.pack`, the damaged body |

Look at the result alone: `/test/car_out.html?dir=/assets/cars/hoshi&view=lit&cam=34` (all views in [car_outside.md](car_outside.md)).

## Known

- From outside the windscreen of these two cars never cracks; from the seat it does.
- Lamps are opaque covers with their inside painted on, as on the VARG R4.
- Lamp beams and the shade on the road keep the places of the VARG R4, up to 35 cm away from those of the longer Hoshi.
