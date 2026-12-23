#!/bin/bash
# suit.sh <agent>...: an armoured agent, modelled at three levels of detail and packed (OUT=folder; FULL, LITE and FAR = share of the triangles)
set -e; cd "$(dirname "$0")"; mkdir -p out; [ -f clips.npz ] || python3 base.py >/dev/null
for a in "$@"; do python3 fit.py $a >/dev/null; g++ -O3 -march=native -ffast-math -std=c++17 -pthread $a.cpp -o out/$a.exe
  out/$a.exe out/$a.bin 1 ${FULL:-1} | tail -1 & out/$a.exe out/$a.lo.bin 1 ${LITE:-.5} | tail -1 & out/$a.exe out/$a.far.bin 1 ${FAR:-.2} | tail -1; wait; python3 pack.py $a "${OUT:-out}/$a.agent" out/$a.bin out/$a.lo.bin out/$a.far.bin; done
