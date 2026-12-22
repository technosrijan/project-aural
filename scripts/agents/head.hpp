// head.hpp: a face from its landmarks. All four agents share the anatomy, never the numbers.
#pragma once
#include "body.hpp"
struct Face{
  V o{0,1.722f,-.006f};float k=1.06f;           // the middle of the eye line, and how big the head is
  float wide=.066f,jawW=.047f,jawY=-.064f,chinW=.012f,chinY=-.103f,chinZ=.074f,jawR=.017f; // the lower face
  float cheek=1,cheekY=-.016f,brow=1,browY=.0165f,hollow=1;                       // cheekbones, brow ridge, hollow under the cheek
  float eyeX=.0315f,eyeR=.0132f,eyeW=.0168f,eyeUp=.0062f,eyeLow=.0048f,tilt=.10f,eyeZ=.0705f; // the eyes
  float noseW=1,noseL=-.034f,noseZ=.1085f,bridge=1;float mouthW=.0215f,lipU=1,lipL=1,mouthY=-.0645f;
  Col skin=hex(0xd9a07c),lip=hex(0xb06a58),brows=hex(0x17141a),iris=hex(0x3fc6c0),blush=hex(0xc97a5e);float stubble=0;Col beard=hex(0x3a2c2a);
  function<Col(V,Col)> over;float browTilt=0,smirk=0,throat=1;float neckR=.052f;V neckA{0,1.50f,-.05f};
  V in(V p)const{return (p-o)*(1/k);} V out(V q)const{return q*k+o;}
  float sdf(V P)const{V p=in(P);float ax=sqrtf(p.x*p.x+1e-7f);V s(ax,p.y,p.z);
    float skull=ellipsoid(p-V(0,.034f,-.014f),V(.0735f,.084f,.0985f));
    // the brow and temples are flat planes, not a ball
    skull=X(skull,halfspace(s-V(.0685f,.03f,.0),V(1,.02f,.12f),0),.03f);
    float d=skull;
    float mask=ellipsoid(p-V(0,-.022f,.030f),V(wide*.93f,.080f,.0575f));d=U(d,mask,.035f);
    // jaw: from under the ear to the chin
    V jc(jawW,jawY,.004f),ch(chinW,chinY+.012f,chinZ);float jaw=cone(s,jc,ch,jawR*.95f,jawR*.88f);jaw=U(jaw,cone(s,V(jawW+.006f,-.012f,-.008f),jc,.014f,jawR*.92f),.012f);
    float floor=ellipsoid(p-V(0,chinY+.030f,.036f),V(jawW*.95f,.030f,.044f));jaw=U(jaw,floor,.02f);d=U(d,jaw,.026f);
    d=U(d,ellipsoid(p-V(0,chinY+.0105f,chinZ+.0055f),V(chinW+.006f,.0115f,.0115f)),.014f);
    // the hollow under the cheekbone, then the cheekbone itself
    d=S(d,ellipsoid(rz(s-V(.0640f+.004f*(1-hollow),-.047f,.050f),.35f),V(.0135f*hollow+.003f,.028f,.027f)),.020f);
    d=U(d,ellipsoid(ry(rz(s-V(.0475f,cheekY-.003f,.0545f),-.30f),.62f),V(.0205f,.0100f*cheek,.0135f)),.018f);
    // eye sockets, then the brow over them
    d=S(d,ellipsoid(s-V(eyeX+.001f,.0005f,.0905f),V(.0215f,.0125f,.0150f)),.016f);
    d=S(d,ellipsoid(s-V(.0135f,.001f,.0930f),V(.0070f,.0130f,.0095f)),.010f);
    d=U(d,cone(s,V(.010f,browY+.0005f,.0835f),V(.047f,browY+.0045f,.0655f),.0070f*brow,.0050f*brow),.013f);
    // nose
    float n=cone(p,V(0,.012f,.0815f),V(0,noseL+.004f,noseZ-.0085f),.0052f*bridge,.0074f*noseW);n=U(n,ellipsoid(p-V(0,noseL,noseZ-.0085f),V(.0088f*noseW,.0074f,.0085f)),.006f);
    n=U(n,ellipsoid(s-V(.0104f*noseW,noseL-.0022f,.0905f),V(.0060f*noseW,.0062f,.0092f)),.0055f);d=U(d,n,.0095f);
    d=S(d,ellipsoid(s-V(.0052f*noseW,noseL-.0085f,.0955f),V(.0030f*noseW,.0026f,.0048f)),.003f);
    // mouth: the muzzle, two lips and the line between them
    d=U(d,ellipsoid(p-V(0,mouthY+.002f,.066f),V(.030f,.020f,.0265f)),.018f);
    d=S(d,capsule(p,V(0,mouthY+.017f,.0965f),V(0,mouthY+.008f,.0975f),.0014f),.006f);
    float c=mouthY-.0012f*cosf(ax/mouthW*PI)*.6f+smirk*smooth(.2f,1.1f,p.x/mouthW);
    float z0=.0905f-ax*ax*13.f;
    float up=ellipsoid(s-V(.0062f,c+.0042f,z0-.0002f),V(mouthW*.70f,.0040f*lipU,.0060f)),lo=ellipsoid(p-V(0,c-.0052f,.0888f),V(mouthW*.70f,.0050f*lipL,.0068f));d=U(d,U(up,lo,.0012f),.0042f);
    d=S(d,box(p-V(0,c,z0+.006f),V(mouthW,.00055f,.0105f),.0003f),.0024f);
    d=S(d,sphere(s-V(mouthW+.0005f,c-.0002f,.0835f),.0021f),.005f);
    d=S(d,ellipsoid(p-V(0,chinY+.0275f,chinZ+.0225f),V(.013f,.0040f,.0055f)),.010f);
    // lids: a skin over the ball, cut to an almond
    V e=rz(s-V(eyeX,0,eyeZ),-tilt);float ball=len(e)-eyeR;float lid=max(len(e)-(eyeR+.0021f),-e.z-.002f);d=U(d,lid,.0045f);
    float yy=e.y>0?e.y/eyeUp:e.y/eyeLow;float xx=(e.x+.0008f)/(eyeW*.80f);float alm=(sqrtf(yy*yy+xx*xx*1.0f)-1)*min(eyeUp,eyeLow);if(e.z<.002f)alm=max(alm,.002f-e.z);d=S(d,max(alm,-e.z),.0012f);
    // the crease above the lid
    {float a=atan2f(e.y,e.x);float ry_=sqrtf(e.x*e.x+e.y*e.y*2.0f);if(e.y>0&&e.z>0)d+=.0011f*expf(-powf((ry_-.0152f)/.0013f,2))*smooth(0,.5f,a)*smooth(0,.5f,PI-a);}
    d=S(d,ball-.0002f,.0004f);
    // ears
    {V q=ry(rz(s-V(.0725f,-.006f,-.012f),-.10f),-.36f);float ear=ellipsoid(q-V(0,.002f,0),V(.0065f,.0300f,.0175f));ear=U(ear,ellipsoid(q-V(0,-.022f,.005f),V(.0055f,.0100f,.0085f)),.008f);ear=S(ear,ellipsoid(q-V(.0065f,.006f,.0005f),V(.0050f,.0190f,.0098f)),.004f);ear=U(ear,ellipsoid(q-V(.0025f,-.004f,.0110f),V(.0035f,.0055f,.0032f)),.004f);d=U(d,ear,.007f);}
    d*=k;
    // neck: a column with its two cords and the throat
    float nk=cone(P,neckA,out(V(0,-.045f,-.022f)),neckR*1.10f,neckR);V as=P;as.x=fabsf(as.x);if(throat>0)nk=U(nk,sphere(P-V(0,o.y-.132f,.012f),.0095f*throat),.016f);
    return U(d,nk,.016f);}
  Col paint(V P,V n)const{V p=in(P);float ax=fabsf(p.x);Col c=skin;
    float r=expf(-(powf((ax-.044f)/.018f,2)+powf((p.y+.026f)/.016f,2)));if(p.z>.03f)c=mix(c,blush,r*.42f);
    if(p.z>.08f)c=mix(c,blush,expf(-(ax*ax/.00012f+powf((p.y-noseL)/.010f,2)))*.40f);
    if(ax>.069f)c=mix(c,blush,.45f);
    c=mix(c,skin*.80f,smooth(.004f,-.009f,p.y)*0);
    // under the brow and round the eye it is a shade deeper
    if(p.z>.04f){float e=expf(-(powf((ax-eyeX)/.017f,2)+powf((p.y-.004f)/.010f,2)));c=mix(c,Col(skin.r*.62f,skin.g*.50f,skin.b*.52f),e*.55f);}
    float cy=mouthY-.0012f*cosf(ax/mouthW*PI)*.6f+smirk*smooth(.2f,1.1f,p.x/mouthW);float ym=p.y-cy;float lx=ax/(mouthW*.96f);float top=.0070f*lipU*sqrtf(max(0.f,1-lx*lx))-.0014f*expf(-ax*ax/.000012f),bot=-.0092f*lipL*sqrtf(max(0.f,1-lx*lx));
    if(p.z>.07f&&lx<1){float in_=min(top-ym,ym-bot);if(in_>0)c=lip;c=mix(c,lip*.35f,expf(-ym*ym/.0000009f)*.9f);}
    if(stubble>0&&p.z>-.02f){float b=smooth(-.030f,-.052f,p.y+ (ax>.03f?(ax-.03f)*-.9f:0))*(1-smooth(.0f,.010f,-ym-.012f)*0);float m=(p.z>.07f&&ax<.03f)?smooth(.006f,.012f,ym)*smooth(.026f,.016f,ym)+smooth(-.010f,-.016f,ym):1;c=mix(c,beard,b*m*stubble);}
    if(P.y<o.y-.115f*k)c=mix(c,skin*.88f,.5f);
    return over?over(p,c):c;}
};
/** the head, both eyes, the lashes and the brows as parts */
inline void addFace(Figure&f,const Face&h,int tris=1500,float browT=1){
  Rig&R=f.rig;auto headW=[&R](V p){float a=R["neck_01"].y,b=R["Head"].y;float t=smooth(a-.003f,b-.015f,p.y);float u=smooth(a-.048f,a-.003f,p.y);return R.blend({{"Head",t},{"neck_01",(1-t)*u},{"spine_03",(1-t)*(1-u)}});};
  auto&hd=f.add("head",[=](V p){return h.sdf(p);},h.out(V(-.085f,-.20f,-.12f)),h.out(V(.085f,.125f,.115f)),.0032f,tris,[=](V p,V n){return h.paint(p,n);},headW);hd.bend=[=](V P,V n){V p=h.in(P);if(p.y<-.10f)return n;V e=norm((p-V(0,-.012f,-.012f))/V(.070f*.070f,.112f*.112f,.092f*.092f));float ax=fabsf(p.x);float nose=expf(-(powf(ax/.014f,2)+powf((p.y+.022f)/.022f,2)))*.65f;float w=.74f*smooth(-.045f,.02f,p.z)*(1-nose)*smooth(-.105f,-.088f,p.y);return mix(n,e,w);};hd.edge=.35f;hd.ao=.85f;hd.cell=.0021f;hd.aoAt=[=](V P){V p=h.in(P);float ax=fabsf(p.x);return p.z<.03f?1.f:1-.93f*expf(-(powf((ax-h.eyeX)/.021f,4)+powf(p.y/.0135f,4)));};hd.keep=[=](V P){V p=h.in(P);if(p.z<.03f||p.y<-.115f)return p.y>.03f?.25f:.6f;float ax=fabsf(p.x);float e=expf(-(powf((ax-h.eyeX)/.020f,2)+powf(p.y/.012f,2))),m=expf(-(powf(ax/.026f,2)+powf((p.y-h.mouthY)/.012f,2))),n=expf(-(powf(ax/.018f,2)+powf((p.y-h.noseL)/.014f,2)));return 1+9*e+7*m+6*n;};
  WF rh=[&R](V){return R.rigid("Head");};
  for(int s:{-1,1}){V c=h.out(V(s*h.eyeX,0,h.eyeZ));float r=h.eyeR*h.k;Col ir=h.iris;
    auto&e=f.add(s<0?"eye r":"eye l",[=](V p){return max(sphere(p-c,r),c.z+r*.30f-p.z);},c-V(r,r,-r*.25f),c+V(r,r,r),.0011f,240,[=](V p,V){V d=(p-c)*(1/r);float a=sqrtf(powf(d.x-s*-.03f,2)+powf(d.y-.02f,2));Col w(.70f,.69f,.68f,0,5);w=mix(w,Col(.40f,.34f,.36f),smooth(.20f,.55f,d.y));Col i=mix(ir*1.25f,ir*.45f,smooth(.10f,-.25f,-d.y));i.z=6;Col rim(.012f,.014f,.02f,0,7),pu(.008f,.008f,.012f,0,8);Col q=a<.53f?(a<.215f?pu:a>.45f?rim:i):w;float g=len(V(d.x+.17f,d.y-.20f,0));if(g<.115f)q=Col(1,1,1,.9f,9);return q;},rh);e.ao=.0f;e.edge=0.0f;e.edge=.9f;e.shade=false;
    // lashes: the dark line that makes an eye read from across a room
    vector<V> L;vector<float> W;for(int i=0;i<7;i++){float t=i/6.f;float x=(t*2-1)*h.eyeW*.86f;float y=h.eyeUp*sqrtf(max(0.f,1-powf((x)/(h.eyeW*.90f),2)))+.0007f+(t>.8f?(t-.8f)*.006f:0);float z=sqrtf(max(1e-6f,powf(h.eyeR+.0020f,2)-x*x*.85f-y*y));V q=rz(V(x,y,z),h.tilt);q=q+V(h.eyeX,0,h.eyeZ);q.x*=s;L.push_back(h.out(q));W.push_back(.00125f*(.45f+.75f*t)*h.k);}
    Curve C(L,W);V lo(9,9,9),hi(-9,-9,-9);for(V v:L){lo=V(min(lo.x,v.x),min(lo.y,v.y),min(lo.z,v.z));hi=V(max(hi.x,v.x),max(hi.y,v.y),max(hi.z,v.z));}
    auto&l=f.add("lash",[=](V p){return C.tube(p);},lo-V(.003f,.003f,.003f),hi+V(.003f,.003f,.003f),.0010f,56,[](V,V){return hex(0x0d0b10);},rh);l.shade=false;
    float browTilt_=h.browTilt;vector<V> B;vector<float> Bw;for(int i=0;i<6;i++){float t=i/5.f;float x=mixf(.0125f,.0500f,t),y=h.browY+.0015f+.0062f*sinf(t*2.3f)-.0050f*t*t+browTilt_*(t-.3f);V a=h.out(V(s*x,y,.14f));for(int q=0;q<40;q++){float d=h.sdf(a);if(d<.0004f)break;a.z-=d*.8f;}B.push_back(a+V(0,0,.0002f));Bw.push_back(h.k*mixf(.0033f,.0011f,powf(t,1.3f))*browT*(i==0?.75f:1));}
    Curve E(B,Bw);V l2(9,9,9),h2(-9,-9,-9);for(V v:B){l2=V(min(l2.x,v.x),min(l2.y,v.y),min(l2.z,v.z));h2=V(max(h2.x,v.x),max(h2.y,v.y),max(h2.z,v.z));}Col bc=h.brows;
    auto&b=f.add("brow",[=](V p){return E.tube(p);},l2-V(.006f,.006f,.006f),h2+V(.006f,.006f,.006f),.0014f,64,[=](V,V){return bc;},rh);b.shade=false;}
}
