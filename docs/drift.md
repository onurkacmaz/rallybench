# Sliding on purpose, and the drift mode

Menu entry *Drift*, or `/?drift=1` (with `&s=300` from that place). It is a free drive with another car set-up and points. The slide itself (`src/physics/drift.ts`) works in every drive:

| | how it begins |
|---|---|
| drift mode | a key and the gas, at once, at any speed |
| free drive | handbrake (`Space` or `X`) and a key; or full throttle and a full key until the tail steps out |
| against the clock | handbrake and a key. Without it a stage is driven with the hands of `driver.ts` alone, bit by bit |

## Driving

* **Key and gas** ask for an angle: 46° at once, 57° when the key is held on, 66° with the handbrake (15 % less outside of the drift mode). The front wheels turn against the slide by themselves. **The road has no say in the angle.**
* **No key, but the gas**: the angle stays for .3 s and comes back slowly, about two seconds from 50° to straight. So short taps hold a slide. **Foot off the gas**: the car grips again within a second. **The other key** throws it over in .7 s.
* **Where the car goes** is another matter. At first it slides on the way it went; who holds the key is drawn into the bend. The steering help (settings) keeps the way of the car on the road, and lets the key choose the side of the road. At 0 it does nothing.
* **Into a side street**: the help looks where a tight bend to the side of the key would lead. If there is road, it lets go and the car turns off. With 45 km/h that works at most corners of the city, with 60 one has to brake first.
* From standing: circles on the spot.

## How it works

`Drifter.step()` runs with the physics and leaves four numbers, which `Driver` hands to the car (`Controls`):

* `share` → `slide`: how much of a slide this is. The drive goes to the rear axle, the front wheels may turn to 50°, the engine has twice the torque (`slideTorque`), and the gearbox takes the gear in which the rear wheels can turn fast enough: speed / cos(angle).
* `turn`: help to turn, up to 11 rad/s². Wanted turning speed = that of the way + (wanted angle − angle) / .2 s. A person feels the tail in the seat and catches it; a key cannot do that. In a steady slide it is about 1 rad/s²: the tyres do nearly all of it.
* `loose`: the rear tyres lose 22 % of their grip on tarmac, nothing on dirt and in the snow.
* `side`: share of the side force of the front tyres. The key draws with 45 %, with all of it after a second or with the handbrake. The help estimates what the rear tyres do to the way of the car and lets the front ones add what the road needs (`need − rear`), at any angle.

`driftCar(p)` makes the set-up of the drift mode out of any car in any weather: 5 % of the torque to the front axle, an open centre and a locked rear differential, 54° of lock, tyres that lose less when they slide.

The first version asked the road how much angle a key gets (a third of it on a straight) and braked by itself. On the short winding stage that was pleasant, in straight streets the car seemed to hold the road and to straighten its wheel whatever one did.

Somebody with keys who holds the gas, reacts after .2 s and brakes before tight bends (`person()` in the test) goes sideways on 72 to 75 % of the three old roads, 2 % beside the road.

## Points (`src/game/drift_score.ts`)

A drift begins at 10° and 18 km/h. Points = metres × angle; the factor grows with the time and with every change of side without a pause, up to ×6. Straight for 1.1 s: written down. A hit, a spin or 1.4 s beside the road: this drift is lost, the sum stays. The best drift of every car, weather and road is kept on this computer.

`node test/drift.test.ts [flat|roads|points|session]`
