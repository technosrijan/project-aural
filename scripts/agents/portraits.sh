#!/bin/bash
# portraits.sh: the four faces on cards, in the killfeed and on the death screen, from the sculpted agents themselves
cd "$(dirname "$0")"; O="${OUT:-../../public/agents}"
p(){ RIM=$5 BG=$4 python3 view.py $1 /tmp/portrait-$2.png $3 portrait 384; python3 -c "from PIL import Image;Image.open('/tmp/portrait-$2.png').convert('RGB').save('$O/face-$2.webp',quality=88,method=6)"; }
p vesper 0 lobby:0.6 2a8f94 .16,.55,.52; p kite 1 lobby:0.6 c9632a .60,.34,.14; p bramble 2 lobby:0.6 6f8a3a .30,.42,.12; p lumen 3 lobby:5.4 b0893c .55,.45,.24
