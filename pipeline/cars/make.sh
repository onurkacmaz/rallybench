#!/bin/sh
# Everything for one car, from the scripts to public/assets/cars/<car>:   FILM_DIR=<film> BUILD_DIR=<folder> CHROME=<browser> sh pipeline/cars/make.sh hoshi [first step: livery build parts mesh look light pack hurt]
# PY = Python with bpy, numpy, scipy, pillow, embreex, xatlas (docs/cars.md)
set -e; car=$1; from=${2:-livery}; PY=${PY:-python3}; here=$(cd "$(dirname "$0")" && pwd); repo=$here/../..; W=$BUILD_DIR/cars; A=$repo/public/assets; go=0; mkdir -p "$W"
for s in exterior driver wheel cabin; do [ -d "$W/unpack/$s" ] || (cd "$repo" && node pipeline/car/in_unpack.mjs "$A/car/$s.pack" "$W/unpack/$s"); done
step() { if [ "$from" = "$1" ]; then go=1; fi; [ $go = 1 ]; }
if step livery; then
  $PY "$here/textures.py" game; $PY "$here/livery.py" "$car"; (cd "$repo" && node pipeline/cars/raster.mjs names && node pipeline/cars/raster.mjs "$car"); $PY "$here/textures.py" "$car"; fi
if step build; then $PY "$here/build.py" "$car"; fi
if step parts; then $PY "$here/game_parts.py" "$car"; fi
if step mesh; then $PY "$here/game_mesh.py" "$car"; fi
if step look; then $PY "$here/game_bake.py" "$car" what=look; fi
if step light; then $PY "$here/game_bake.py" "$car" what=light; fi
if step pack; then $PY "$here/game_pack.py" "$car" "$A/cars/$car"; (cd "$repo" && node pipeline/lib/squeeze.mjs "$W/$car/exterior.raw.pack" "$A/cars/$car/exterior.pack"); fi
if step hurt; then
  U=$W/$car/unpack; mkdir -p "$U"; for s in driver wheel cabin; do ln -sfn "$W/unpack/$s" "$U/$s"; done
  (cd "$repo" && node pipeline/car/in_unpack.mjs "$A/cars/$car/exterior.pack" "$U/exterior" && node pipeline/car/in_unpack.mjs "$A/rain/glass.pack" "$U/glass")
  $PY "$repo/pipeline/car/hurt.py" "$U" "$W/$car/names.npz" - "$W/$car/hurt.raw.pack" "$A/cars/$car/exterior_base.avif"; (cd "$repo" && node pipeline/lib/squeeze.mjs "$W/$car/hurt.raw.pack" "$A/cars/$car/hurt.pack"); fi
