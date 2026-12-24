# The weather

`src/weather.ts` holds the seven weathers of the game. The menu entry *Weather* chooses one, `/?weather=snow` in the address does the same; nothing has to be loaded for it.

| | picture | ground | the computer drives the stage in |
|---|---|---|---|
| As in the film (`film`) | rain, a first hole in the clouds, low sun at the end; changes along the road | as in the film | 60.2 s |
| Evening sun (`sunny`) | the second sun of the film on the whole stage, dry road | no water, 9 % more grip | 58.6 s |
| Dry and grey (`grey`) | closed clouds, dry road | the same | 58.6 s |
| Downpour (`storm`) | most rain, wind, dark sky | puddles half as deep again, 7 % less grip | 63.8 s |
| Thick fog (`fog`) | twelve times the fog of the film, white under the crowns too; no rain, wet road | as in the film | 60.2 s |
| Night (`night`) | a hundredth of the sky: the lamps light the road; no rain, wet road | as in the film | 60.2 s |
| Snow (`snow`) | snow on road, land and plants, flakes | half the grip, soft curve | 80.3 s |

## How it works

* `WeatherSpec.at(s, out)` fills in the `Weather` of `src/types.ts` for a place of the stage. `wet`, `flakes`, `cover` and `wind` are new against the film; `FrameInput` takes them to the shaders as `F.wet`, `F.flakes`, `F.snow`.
* **Grip.** `physicsFor(car, weather)` mixes the numbers of the car (`CarParams`) with those of the ground: friction and slip curves, and `water`, a factor on the depth of the puddles. The film's weather gives back the car itself, so its records stay valid bit by bit.
* **Best times.** Every car has a table of its own in every weather, because the number of the weather goes into the fingerprint of the physics, also where the grip is the same (fog, night). `sheetOf()` names the lists of this computer, `checkRun()` finds car and weather of a run by itself.
* **Dry road.** `road.wgsl` lowers the level of the water by 26 mm times (1 − wet): no film, no puddles, no spray, light tarmac.
* **Windows.** Water is on them where something falls: rain, or the odd flake that melts. `damp` is the little that the film always has on its windows, 0 = dry glass stays dry (`RainInput` in `src/rain/rain.ts`). Puddles still splash on the windscreen when the road is wet.
* **Mist of the evening.** Its density follows the height above the sea of the film: 1 at 5 m, less above. `mist` (`F.mist`) limits it in low places: .9 on the road of the film, less on the lower roads and in the other weathers. `mist_sum()` is the exact integral of that curve; the older form lost all mist below 2.7 m except for a line at the height of the eyes.
* **Snow.** `snow_road()` and `snow_land()` in `road_common.wgsl` lay it over the finished material: loose beside the lines of the cars, rolled to a grey crust in them, gone where this car has just driven. `snow_on()` in `scatter_shade.wgsl` puts it on what looks upwards and sees the sky; plants below 28 cm are hidden. White ground throws light back (`ambient_fetch`, `soft_fetch`). `rain.wgsl` turns the drops into flakes, `emit.ts` lets the wheels raise a white cloud.
* **Evening sun on the whole stage.** The light volume of the evening was baked for s > 1040. In front of that `ambient.ts` takes the closed volume, as dark as the evening sky is against the closed one.

`node test/weather.test.ts [snow,storm]`: numbers, a drive in every weather, a run in the snow that is checked again.
