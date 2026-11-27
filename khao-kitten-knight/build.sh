#!/bin/sh
# Rebuild the film from scratch: sh build.sh   (needs the Lemo-Opuscar library with the core + music tiers, and ffmpeg 7+ on PATH)
set -e
LIB=${LIB:-$HOME/lemo-opuscar}
export LIB
HERE=$(cd "$(dirname "$0")" && pwd)
[ -f "$LIB/core/render/video.mjs" ] || { echo "set LIB to the Lemo-Opuscar library folder"; exit 1; }
PY="$LIB/.venv/bin/python"
"$PY" "$LIB/core/audio/sampler.py" --need marimba recorder vibraphone glockenspiel woodblock shaker clarinet clarinet_stac bassoon_stac guitar_nylon ukulele
cd "$LIB"
node core/render/events.mjs "$HERE" --size 1080x1920                                   # timeline → events.json
"$PY" "$HERE/music/score.py"                                                           # original barcarolle → music/score.wav
"$PY" "$HERE/mix.py"                                                                   # foley + ambience + score → mix.wav
node core/render/video.mjs "$HERE" --fps 24 --workers 3 --size 1080x1920 --out "$HERE/out/video.mp4"
sh core/render/mux.sh "$HERE/out/video.mp4" "$HERE/mix.wav" "$HERE/little-khao-lotus-pond.mp4" 24 0   # −14 LUFS, no added grain (the paper is the grain)
node core/render/still.mjs "$HERE" 43.4 --size 1080x1920 --out "$HERE/out" && cp "$HERE/out/t_43.4.jpg" "$HERE/poster.jpg"
