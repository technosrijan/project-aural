import sys
from PIL import Image
# rows.py out W file,file,.. file,file,..
W=int(sys.argv[2]);out=[]
for a in sys.argv[3:]:
    r=[Image.open(x).convert('RGB') for x in a.split(',')];h0=min(i.height for i in r);r=[i.resize((int(i.width*h0/i.height),h0)) for i in r];k=W/sum(i.width for i in r);h=int(h0*k);im=Image.new('RGB',(W,h));x=0
    for i in r: j=i.resize((int(i.width*k)+1,h),Image.LANCZOS);im.paste(j,(x,0));x+=int(i.width*k)
    out.append(im)
im=Image.new('RGB',(W,sum(o.height for o in out)));y=0
for o in out: im.paste(o,(0,y));y+=o.height
im.save(sys.argv[1],quality=90)
