# Sliding on purpose, and the drift mode

Nobody helps. The player throws the tail out, and he alone steers against it: a key turns the wheel to its own side and nowhere else ([physics.md](physics.md#hands-and-feet)). There was a helper once that turned the front wheels against every slide by itself and held the angle; it felt as if somebody else had his hands on the wheel, and it is gone.

Menu entry *Drift*, or `/?drift=1` (with `&s=300` from that place): a free drive with another car set-up and points.

## Driving

| | normal drive (all four wheels pull) | drift mode (rear wheels pull) |
|---|---|---|
| begin | handbrake (`Space` or `X`) and a key; slowly also gas and a key | gas and a key: 15° after .7 s; or the handbrake |
| the same key and gas | the slide stays at 35 to 45° | the car spins after 2 s |
| no key, gas | comes back by itself within 3 s | spins, more slowly |
| **the other key**, gas | straight after 1 s, and who keeps the key swings over to the other side | the angle grows to 50°, stays for a second and comes back slowly: tap the key to hold a slide |
| the other key, no gas | straight after 1 to 1.5 s | straight after 2 s |
| brake | turns on and stops | the same |

So a drift is held with the key **against** the slide and the foot on the gas: let the key go for a moment to get more angle, press it on to get less. Let go early when the car comes back, it needs a moment to calm down. From standing with gas and a key: circles on the spot.

**Gas and handbrake together:** in the normal drive the front wheels pull on while the rear ones stand, so the car keeps 5 to 10 km/h more and slides 1 to 7° less. In the drift mode only the rear wheels pull, and those are locked: the engine stays at its revs with the turbo full, and all of its power is there again .01 s after the handbrake is let go (it used to take .2 to 1.2 s, and the slide died meanwhile).

## The car of the drift mode

`driftCar(p)` (`src/physics/drift.ts`) makes it out of any car in any weather, the way such cars are built: 95 % of the torque at the rear, an open centre and a locked rear differential, 55 % more torque, 54° of lock, rear tyres with 8 % less grip, and tyres that let go softly. Nothing else is different from the normal drive, and nothing works only while the car slides.

A program with keys that sees everything .2 s late (`hold()` in the test) keeps a slide of about 25° for as long as it likes, with every car, in the wet, in the dry and in the snow. Without its key against the slide it spins.

## Points (`src/game/drift_score.ts`)

A drift begins at 10° and 18 km/h. Points = metres × angle; the factor grows with the time and with every change of side without a pause, up to ×6. Straight for 1.1 s: written down. A hit, a spin or 1.4 s beside the road: this drift is lost, the sum stays. The best drift of every car, weather and road is kept on this computer.

`node test/drift.test.ts [flat|roads|points|session]`
