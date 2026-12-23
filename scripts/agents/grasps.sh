#!/bin/bash
# grasps.sh <agent>...: both hands closed on all fifteen guns -> out/<agent>.grasp.json
cd "$(dirname "$0")"; [ -f /tmp/gunsfull.npz ] || python3 guns.py >/dev/null
for a in "$@"; do for s in quill,rifle,pistol,needle flicker,warden,shotgun,smg sniper,rattler,brawler,verdict saber,kestrel,anvil; do python3 grasp.py out/$a.agent out/$a.${s%%,*}.part.json $s >/dev/null & done; wait
python3 -c "
import json,glob,os
d={}
for f in glob.glob('out/$a.*.part.json'): d.update(json.load(open(f)));os.remove(f)
json.dump(d,open('out/$a.grasp.json','w'));print('$a',len(d),'guns')"; done
