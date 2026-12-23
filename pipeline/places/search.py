"""Looks for orders of the pieces that make a good road: it never comes near itself or the planes at its ends, and differs from the stage of the film.   BUILD_DIR=... python search.py [n=20000]"""
import sys, itertools
import numpy as np
from lay import Lay, load, CUTS
m, a = load("track"); rng = np.random.default_rng(int(sys.argv[2]) if len(sys.argv) > 2 else 1); found = []
for t in range(int(sys.argv[1]) if len(sys.argv) > 1 else 3000):
    o = [int(k) * (1 if rng.random() < .5 else -1) for k in rng.permutation(np.arange(1, len(CUTS) - 2))]; L = Lay(o, m, a); near, ends = L.room()
    if near < 150 or ends < 70: continue
    P = L.new[::40]; span = np.ptp(P, axis=0); found.append((near, ends, o, span.round().tolist(), float(L.z.min().round(1)), float(L.z.max().round(1))))
found.sort(key=lambda q: -min(q[0], q[1] * 1.6)); print(len(found), "roads"); [print(f"{q[0]:.0f} {q[1]:.0f}", q[2:]) for q in found[:25]]
