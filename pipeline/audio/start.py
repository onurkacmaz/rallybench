"""A recording of an engine that is started, cut for the game.    python pipeline/audio/start.py RECORDING from=.18 [catch=.80] [out=public/assets/audio/start.pack]        numpy, ffmpeg with libopus

from = where the starter begins in the recording, s. catch = seconds after that at which the engine fires by itself: START.crank in src/physics/powertrain.ts, the game's own engine takes over from there (src/audio/starter.ts).
The recording loses its rumble below 40 Hz, gets the same loudness whatever it was, and fades out after the engine has caught. Where it comes from: docs/sounds.md."""
import os, subprocess, sys, tempfile, wave
sys.dont_write_bytecode = True
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); SR = 48000; opt = dict(a.split("=", 1) for a in sys.argv[2:]); at, catch, out = float(opt["from"]), float(opt.get("catch", .80)), opt.get("out", os.path.join(HERE, "..", "..", "public", "assets", "audio", "start.pack"))
x = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", sys.argv[1], "-ac", "1", "-ar", str(SR), "-af", "highpass=f=40", "-f", "f32le", "-"], stdout=subprocess.PIPE, check=True).stdout, "<f4").copy(); a = int(at * SR); x = x[a:a + int((catch + 1.4) * SR)]; t = np.arange(len(x)) / SR
x *= np.clip(t / .004, 0, 1) * np.clip((catch + 1.4 - t) / .9, 0, 1) ** 1.5; turned = x[int(.05 * SR):int(catch * SR)]; x *= .19 / np.sqrt((turned ** 2).mean()); x = np.where(np.abs(x) > .55, np.sign(x) * (.55 + .25 * np.tanh((np.abs(x) - .55) / .25)), x)      # stays below the click of .9 by which the game finds the beginning
with tempfile.TemporaryDirectory() as d:
    w = wave.open(d + "/start_1.wav", "wb"); w.setparams((1, 2, SR, 0, "NONE", "")); w.writeframes((x * 32767).astype("<i2").tobytes()); w.close(); subprocess.run([sys.executable, os.path.join(HERE, "clips.py"), d, out, "rate=112"], check=True)
