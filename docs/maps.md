# The maps

Every place is a map: a closed ring of road, which is the stage, and roads that join parts of the ring. A stage is 17 km long, six minutes even for a car that never brakes, about ten and a half for the computer. In the free drive nobody ever comes to an end: the ring closes, and at every junction one may turn off.

| | ring | roads across | the computer drives the ring in |
|---|---|---|---|
| Trollvei 84 | 16.6 km | 6, together 8.4 km | 10.5 min |
| Bjørkedal 37 (`birk`) | 17.1 km | 5, 6.2 km | 10.4 min |
| Vindvidda 112 (`vidda`) | 17.1 km | 4, 7.6 km | 10.3 min |
| Lyshavn 9 (`havn`), the city | 15.8 km | all other streets, 55 km | 10.1 min |

The city works differently in many ways and has a page of its own: [city.md](city.md). This page is about the other three.

## One old road, many new ones

The old road of a place, 1.6 km long, holds everything that is small: ruts, puddles, ditches, trunks, the light under the crowns. A map stores only where its roads run and, for every 9.6 m of them (a *cell*), which cell of the old road lies there, and whether it is turned round. So 25 km of road cost one megabyte.

* `pipeline/maps/design.py` draws a ring and the roads across by lots, keeps them away from themselves, fits heights that are nowhere steeper than 9 %, works out a racing line and picks the cells: neighbours stay together as long as the bend fits to them. The first 1440 m of the ring are the old road itself. `show=<png>` draws the plan.
* `pipeline/maps/verge.py` paints what grows on the first 26 m beside the road into a grid.
* Where two cells do not follow each other their heights, their water and their light are blended over one cell.

```
BUILD_DIR=<folder> python pipeline/maps/design.py vidda show=1                                        half a minute, needs numpy and scipy
node pipeline/car/in_unpack.mjs public/assets/places/vidda/land.pack <folder>                          the ground of the old road
python pipeline/maps/verge.py <folder> public/assets/maps/vidda/verge.pack
python pipeline/maps/town.py                                                                          the city, half a minute, needs shapely too
```

## For the physics

`src/world/net.ts` is what all nets of roads share, `src/world/map.ts` the maps of the country: a `Track` like the road of the film. All roads share one `s`: the ring begins at 0 and is closed, every other road has a stretch of its own far behind it. Near a junction both roads have a say in the ground, so it is the same from whichever road one looks. `choose()` tells after every step whether the car has turned into another road; in a run against the clock only the ring counts. Trunks and stones of a cell are made when somebody comes near.

A ring has its own fingerprint, so the tables of times of the old short stages stay as they are and the long ones begin empty (`sheetOf(…, true)`).

## The picture

Nothing of a map can be stored as a mesh. Up to two workers (`src/world/make/`) make it while somebody drives, in the formats of the old packs, so that all shaders stay the same: fine and coarse road, land beside it, squares of land in three sizes, plants, posts and signs.

* `src/render/stream.ts` asks for what is missing around the camera, the large squares at the horizon first, then near things, and throws away what lies behind. `map_ground.ts`, `map_props.ts` and `scatter.ts` keep the pieces in large buffers with room for them.
* All light is baked for the old road. A small table on the graphics card (`strips`) tells the shaders which stretch of it lies in every cell and how far it is turned (`strip_at()` in `ambient.wgsl`).
* The low sun cannot be baked. `map_sun.ts` draws what stands around the camera as the sun sees it, once near and fine, once wide; a picture holds until the camera has gone some metres, and never more than one is made per frame.
* After a jump of the car the picture stays dark until the ground around it is there (`wait()` in `app.ts`).

The small map in the corner turns with the car. `M` shows the whole one.

`node test/maps.test.ts [vidda]`: roads without steps, places found again, junctions that fit, nothing on the road, a round of the computer.
