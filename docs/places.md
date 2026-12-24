# The places

Four places, chosen in the menu entry *Place* or with `/?place=vidda`. What one drives on is the map of a place: a ring of 17 km and roads across ([maps.md](maps.md)), or the streets of the city ([city.md](city.md)). This page is about the *old roads* of the three places in the country, 1604 m each: everything that is small on a map comes from them, and the film still runs on the first one. A page knows one place from its start to its end: another one saves the choice and loads the page again.

| | Trollvei 84 | Bjørkedal 37 (`birk`) | Vindvidda 112 (`vidda`) |
|---|---|---|---|
| what grows there | dark spruce wood, the stage of the film | birches in autumn, brighter | heather, grass and stones, no trees; hills to the horizon |
| height of the road, m | −1.6 … 7.3 | −4.5 … 7.8 | −0.2 … 15.7 |
| things to hit | 11,994 | 9,532 | 1,352 |
| the computer drives the old road in | 60.2 s | 60.7 s | 60.4 s |

`src/places.ts` knows them: names, folder, and which files of `stage/` a place has of its own (`track road land scatter props light` and `ground_light`). The loader puts the folder of the place in their stead, everything else is shared. Only the files of the chosen place are loaded.

Every car has a table of best times of its own on every road and in every weather. The number follows by itself from the fingerprint of the physics, which drives on the road; `sheetOf()` names the lists of this computer. The server checks runs on the road of the film only: runs from other places stand in their tables unchecked.

## How a road is made (`pipeline/places`)

The road of the film is cut into ten pieces where it is straight and level. They are turned, some of them are driven the other way round, and put behind each other in another order (`lay.py`, `PLACES[...]["order"]`: −4 = piece four backwards). Nothing is mirrored, so signs can be read and trees stand upright. First and last piece keep their place, because the boards of start and finish stand there; so all roads are 1604 m long.

* Inside a piece everything still fits together: ground, plants, light, things to hit. Over a joint the heights of the ground are blended for 25 m on both sides, the slopes of the road for 14 m; physics and picture get the same numbers.
* `make.py` writes all packs of a place in 20 seconds: centre line, height grids, map of the world to (s, d) and things to hit; road mesh; land, cut exactly at the joints; plants; posts and signs; light volume (its sides are turned with the pieces), openness, light on the ground. The mirror images behind both ends are made anew.
* Below the land lies a coarse sheet that closes holes between pieces. The high moor has hills on it, up to 620 m away.
* What grows is a function in `places.py`: it may leave things out, turn them into others or change their size. A trunk that a car can hit goes with its tree.
* `bare` = no wood: light of the open sky everywhere. `lighter` = share of the open sky that thinner crowns let through.
* `search.py` looks for orders that make a good road: it never comes nearer to itself than 150 m.

```
BUILD_DIR=<folder> PY=<python with numpy, scipy, pillow> sh pipeline/places/make.sh vidda       one minute, needs only public/assets/stage
```

## The sun

Trees, stones, bushes, posts and hills throw real shadows, computed by `pipeline/sun/bake_places.py` out of the packs of the place ([sun.md](sun.md)). In the birch wood the sun stands elsewhere than in the film: 17° high at an azimuth of 20° (`sun` in `src/places.ts`, `PLACE_SUNS` in `pipeline/sun/frame.py`). With the 6.9° of the film only 3 % of its light would reach this road; from there it is half, and light and shade take turns every hundred metres. On the moor the sun of the film stays: 77 % of its light reach the road, and the long shadows cross it. After a change of the plants or of the road bake again:

```
BUILD_DIR=<folder> python pipeline/sun/bake_places.py birk && BUILD_DIR=<folder> python pipeline/sun/atlas.py place=birk       five to fifteen minutes on four cores
```

`node test/places.test.ts [vidda]`: steps and kinks of the road, places found again, nothing on the road, a drive of the computer on wet and on white ground, a run that is checked again.

## Known

* The picture behind the loading screen shows Trollvei.
