# The city: Lyshavn 9

An invented harbour town of 2.9 × 1.9 km with 72 km of streets: a centre with high houses, an old town with setts, homes, gardens on the hill, a park with a big wheel, a river with six bridges, a harbour with cranes, containers and ships. `?place=havn`. The stage is a closed way of 15.8 km through 122 of its streets; where it turns off, barriers and arrow boards close the others. In the free drive all streets are open.

## How it is made

`pipeline/maps/town.py` draws the plan in half a minute, by rules and lots:

1. A net of streets, bent; seven widths and kinds (avenue, main street, side street, old street, quay, port). A river cuts it, the sea ends it in the south.
2. What a street is not is a block. What a block is follows from its place: centre, homes, old town, gardens, works, port, squares, parks.
3. Lots along the sides of the blocks, each with a house: style, floors, roof, shops.
4. What stands on the pavement: lamps, lights, signs, trees, benches, parked cars, containers.
5. The way of the stage, with a racing line like on the other maps.

It writes `assets/maps/havn/town.pack` (4 MB: outlines, houses, things, height of the land, distance to the kerb on a grid of one metre) and `scatter.pack` (trees, shrubs, leaves). There are no models and no photographs of houses in it: shapes and pictures are worked out while loading.

## For the physics (`src/world/town.ts`)

`TownTrack` is a `Track` like the others: road 0 is the stage, the streets that it leaves out are roads of their own. But the ground is one function of the place in the world, land plus a kerb of 12 cm where a block begins, so no street has to know of another. Houses, fences and parked cars are upright walls (`Wall`); `collide.ts` holds the corners of the body against them. Lamp posts, traffic lights, signs, bins, benches and barriers break away, each with its own mass. Who drives into the harbour is put back.

## The picture

* `src/world/make/town_maker.ts`: the ground as one mesh, houses as plain faces, everything small on them (balconies, cornices, awnings, chimneys, rails) as 170,000 boxes. `town_things.ts`: thirty kinds of furniture as shapes with two levels of detail. `signs.ts` and `src/render/town_signs.ts`: a sheet with all shop signs, posters, street names and traffic signs, painted on a canvas while loading. All names are invented.
* `src/render/town.ts` draws them in three parts. Nothing is streamed, the whole city stays in memory (about 60 MB); per picture only the squares in view are chosen.
* `town_house.wgsl` draws everything on a wall out of the number of the house: bays, floors, windows with depth, rooms with lamps, curtains and blinds behind them, shops with goods, doors, bricks, boards. What a pane mirrors is the sky and the houses on the other side.
* `town_ground.wgsl`: tarmac with repairs, paint, crossings for people, tram rails, drains, setts, slabs, lawns, puddles in the hollows and along the gutter. It uses the light of the wet road of the film, so signs and windows shine in it.
* Light: `town_light.ts` works out how much sky every place sees between the houses, and where lamps, shop windows and signs light the pavement. `town_cube()` in `ambient.wgsl` gives it to everything, the car too. `lightsOf()` in `src/app/frame.ts` says how many lamps burn in which weather: all at night, most under rain and fog, few in the evening, none under a dry grey sky. Where they burn, the lamps of the car are up to 1.6 times as strong, else one would not see their light on the street. The lens throws stars from everything that is brighter than 34 after the exposure (`flareFrom`): lamps may, the wet street may not (`STREET_MOST`), nor the water that the wheels throw (`lamps_on_water()` in `src/fx/light.wgsl`). The mirror of the road is smoothed there (`calm()` in `probe_mirror.wgsl`), because lights smaller than a pixel would blink. Nothing that is drawn into the cube around the car may look into that cube (`town_far()`): a wet street seen at a flat angle gives back nearly all light, so it would grow from picture to picture. Water, mud and smoke look up their light with `light_place()`: x, y of the world in the city. Open water mirrors only the sky: without houses nearby there is no wall that a ray could meet. `lost` of the tarmac (slopes that are too small to be seen) never goes down to 0: `film_heights()` in `around.wgsl` is not fitted for that.
* The traffic lights change every 26 seconds; while a stage is driven they blink amber. Tyres leave black marks on dry streets.
