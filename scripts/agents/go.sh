#!/bin/bash
# go.sh <agent>: quick look while modelling
./suit.sh $1 | tail -1; (python3 suitview.py out/$1.agent /tmp/a.jpg Idle_Loop:0.6 front,q,side,back 1000 & python3 suitview.py out/$1.agent /tmp/b.jpg ${2:-lobby:0:.5:rifle} ${3:-front,q2@bust,q@head} 1000; wait)
