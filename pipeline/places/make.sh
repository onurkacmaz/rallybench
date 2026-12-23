#!/bin/sh
# Everything for one place:   BUILD_DIR=<folder> PY=<python> sh pipeline/places/make.sh vidda
# PY = Python with numpy, scipy, pillow (AVIF). Only the finished packs of the stage are needed, not the film.
set -e; here=$(cd "$(dirname "$0")" && pwd); repo=$here/../..; PY=${PY:-python3}; A=$repo/public/assets
for f in track road land scatter props light; do [ -d "$BUILD_DIR/stage/$f" ] || (cd "$repo" && node pipeline/lib/unpack.mjs "$A/stage/$f.pack" "$BUILD_DIR/stage/$f"); done
[ -d "$BUILD_DIR/stage/evening" ] || (cd "$repo" && node pipeline/lib/unpack.mjs "$A/sky/evening.pack" "$BUILD_DIR/stage/evening")
$PY "$here/make.py" "$1"; mkdir -p "$A/places/$1"
for f in track road land scatter props light; do (cd "$repo" && node pipeline/lib/squeeze.mjs "$BUILD_DIR/places/$1/$f.pack" "$A/places/$1/$f.pack" | tail -1); done; cp "$BUILD_DIR/places/$1/ground_light.avif" "$A/places/$1/"
