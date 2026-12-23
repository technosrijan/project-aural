"""
The app icon, the loading screen's backdrop and the pictures iOS shows before the page has painted, from
the two pictures the owner made: python3 scripts/make-brand.py <folder with icon-source.png and loading-source.png>
Needs Pillow and numpy.

The icon is Riff's helmet alone (the whole picture is too busy at 60 points) on a pink to violet ground.
"""
import base64, io, os, re, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
S=Image.open(os.path.join(sys.argv[1],'icon-source.png')).convert('RGB')
X,Y,N=640,40,1000
c=S.crop((X,Y,X+N,Y+N)); a=np.asarray(c).astype(float)
def poly(pts):
    m=Image.new('L',(N*2,N*2),0); ImageDraw.Draw(m).polygon([(x/1.932*2,y/1.932*2) for x,y in pts],fill=255); return np.asarray(m.resize((N,N),Image.LANCZOS)).astype(float)/255
# traced: everything left of the helmet and collar (the A), and everything right of the collar (the radio)
L=[(400,1932),(335,1750),(268,1548),(300,1505),(345,1465),(420,1412),(508,1366),(485,1322),(452,1240),(424,1150),(362,1102),(322,1040),(304,960),(309,870),(327,805),(376,762),(378,700),(396,615),(424,530),(474,430),(530,362),(560,330),(380,330),(0,430),(0,1932)]
# the helmet's right edge, and its left ear, which is as dark as the night behind it
H=[(1170,222),(1250,262),(1330,325),(1400,405),(1455,490),(1496,585),(1520,690),(1526,755),(1572,800),(1586,900),(1577,1010),(1552,1072),(1492,1132),(1470,1230),(1448,1322),(1932,1322),(1932,150),(1170,150)]
E=[(385,745),(420,745),(480,820),(500,960),(490,1060),(440,1150),(424,1150),(365,1100),(325,1040),(307,960),(312,870),(330,805),(380,762)]
R=[(1452,1326),(1520,1372),(1580,1438),(1550,1570),(1506,1725),(1480,1932),(1932,1932),(1932,1200),(1500,1200)]
left,right=np.maximum(poly(L),0),np.maximum(poly(R),poly(H))
bgcol=(a.max(2)<92)&(a[...,2]>=a[...,0]*0.55)
seed=np.zeros((N,N),bool); seed[150:240,5:60]=1; seed[20:500,930:990]=1
m=seed
while True:
    g=m.copy(); g[1:]|=m[:-1]; g[:-1]|=m[1:]; g[:,1:]|=m[:,:-1]; g[:,:-1]|=m[:,1:]; g&=bgcol|seed
    if (g==m).all(): break
    m=g
m=m.astype(float)
# bits floating in the background belong to it
box=np.zeros((N,N)); box[430:760,845:]=1; box[215:270,115:145]=1
bg=np.maximum(np.maximum(m,box*(1-0)),np.maximum(left,right))
bg*=1-poly(E)
fg=Image.fromarray(((1-bg)*255).astype('uint8')).filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.GaussianBlur(1.1))
yy,xx=np.mgrid[0:N,0:N]
def mix(p,q,t): t=t[...,None]; return np.array(p)*(1-t)+np.array(q)*t
def ground():
    r=np.clip(np.hypot((xx-490)/640,(yy-520)/640),0,1)
    return mix((236,48,142),(70,16,122),np.clip(r*1.15,0,1)**1.05)
def make():
    G=ground()
    # slanted light, as in the picture's own background
    s=((xx*0.72+yy)%430)/430; band=np.where((s>.62)&(s<.80),1.10,1.0)[...,None]; G=np.clip(G*band,0,255)
    f=np.asarray(fg).astype(float)[...,None]/255
    # a dark edge close behind the helmet keeps it off the bright ground
    halo=np.asarray(fg.filter(ImageFilter.GaussianBlur(14))).astype(float)[...,None]/255
    G=G*(1-0.45*halo)
    return Image.fromarray((a*f+G*(1-f)).clip(0,255).astype('uint8'))

icon=make()
def out(im,n,p): im.resize((n,n),Image.LANCZOS).filter(ImageFilter.UnsharpMask(0.6,60,2)).quantize(256,dither=Image.Dither.FLOYDSTEINBERG).convert('RGB').save(p,optimize=True) if n>400 else im.resize((n,n),Image.LANCZOS).filter(ImageFilter.UnsharpMask(0.6,60,2)).save(p,optimize=True)
tight=icon.crop((63,50,923,910))
out(tight,180,'public/icons/riff-180.png'); out(tight,192,'public/icons/riff-192.png'); out(tight,512,'public/icons/riff-512.png')
# Android cuts its own shape out of this one, so the helmet keeps to the middle
out(icon,512,'public/icons/riff-mask-512.png')

# the backdrop: the whole width, cut above the mark in the corner
P=Image.open(os.path.join(sys.argv[1],'loading-source.png')).convert('RGB').crop((0,24,2688,1334))
P.resize((2048,998),Image.LANCZOS).save('public/brand/squad.webp',quality=66,method=6)
b=io.BytesIO(); P.resize((40,20),Image.LANCZOS).filter(ImageFilter.GaussianBlur(1.1)).save(b,'WEBP',quality=40,method=6)
tiny='data:image/webp;base64,'+base64.b64encode(b.getvalue()).decode()

# before the page: the same picture, framed and shaded the way index.html does it, one for each iPhone and way of holding it
PHONES=[(375,667,2),(375,812,3),(390,844,3),(393,852,3),(402,874,3),(414,896,2),(414,896,3),(420,912,3),(428,926,3),(430,932,3),(440,956,3)]
STOPS=[(0,.0),(.45,.0),(.72,.62),(1,.94)]  # keep in step with #boot .b-shade
def framed(W,H):
    s=max(W/P.width,H/P.height); w,h=round(P.width*s),round(P.height*s); fx=.41 if H>W else .5
    im=P.resize((w,h),Image.LANCZOS); x,y=round((w-W)*fx),round((h-H)*.5); im=im.crop((x,y,x+W,y+H))
    t=np.linspace(0,1,H); a=np.interp(t,[q[0] for q in STOPS],[q[1] for q in STOPS])[:,None,None]
    return Image.fromarray((np.asarray(im)*(1-a)+np.array((7,6,18))*a).round().astype('uint8'))
links=[]
for w,h,d in PHONES:
    for way,(W,H) in (('portrait',(w*d,h*d)),('landscape',(h*d,w*d))):
        n=f'brand/launch-{W}x{H}.jpg'; framed(W,H).save('public/'+n,quality=62,optimize=True,progressive=True)
        links.append(f'    <link rel="apple-touch-startup-image" media="(device-width: {w}px) and (device-height: {h}px) and (-webkit-device-pixel-ratio: {d}) and (orientation: {way})" href="{n}" />')
s=open('index.html').read()
s=re.sub(r'(<!-- launch pictures[^\n]*-->\n).*?(    <!-- end -->)',lambda m:m[1]+'\n'.join(links)+'\n'+m[2],s,flags=re.S)
s=re.sub(r"(--b-tiny: url\()[^)]*",lambda m:m[1]+tiny,s)
open('index.html','w').write(s)
