"""Builds one car from nothing: python build.py hoshi|kobold [q=fast|full] [details=0] [wheels=0] [cabin=0] -> BUILD_DIR/cars/<car>.blend"""
import sys, os, time, importlib, math, json
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import bpy, kit as K
from kit import *
import paintshop as PS
T0 = time.time(); log = lambda *a: print(f"[{time.time() - T0:5.1f}s]", *a, flush=True)
opt = dict(q.split("=", 1) for q in sys.argv[2:]); car = sys.argv[1]
if opt.get("q", "full") == "fast": K.QUAL.update(H=0.064, tol=12.0, etol=1.6, hmin=0.004, lmax=0.08)
rk.reset(); rk.collection("CAR"); MT.update(PS.materials(car)); A = importlib.import_module(car); S = A.S
A.body(); log("panels"); A.core(); log("core")
if hasattr(A, "details") and opt.get("details", "1") == "1": A.details(); log("details")
if opt.get("wheels", "1") == "1": import wheels; wheels.make(car, S, float(opt.get("steer", "0")), opt.get("q", "full") == "fast"); log("wheels")
if opt.get("cabin", "1") == "1": import interior; interior.make(A); log("cabin")
PS.livery(car, PAINTED); log("livery"); rk.stats(bpy.data.collections["CAR"])
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(K.WORK, car + ".blend"), compress=True)
