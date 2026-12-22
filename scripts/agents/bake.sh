#!/bin/bash
# bake.sh <agent>...: sculpts each agent at both levels of detail and packs it for the game
set -e; cd "$(dirname "$0")"; mkdir -p out; for a in "$@"; do [ -f base-male.npz ] || python3 base.py; python3 fit.py $a; g++ -O3 -march=native -ffast-math -std=c++17 -pthread $a.cpp -o out/$a.exe; out/$a.exe out/$a.bin 1 1 | tail -1; out/$a.exe out/$a.lo.bin 1 .46 | tail -1; python3 ${a}_moves.py; python3 pack.py $a "${OUT:-../../public/agents}/$a.agent" out/$a.bin out/$a.lo.bin; done
