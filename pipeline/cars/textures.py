"""Pictures of the game as PNG for Blender, and the tiles of raster.mjs as one livery: python textures.py game | hoshi | kobold"""
import os, sys
from PIL import Image
REPO = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."); TEX = os.path.join(os.environ["BUILD_DIR"], "cars", "tex"); os.makedirs(TEX, exist_ok=True); what = sys.argv[1]; src = lambda *p: Image.open(os.path.join(REPO, "public", "assets", *p)); out = lambda f: os.path.join(TEX, f)
if what == "game":
    for s in ("driver", "wheel"):
        for k in ("base", "orm"): src("car", f"{s}_{k}.avif").convert("RGB").resize((2048, 2048), Image.LANCZOS).save(out(f"{s}_{k}.png"))
    src("stage", "tex", "road_agg_c.avif").convert("RGB").save(out("road_c.png")); src("stage", "tex", "road_agg_n.avif").split()[3].save(out("road_h.png")); src("stage", "tex", "road_crack.avif").split()[0].save(out("road_crack.png")); src("stage", "tex", "tile_c.avif").convert("RGB").crop((0, 0, 1024, 1024)).save(out("litter_c.png"))
else:
    I = Image.new("RGB", (8192, 8192))
    for i, p in enumerate(((0, 0), (4096, 0), (0, 4096), (4096, 4096))): I.paste(Image.open(out(f"{what}_t{i}.png")).convert("RGB"), p)
    I.save(out(what + "_livery.png"), compress_level=1)
