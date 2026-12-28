# Handling

What the car should be: real. Nobody steers, brakes or catches a slide but the player, and still somebody who has never played reaches the finish, and somebody who knows rally games can throw the car into a slide, hold it there and catch it. Keys first, a gamepad second. How the steering works is in [physics.md](physics.md#hands-and-feet); this page is about how it was tuned and what to watch when somebody changes it.

## People made of code

Nobody can judge a car by numbers alone, but a hundred beginners cannot be asked after every change. So there are two kinds of simulated people:

* `test/physics.drivers.ts`: they know their car, see everything .18 to .27 s late, have only keys, know how far their hands have turned the wheel, and steer against a slide themselves. Fast, for tests and for comparing cars.
* `test/feel.people.ts`: they see the road as far as a person sees it, react 180 to 360 ms late, judge bends wrong, brake too late, forget to lift, panic, steer against a slide too late or not at all, and press R when they are stuck. Three kinds: never played, plays sometimes, good. They drive the real game (`Game.update`), rules and rescue included.

| command | what it tells |
|---|---|
| `node test/feel.ts [n=100] [fps=30] [jitter=.5] [gearbox=manual]` | who arrives, time, resets, hits, metres beside the road, spins, the longest stand; `map=1`: where |
| `node test/feel.slides.ts` | five ways into a slide on an endless plane: angle, how long, does it swing over to the other side afterwards |
| `node test/feel.slides.ts bends=1` | a robot with keys that wants to go through six bends of the stage sideways |
| `node test/feel.steps.ts` | what a short tap and a held key do, at six speeds |
| `node test/feel.input.ts` | keyboard and gamepad, from the event to the front wheels |

All of them take `set=h.turn:.4,p.tarmac.mu:.9` to try other numbers of `HANDS` and `CAR` (`src/physics/params.ts`) without changing a file. Differences below 4 s between two tables of 100 people are chance: take more people, or other ones (`seed=1001`).

## Without help

Until now a steering help caught slides, calmed the car, followed the road a little and kept wheels from spinning and locking. A player who held a key into a slide saw the wheel turn the other way. Now nothing of that is left, and the numbers of the car had to do the work instead:

| the old stage, people who know their car | arrives in | spins |
|---|---|---|
| careful | 79 s | none, no contact |
| good | 63 s | none, no contact |
| clumsy: .27 s late, judges speed 10 % wrong | 71 s | none |
| never lifts, never brakes | 80 to 110 s | some, with 10 to 20 contacts |

| beginners in the game | arrive | middle time | resets |
|---|---|---|---|
| never played | 75 % | 158 s | 3.1 |
| sometimes | 100 % | 122 s | 1.7 |
| good | 100 % | 94 s | .8 |

What made the difference, one after the other, for somebody with keys:

1. **The steering gives way under load** (`steerGive`). Before, almost nobody arrived without help: a tap of .06 s was already too much.
2. **Front and rear tyres hold equally well** (`rearGrip`), 40 % of the torque at the front (`frontShare`). The car used to be loose on purpose, because the help caught it.
3. **The key against a slide turns the wheels 85 % of the way** to where the car goes (`counter`). With 100 % beginners were thrown over to the other side by 70°, now by 30°.
4. **The wheel springs back in .1 s** when the key is let go (`home`). Half as many swings after a slide as with .2 s.
5. Hands that need time to get going made everything worse; so did steering further than the car goes.

**The wheel in the picture is slower than the front wheels** (`src/physics/hands.ts`): the car answers in the first picture after the key, hands and arms follow as fast as hands can.

## Turning the numbers

| the car … | try |
|---|---|
| does not want to slide | `rearGrip` .97, `frontShare` down |
| swings to and fro after a slide | `frontShare` up, `counter` .8 |
| is too slow to catch | `flick`, `counter` up |
| jumps at short taps | `turn` or `steerGive` up |
| does not turn in | `grip` up |
| locks the front wheels in bends | `stop` down |
| comes round when braking in a bend | `brakeRear` down |

## What the player sees

* **Cockpit:** the head has weight. Braking throws it 3 cm forward and lets it nod, a bend leans it 1 to 3 cm to the outside, both well damped, on top of the roll and dive of the body. In a slide it looks up to 13° to where the car really goes, to the right only: to the left it looks already, and the helmet of the driver would hide the road.
* **From behind:** the camera looks along the way of the car, not along its nose: in a slide one sees the side of the car. It comes closer under braking and falls back when the car pulls away.
* **A hit** throws every camera that rides on the car or behind it: once forward and down, one or two damped swings, quiet after .4 s. It counts from 1.2 m/s of lost speed on and grows ever more slowly: up to 6 cm and 4° in the car, half a metre behind it; never into a trunk; the cameras beside the road stay still. The car in the picture follows its dent: it goes on into the tree by the depth of the dent, stays while it touches and comes back in a third of a second. Both come from the damage (`Damage.jerks`, `Damage.lean()`); the physics knows nothing of them.
* **Shake and the movements of the head** follow the setting "camera shake"; the direction and the distance of the camera behind the car do not.

## Keyboard and gamepad

* Both sides pressed: the last key counts, so a flick does not wait for the first finger. A tap shorter than a picture counts for one.
* Cmd and Alt lie beside the space bar (handbrake). The keys for driving stay with the game while one of them is down: Cmd with an arrow would leave the page. Cmd + W cannot be kept from the browser. macOS does not tell when a key is let go under Cmd, so letting go of Cmd lets go of everything.
* The window loses the focus: nothing is held any more; a key that still repeats is held again when it comes back.
* Stick: 6 % dead zone and a soft start, triggers 3 %. Whoever does more wins, keys or pad.
