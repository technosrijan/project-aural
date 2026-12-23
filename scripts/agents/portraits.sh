#!/bin/bash
# portraits.sh: the four faces on cards, in the killfeed and on the death screen, from the packed agents themselves
cd "$(dirname "$0")"; O="${OUT:-../../public/agents}"; [ -f clips.npz ] || python3 base.py
p(){ RIM=$4 BG=$3 python3 view.py ../../public/agents/$1.agent /tmp/portrait-$2.png Idle_Loop:0.6 portrait 384; python3 -c "from PIL import Image;Image.open('/tmp/portrait-$2.png').convert('RGB').save('$O/face-$2.webp',quality=88,method=6)"; }
p vesper 0 2a8f94 .16,.55,.52; p kite 1 c9632a .60,.34,.14; p bramble 2 6f8a3a .30,.42,.12; p lumen 3 b0893c .55,.45,.24
