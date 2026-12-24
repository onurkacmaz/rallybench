# The drift mode

Menu entry *Drift*, or `/?drift=1` (with `&s=300` from that place). It is a free drive with another car set-up, other hands on the wheel, and points. Nothing of it touches the normal game: a run against the clock is driven with the same numbers as before (`fingerprint()`), and its records stay valid.

## Driving

* **Key and gas** ask for an angle, not for a wheel angle: the nose goes that far into the bend and stays there. The front wheels turn against the slide by themselves, the right foot feeds the rear wheels.
* **Handbrake** (or walking pace): the whole angle, wherever the car is. Otherwise the road has a say: on a straight the key gets a third of it.
* **No key**: the car comes straight again within a second, without a swing to the other side. **The other key** throws it over.
* Without the gas the key steers as always.
* *Steering help* in the settings is the strength of the help: it slows down before bends that are too tight for the speed and keeps the way of the car on the road as long as the key does not say something else. At 0 it only counter-steers.

## How it works (`src/physics/drift.ts`)

`driftCar(p)` makes the set-up out of any car in any weather: 5 % of the torque to the front axle, an open centre and a locked rear differential, 49° of lock, 7 % less grip at the rear, tyres that lose less when they slide.

`Drifter` replaces two parts of `Driver` while the car slides:

* `steer()`: wanted turning speed = that of the bend + (wanted angle − angle) / `time`; what is missing becomes side force of the front tyres, on top of the angle at which they roll freely.
* `foot()`: a sliding tyre pushes against the way in which its rubber slides. With wheel speed U, forward speed V cos β and side slip V sin β the direction of that push is atan((U − V cos β) / V sin β) from the axle. When it equals β, the whole push goes into the bend and the speed stays. So the foot chooses U: more spin when there is grip to spare, less when the car is too fast.
* `look()`: side acceleration that the road needs, and the highest speed for the bends ahead.

The numbers in `DRIFT` were not guessed but searched: some thousand simulated drives of a player with keys and .2 s of reaction on all three roads both ways, together with slides on flat ground with three cars and in the snow, judged by the time spent sideways, by the way beside the road, and by how steady the angle is.

## Points (`src/game/drift_score.ts`)

A drift begins at 10° and 18 km/h. Points = metres × angle; the factor grows with the time and with every change of side without a pause, up to ×6. Straight for 1.1 s: written down. A hit, a spin or 1.4 s beside the road: this drift is lost, the sum stays. The best drift of every car, weather and road is kept on this computer.

`node test/drift.test.ts [flat|roads|points|session]`
