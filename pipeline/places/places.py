"""The places: order of the pieces of the road (lay.py; negative = driven the other way round) and what grows there."""
import numpy as np


def moor(names, variants, cls, var, s, d, sc, rng):
    """High moor: no trees and nothing that has fallen from them; heather, grass, moss and stones stay, and they are not so high."""
    n = np.array(names)[cls]; gone = np.isin(n, ["spruce_edge", "spruce_deep", "pine", "birch", "young_spruce", "small_birch", "rowan", "sapling", "stick", "stump", "log", "root_plate", "leaf", "fern", "bracken", "litter_leaf", "litter_twig", "litter_spray"]); r = rng.random(len(n)); keep = ~gone
    keep &= ~((n == "shrub") & (r > .35)); low = np.isin(n, ["grass_tall", "sedge"]); return dict(cls=cls, var=var, sc=np.where(low, (sc * .82).astype(int), sc), keep=keep)


def birches(names, variants, cls, var, s, d, sc, rng):
    """Birch wood in autumn: more than half of the spruces and pines become birches, the rest is gone; young spruces turn into small birches. The ground stays, without needles."""
    n = np.array(names)[cls]; r = rng.random(len(n)); pick = lambda k: np.array([i for i, v in enumerate(variants) if v.startswith(k)]); kind = {k: names.index(k) for k in ("birch", "small_birch")}; big, small = pick("birch_"), pick("small_birch"); keep = np.ones(len(n), bool); cls, var, sc, thick = cls.copy(), var.copy(), sc.copy(), np.ones(len(n))
    tall = np.isin(n, ["spruce_edge", "spruce_deep", "pine"]); keep &= ~(tall & (r > .58)); q = tall & keep; cls[q] = kind["birch"]; var[q] = rng.choice(big, q.sum()); sc[q] = rng.integers(68, 118, q.sum()); thick[q] = .62
    young = n == "young_spruce"; keep &= ~(young & (r > .7)); q = young & keep; cls[q] = kind["small_birch"]; var[q] = rng.choice(small, q.sum()); sc[q] = np.clip(sc[q] * rng.uniform(.8, 1.2, q.sum()), 50, 140).astype(int); thick[q] = .6
    keep &= ~(n == "root_plate"); return dict(cls=cls, var=var, sc=sc, keep=keep, thick=thick)


PLACES = {
    "birk": dict(order=[7, -2, -5, 6, 1, 4, 8, -3], lighter=.42, plants=birches, no_solids=[], seed=11),
    "vidda": dict(order=[-4, 1, 5, 2, -3, -6, 8, -7], bare=True, plants=moor, no_solids=["tree", "stump", "log", "bush", "stack"], hills=dict(reach=620.0, height=46.0, seed=4)),
}
