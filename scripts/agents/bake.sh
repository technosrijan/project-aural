#!/bin/bash
# bake.sh <agent>...: sculpts each agent at both levels of detail, settles its proportions (proportions.py) and packs it for the game with a sparse size for across the map
set -e; cd "$(dirname "$0")"; mkdir -p out; g++ -O3 -march=native -ffast-math -std=c++17 -pthread far.cpp -o out/far.exe
for a in "$@"; do
  [ -f base-male.npz ] || python3 base.py; python3 fit.py $a; g++ -O3 -march=native -ffast-math -std=c++17 -pthread $a.cpp -o out/$a.exe
  out/$a.exe out/$a.bin 1 1 | tail -1; out/$a.exe out/$a.lo.bin 1 .46 | tail -1
  python3 pack.py $a out/$a.two.agent out/$a.bin out/$a.lo.bin; python3 proportions.py out/$a.two.agent out/$a.set.agent; python3 addfar.py out/$a.set.agent "${OUT:-../../public/agents}/$a.agent"
done
