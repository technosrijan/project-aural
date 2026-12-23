// hard.hpp: armour. Flat faces, clean bevels, panels cut into them, rigid pieces on their own bones over a close-fitting suit.
#pragma once
#include "body.hpp"
struct P2{float x,y;};typedef vector<P2> Poly;
/** distance to an outline on a sheet, negative inside */
inline float poly(float x,float y,const Poly&v){float d=1e9;bool in=false;int n=v.size();for(int i=0,j=n-1;i<n;j=i++){float ex=v[j].x-v[i].x,ey=v[j].y-v[i].y,wx=x-v[i].x,wy=y-v[i].y;float t=sat((wx*ex+wy*ey)/max(1e-12f,ex*ex+ey*ey));float bx=wx-ex*t,by=wy-ey*t;d=min(d,bx*bx+by*by);if((v[i].y>y)!=(v[j].y>y)&&x<(v[j].x-v[i].x)*(y-v[i].y)/(v[j].y-v[i].y)+v[i].x)in=!in;}return in?-sqrtf(d):sqrtf(d);}
/** the same outline with its corners rounded off by r */
inline float polyR(float x,float y,const Poly&v,float r){return poly(x,y,v)-r;}
inline Poly mirror(Poly v){int n=v.size();for(int i=n-1;i>=0;i--)v.push_back({-v[i].x,v[i].y});return v;}
// ---- meeting with a bevel of width c
inline float XC(float a,float b,float c){return max(max(a,b),(a+b+c)*.70710678f);}
inline float SC(float a,float b,float c){return XC(a,-b,c);}
inline float UC(float a,float b,float c){return min(min(a,b),(a+b-c)*.70710678f);}
inline float ext(float d2,float z,float h,float c){return XC(d2,fabsf(z)-h,c);}
/** a line cut into a surface: l is the distance to the line, w half its width */
inline float groove(float d,float l,float w=.0022f,float dep=.003f){if(dep<=0)return d;w=max(w,.0022f);return max(d,min(d+dep,w-fabsf(l)));}
inline float inset(float d,float reg,float dep,float c=.0015f){return SC(d,max(reg,-(d+dep)),c);}
inline float lift(float d,float reg,float h,float c=.0015f){return min(d,XC(d-h,reg,c));}
/** eight flat sides, r to the middle of a side; k rounds the corners */
inline float oct(float x,float z,float r,float k=0,float turn=0){if(turn){float c=cosf(turn),s=sinf(turn);float a=c*x-s*z;z=s*x+c*z;x=a;}float a=max(fabsf(x),fabsf(z)),b=(fabsf(x)+fabsf(z))*.70710678f;return (k>0?X(a,b,k):max(a,b))-r;}
/** a tube of changing size and section along y: rings of (y, middle z, half width, half depth, squareness) */
struct Ring{float y,z,w,d,n;};
struct Loft{vector<Ring> r;
  Ring at(float y)const{int n=r.size();if(y<=r[0].y)return r[0];if(y>=r[n-1].y)return r[n-1];int i=0;while(r[i+1].y<y)i++;float h=r[i+1].y-r[i].y,t=(y-r[i].y)/h;
    auto H=[&](float Ring::*m){float a=r[i].*m,b=r[i+1].*m;float s=(b-a)/h;float ma=i>0?((a-r[i-1].*m)/(r[i].y-r[i-1].y)):s,mb=i+2<n?((r[i+2].*m-b)/(r[i+2].y-r[i+1].y)):s;
      auto lim=[](float p,float q){return p*q<=0?0.f:2*p*q/(p+q);};float t0=i>0?lim(ma,s):s,t1=i+2<n?lim(s,mb):s;float t2=t*t,t3=t2*t;return a*(2*t3-3*t2+1)+t0*h*(t3-2*t2+t)+b*(-2*t3+3*t2)+t1*h*(t3-t2);};
    return {y,H(&Ring::z),H(&Ring::w),H(&Ring::d),H(&Ring::n)};}
  float operator()(V p,float g=0)const{Ring q=at(p.y);float a=fabsf(p.x)/(q.w+g),b=fabsf(p.z-q.z)/(q.d+g);float k=powf(powf(a,q.n)+powf(b,q.n),1/q.n);float m=min(q.w,q.d)+g;
    // the true distance is nearer the gradient's: divide by its length
    float e=max(k,1e-3f);float ga=powf(a/e,q.n-1)/(q.w+g),gb=powf(b/e,q.n-1)/(q.d+g);float gl=sqrtf(ga*ga+gb*gb);return clampf((k-1)/max(gl,1e-4f),-m,1);}
};
inline Col lift_(Col a,float k){return Col(min(1.f,a.r*k),min(1.f,a.g*k),min(1.f,a.b*k),a.glow,a.z);}
/** metal without a mirror: painted as if a bright street stood round it (the light runs over it in bands) */
inline Col metal(Col a,V n,float k=1){float y=n.y+.25f*n.x;float hi=smooth(.30f,.62f,y)*smooth(1.02f,.80f,y),lo=smooth(.12f,-.10f,y)*smooth(-.75f,-.30f,y);Col c=a;c=mix(c,lift_(a,2.1f),hi*.75f*k);c=mix(c,a*.42f,lo*.8f*k);c.z=a.z;return c;}
/** dual contouring: each cell's point goes where the surface's own planes meet, so an edge between two faces is a straight edge */
inline Mesh skinSharp(const Part&P0){
  const F&f=P0.f;float h=P0.cell;V lo=P0.lo-V(h,h,h)*2.37f,hi=P0.hi+V(h,h,h)*2;int nx=ceilf((hi.x-lo.x)/h)+1,ny=ceilf((hi.y-lo.y)/h)+1,nz=ceilf((hi.z-lo.z)/h)+1;
  vector<float> d((size_t)nx*ny*nz);auto id=[&](int x,int y,int z){return (size_t)z*ny*nx+(size_t)y*nx+x;};const int B=5;
  par((nz+B-1)/B,[&](int bz){for(int by=0;by*B<ny;by++)for(int bx=0;bx*B<nx;bx++){V c=lo+V((bx+.5f)*B,(by+.5f)*B,(bz+.5f)*B)*h;float m=f(c);bool far=fabsf(m)>h*B*1.9f;for(int z=bz*B;z<min(nz,(bz+1)*B);z++)for(int y=by*B;y<min(ny,(by+1)*B);y++)for(int x=bx*B;x<min(nx,(bx+1)*B);x++)d[id(x,y,z)]=far?m:f(lo+V(x,y,z)*h);}});
  static const int E[12][2]={{0,1},{2,3},{4,5},{6,7},{0,2},{1,3},{4,6},{5,7},{0,4},{1,5},{2,6},{3,7}};
  vector<vector<std::pair<size_t,V>>> sl(nz);
  par(nz-1,[&](int z){for(int y=0;y+1<ny;y++)for(int x=0;x+1<nx;x++){float v[8];int m=0;for(int k=0;k<8;k++){v[k]=d[id(x+(k&1),y+((k>>1)&1),z+(k>>2))];if(v[k]<0)m|=1<<k;}if(m==0||m==255)continue;V cs[12],ns[12];int n=0;V mean;
      for(auto&e:E){float a=v[e[0]],b=v[e[1]];if((a<0)==(b<0))continue;V A=lo+V(x+(e[0]&1),y+((e[0]>>1)&1),z+(e[0]>>2))*h,Bp=lo+V(x+(e[1]&1),y+((e[1]>>1)&1),z+(e[1]>>2))*h;float t0=0,t1=1,fa=a,fb=b;float t=.5f;for(int k=0;k<5;k++){t=clampf(t0+(t1-t0)*fa/(fa-fb),t0+(t1-t0)*.05f,t1-(t1-t0)*.05f);float q=f(mix(A,Bp,t));if((q<0)==(fa<0)){t0=t;fa=q;}else{t1=t;fb=q;}}V p=mix(A,Bp,t);cs[n]=p;ns[n]=grad(f,p,h*.06f);mean=mean+p;n++;}
      mean=mean*(1.f/n);float M[6]={0},r[3]={0};const float lam=.035f;for(int k=0;k<n;k++){V a=ns[k];float q=dot(a,cs[k]-mean);M[0]+=a.x*a.x;M[1]+=a.x*a.y;M[2]+=a.x*a.z;M[3]+=a.y*a.y;M[4]+=a.y*a.z;M[5]+=a.z*a.z;r[0]+=a.x*q;r[1]+=a.y*q;r[2]+=a.z*q;}M[0]+=lam;M[3]+=lam;M[5]+=lam;
      float A=M[0],b=M[1],c=M[2],e=M[3],g=M[4],i=M[5];float det=A*(e*i-g*g)-b*(b*i-g*c)+c*(b*g-e*c);V s;if(fabsf(det)>1e-9f){s=V((r[0]*(e*i-g*g)-b*(r[1]*i-g*r[2])+c*(r[1]*g-e*r[2]))/det,(A*(r[1]*i-g*r[2])-r[0]*(b*i-g*c)+c*(b*r[2]-r[1]*c))/det,(A*(e*r[2]-r[1]*g)-b*(b*r[2]-r[1]*c)+r[0]*(b*g-e*c))/det);}
      V p=mean+s;V c0=lo+V(x+.5f,y+.5f,z+.5f)*h;V q=p-c0;float k=max(fabsf(q.x),max(fabsf(q.y),fabsf(q.z)));if(k>h*.95f)p=mean+s*(.4f);sl[z].push_back({id(x,y,z),p});}});
  Mesh M;std::unordered_map<size_t,int> vi;for(auto&l:sl)for(auto&x:l){vi[x.first]=M.p.size();M.p.push_back(x.second);}
  auto quad=[&](size_t a,size_t b,size_t c,size_t e,bool flip){auto A=vi.find(a),Bq=vi.find(b),Cq=vi.find(c),D=vi.find(e);if(A==vi.end()||Bq==vi.end()||Cq==vi.end()||D==vi.end())return;uint32_t q[4]={(uint32_t)A->second,(uint32_t)Bq->second,(uint32_t)Cq->second,(uint32_t)D->second};if(flip)std::swap(q[1],q[3]);
    // split the way that lies on the surface
    V m1=(M.p[q[0]]+M.p[q[2]])*.5f,m2=(M.p[q[1]]+M.p[q[3]])*.5f;if(fabsf(f(m1))<=fabsf(f(m2)))for(int k:{0,1,2,0,2,3})M.i.push_back(q[k]);else for(int k:{0,1,3,1,2,3})M.i.push_back(q[k]);};
  for(int z=1;z+1<nz;z++)for(int y=1;y+1<ny;y++)for(int x=1;x+1<nx;x++){bool a=d[id(x,y,z)]<0;
    if(a!=(d[id(x+1,y,z)]<0))quad(id(x,y-1,z-1),id(x,y,z-1),id(x,y,z),id(x,y-1,z),!a);
    if(a!=(d[id(x,y+1,z)]<0))quad(id(x-1,y,z-1),id(x-1,y,z),id(x,y,z),id(x,y,z-1),!a);
    if(a!=(d[id(x,y,z+1)]<0))quad(id(x-1,y-1,z),id(x,y-1,z),id(x,y,z),id(x-1,y,z),!a);}
  return M;}
struct Suit:Figure{
  string only_; // while drawing: just the pieces whose names hold this
  static V mir(V p,int s){return V(p.x*s,p.y,p.z);} static void box2(int s,V a,V b,V&lo,V&hi){lo=V(s>0?a.x:-b.x,a.y,a.z);hi=V(s>0?b.x:-a.x,b.y,b.z);}
  WF rigid(string n){const Rig*r=&rig;W4 w=r->rigid(n);return [=](V){return w;};}
  WF two(string a,string b,float t){W4 w=rig.blend({{a.c_str(),1-t},{b.c_str(),t}});return [=](V){return w;};}
  WF soft(float s=.03f){const Rig*r=&rig;return [=](V p){return r->skinAt(p,s);};}
  vector<char> notArm;WF core(float s=.04f){if(notArm.empty()){notArm.assign(rig.names.size(),1);for(size_t i=0;i<rig.names.size();i++){const string&n=rig.names[i];if(n.find("arm")!=string::npos||n.find("hand")!=string::npos)notArm[i]=0;}}const Rig*r=&rig;auto a=&notArm;return [=](V p){return r->skinAt(p,s,a);};}
  WF leg(int s){const Rig*r=&rig;return [=](V p){V q=p;if(q.x*s<.03f)q.x=s*.03f;return r->skinAt(q,.03f);};}
  /** one piece on his left, or its twin on his right: f and paint see it on the left */
  Part&side(string n,int s,F f,V a,V b,float cell,int tris,P paint,WF w){V lo,hi;box2(s,a,b,lo,hi);return add(n+(s>0?"_l":"_r"),s>0?f:F([=](V p){return f(mir(p,-1));}),lo,hi,cell,tris,s>0?paint:P([=](V p,V n){return paint(mir(p,-1),mir(n,-1));}),w);}
  Part&both(string n,F f,V a,V b,float cell,int tris,P paint,string bone){side(n,1,f,a,b,cell,tris,paint,rigid(bone+"_l"));return side(n,-1,f,a,b,cell,tris,paint,rigid(bone+"_r"));}

  void finish(const string&out,float budget_=1,float quality=1,bool quiet=false){
    auto scene=[&](V p){float d=1e9;for(auto&q:parts){V c=vabs(p-(q.lo+q.hi)*.5f)-(q.hi-q.lo)*.5f;float far=max(c.x,max(c.y,c.z));if(far>.12f||far>d)continue;d=min(d,q.f(p));}return d;};
    Mesh A;size_t total=0;
    // the lighter figures share more corners: across the map nobody sees a bevel
    const float c1=budget_<.35f?.45f:budget_<.75f?.84f:.90f,c2=budget_<.35f?.55f:budget_<.75f?.90f:.955f;
    for(size_t k=0;k<parts.size();k++){Part&q=parts[k];if(!only_.empty()&&q.name.find(only_)==string::npos)continue;Part r=q;r.cell=q.cell/quality;Mesh m=skinSharp(r);if(m.i.empty()){fprintf(stderr,"  %s: empty\n",q.name.c_str());continue;}int raw=m.i.size()/3;
      std::map<int,Col> zc;{for(size_t i=0;i<m.p.size();i++){Col a=q.paint(m.p[i],grad(q.f,m.p[i]));zc.insert({a.z,a});}}cutZones(m,q);thin(m,max(12,(int)(q.tris*powf(budget_,q.hold))),q.keep?&q.keep:nullptr);
      int nt=m.i.size()/3,nv=m.p.size();par(nv,[&](int i){V p=m.p[i],p0=p;for(int s=0;s<3;s++){float v=q.f(p);V g=grad(q.f,p,.0005f);p=p-g*clampf(v,-.002f,.002f);}if(len(p-p0)<.004f)m.p[i]=p;});
      // each corner's normal comes from just inside its own triangle, so a flat face stays flat right up to its bevel
      vector<V> cn(nt*3),cs(nt*3),fn(nt);vector<float> ar(nt);par(nt,[&](int t){V a=m.p[m.i[t*3]],b=m.p[m.i[t*3+1]],c=m.p[m.i[t*3+2]];V x=cross(b-a,c-a);ar[t]=len(x)*.5f;fn[t]=norm(x);V g=(a+b+c)*(1/3.f);for(int j=0;j<3;j++){V v=m.p[m.i[t*3+j]];V s=mix(v,g,.22f);float e=q.f(s);V n=grad(q.f,s,.0006f);if(fabsf(e)<.006f){s=s-n*e;n=grad(q.f,s,.0006f);}if(dot(n,fn[t])<.45f)n=fn[t];cn[t*3+j]=n;cs[t*3+j]=s;}});
      vector<vector<int>> vc(nv);for(int c=0;c<nt*3;c++)vc[m.i[c]].push_back(c);
      Mesh o;vector<V> at;vector<int> zz;o.i.resize(nt*3);
      for(int v=0;v<nv;v++){auto&l=vc[v];int n=l.size();vector<int> g(n,-1);int ng=0;for(int a=0;a<n;a++)if(g[a]<0){g[a]=ng;vector<int> st{a};while(!st.empty()){int x=st.back();st.pop_back();for(int b=0;b<n;b++)if(g[b]<0&&m.z[l[b]/3]==m.z[l[x]/3]&&dot(cn[l[a]],cn[l[b]])>c1&&dot(cn[l[x]],cn[l[b]])>c2){g[b]=ng;st.push_back(b);}}ng++;}
        for(int c=0;c<ng;c++){V N,S;float w=0;int z=0;for(int a=0;a<n;a++)if(g[a]==c){int t=l[a]/3;float u=sqrtf(ar[t])+1e-6f;N=N+cn[l[a]]*u;S=S+cs[l[a]]*u;w+=u;z=m.z[t];o.i[l[a]]=o.p.size();}o.p.push_back(m.p[v]);o.n.push_back(norm(N));at.push_back(S*(1/w));zz.push_back(z);}}
      int no=o.p.size();o.c.resize(no);o.w.resize(no);
      par(no,[&](int i){V s=at[i],n=o.n[i],p=o.p[i];Col a=q.paint(p,n);if(a.z!=zz[i]){a=q.paint(s,n);for(float t:{.5f,.2f}){if(a.z==zz[i])break;a=q.paint(mix(p,s,t),n);}if(a.z!=zz[i])a=q.paint(mix(p,s,2.2f),n);if(a.z!=zz[i]&&zc.count(zz[i]))a=zc[zz[i]];}
        if(q.shade&&a.glow<=0){V b=mix(p,s,.5f);float oc=0,k2=1;for(float e:{.010f,.026f,.055f,.10f}){oc+=k2*max(0.f,e-scene(b+n*(e+.001f)))/e;k2*=.66f;}float ao=1-sat(oc*.50f)*q.ao*(q.aoAt?q.aoAt(p):1);
          // the bevels catch the light: painted a step brighter
          float cv=0;V t1=norm(cross(n,fabsf(n.y)<.9f?V(0,1,0):V(1,0,0))),t2=cross(n,t1);for(V t:{t1,t2,norm(t1+t2),norm(t1-t2)}){float e=.0045f;cv=max(cv,q.f(s+t*e)+q.f(s-t*e));}cv=smooth(.0012f,.0046f,cv);
          a=mix(Col(a.r*.30f,a.g*.29f,a.b*.38f,0,a.z),a,ao);a=mix(a,Col(min(1.f,a.r*1.5f+.03f),min(1.f,a.g*1.5f+.03f),min(1.f,a.b*1.45f+.03f),0,a.z),cv*.62f*q.edge);}
        o.c[i]=a;o.w[i]=q.w(p);});
      uint32_t b=A.p.size();A.p.insert(A.p.end(),o.p.begin(),o.p.end());A.n.insert(A.n.end(),o.n.begin(),o.n.end());A.c.insert(A.c.end(),o.c.begin(),o.c.end());A.w.insert(A.w.end(),o.w.begin(),o.w.end());for(uint32_t i:o.i)A.i.push_back(i+b);total+=nt;
      if(!quiet)printf("  %-16s %7d -> %5d  %5d\n",q.name.c_str(),raw,nt,no);}
    std::ofstream s(out,std::ios::binary);uint32_t h[2]={(uint32_t)A.p.size(),(uint32_t)A.i.size()};s.write((char*)h,8);s.write((char*)A.p.data(),12*h[0]);s.write((char*)A.n.data(),12*h[0]);for(auto&c:A.c)s.write((char*)&c,16);s.write((char*)A.w.data(),32*h[0]);s.write((char*)A.i.data(),4*h[1]);printf("%s: %u points, %zu triangles\n",out.c_str(),h[0],total);}

  // ---------------------------------------------------------------- the suit beneath
  /** gloves in hard segments: a plate on the back of the hand and one on every finger joint, dark rubber between */
  struct Glove{Col rubber,plate,mark;float k=1;int tris=900;float cuff=0;Col cuffc;};
  void glove(int s,Glove o){V ha=rig["hand_l"];vector<std::array<V,4>> fg;for(string n:{"index","middle","ring","pinky"}){std::array<V,4> a;a[0]=rig[n+"_01_l"];a[1]=rig[n+"_02_l"];a[2]=rig[n+"_03_l"];a[3]=a[2]+(rig[n+"_04_leaf_l"]-a[2])*.75f;fg.push_back(a);}std::array<V,4> th{rig["thumb_01_l"],rig["thumb_02_l"],rig["thumb_03_l"],V()};th[3]=th[2]+(rig["thumb_04_leaf_l"]-th[2])*.75f;float k=o.k;V kn=(fg[0][0]+fg[1][0]+fg[2][0]+fg[3][0])*.25f;float pl=kn.x-ha.x;string S_=s>0?"_l":"_r";const Rig*r=&rig;
    F fn=[=](V p){float d=cone(p,V(ha.x-.05f,ha.y,ha.z),V(ha.x+.005f,ha.y,ha.z+.001f),.0385f*k,.0350f*k);d=U(d,box(p-V(ha.x+pl*.56f,ha.y-.004f,(kn.z+ha.z)*.5f+.006f),V(pl*.50f,.0155f*k,.0405f*k),.013f*k),.016f);float F_=1e9;const float R4[4]={.0115f,.0120f,.0113f,.0100f};for(int q=0;q<4;q++){auto&a=fg[q];float g=R4[q]*k;float e=cone(p,a[0],a[1],g*1.06f,g);e=U(e,cone(p,a[1],a[2],g,g*.95f),.002f);e=U(e,cone(p,a[2],a[3],g*.95f,g*.84f),.002f);F_=min(F_,e);}d=U(d,F_,.005f);
      float t=cone(p,th[0]+V(-.010f,.004f,-.008f),th[1],.0170f*k,.0135f*k);t=U(t,cone(p,th[1],th[2],.0135f*k,.0120f*k),.003f);t=U(t,cone(p,th[2],th[3],.0120f*k,.0100f*k),.003f);return U(d,t,.010f);};
    side("glove",s,fn,V(ha.x-.06f,ha.y-.10f,ha.z-.075f),V(fg[1][3].x+.02f,ha.y+.05f,ha.z+.10f),.0030f,o.tris,[=](V p,V n){(void)p;return n.y<-.55f?o.rubber*1.0f:o.rubber;},[=](V p){return r->skinAt(p,.008f);});
    // the glove's own cuff, closing the gap between sleeve and hand however the wrist turns
    if(o.cuff>0)side("glovecuff",s,[=](V p){V q=p-V(ha.x-.004f,ha.y-.001f,ha.z+.001f);float a=oct(q.y*1.06f,q.z*.98f,.0415f*k,.004f);return XC(a,fabsf(q.x)-o.cuff,.0045f);},V(ha.x-.05f,ha.y-.06f,ha.z-.06f),V(ha.x+.04f,ha.y+.06f,ha.z+.06f),.0024f,110,[=](V,V){return o.cuffc;},rigid("hand"+S_));
    // back of the hand: a tapered shield, and a bar over the knuckles
    float zc=(kn.z+ha.z)*.5f+.006f,top=ha.y+.0115f*k;
    auto mk=[=](V p){return poly(p.x-ha.x,p.z-zc,{{pl*.46f,-.0065f*k},{pl*.69f,-.0095f*k},{pl*.69f,.0095f*k},{pl*.46f,.0065f*k}});};
    Poly bk{{pl*.28f,-.016f*k},{pl*.38f,-.023f*k},{pl*.80f,-.031f*k},{pl*.80f,.031f*k},{pl*.38f,.023f*k},{pl*.28f,.016f*k}};
    side("handplate",s,[=](V p){V q=p-V(ha.x,mixf(top+.0062f,kn.y+.0122f*k+.0052f,sat((p.x-ha.x)/pl)),zc);float d=XC(poly(q.x,q.z,bk),fabsf(q.y+fabsf(q.z)*.12f)-.0048f,.0034f);return inset(d,mk(p),.0016f,.0010f);},V(ha.x,ha.y,ha.z-.05f),V(kn.x+.02f,ha.y+.035f,ha.z+.06f),.0018f,120,[=](V p,V n){return mk(p)<.0f&&n.y>.3f?o.mark:o.plate;},rigid("hand"+S_));
    side("knuckles",s,[=](V p){V q=p-V(kn.x-.003f,kn.y+.0152f*k,kn.z);float w=.034f*k;return XC(XC(fabsf(q.z)-w,fabsf(q.x)-.0095f*k,.0040f),fabsf(q.y+q.z*q.z*3.0f)-.0050f*k,.0030f);},V(kn.x-.03f,kn.y-.02f,kn.z-.05f),V(kn.x+.03f,kn.y+.035f,kn.z+.05f),.0018f,56,[=](V,V){return o.plate;},rigid("hand"+S_));
    const char*N[4]={"index","middle","ring","pinky"};
    for(int q=0;q<4;q++)for(int j=0;j<2;j++){V a=fg[q][j],b=fg[q][j+1];float L=b.x-a.x,g=(q==3?.0100f:.0115f)*k,yaw=atan2f(b.z-a.z,L),cy=cosf(yaw),sy=sinf(yaw);V c(a.x+(b.x-a.x)*(j?.50f:.60f),a.y+g*1.03f+(b.y-a.y)*.5f,a.z+(b.z-a.z)*(j?.50f:.60f));float hl=L*(j?.34f:.28f),hw=g*(j?.74f:.80f);
      auto&x=side(string("seg")+N[q]+char('1'+j),s,[=](V p){V u0=p-c;V u(u0.x*cy+u0.z*sy,u0.y,u0.z*cy-u0.x*sy);return XC(XC(fabsf(u.z)-hw,fabsf(u.x)-hl,.0026f),fabsf(u.y)-.0038f*k,.0024f);},c-V(L*.6f,.012f,.018f),c+V(L*.6f,.012f,.018f),.0012f,44,[=](V,V){return o.plate;},rigid(string(N[q])+(j?"_02":"_01")+S_));x.ao=.5f;x.hold=.6f;}
    {V a=th[1],b=th[2],c=mix(a,b,.5f),dir=norm(b-a);V up=norm(V(.35f,.55f,.45f)-dir*dot(V(.35f,.55f,.45f),dir)),sd=cross(dir,up);auto&x=side("segthumb",s,[=](V p){V u=p-c-up*(.0110f*k);float d=XC(fabsf(dot(u,sd))-.0090f*k,fabsf(dot(u,dir))-.0120f,.0026f);return XC(d,fabsf(dot(u,up))-.0038f*k,.0024f);},c-V(.035f,.035f,.035f),c+V(.035f,.035f,.035f),.0014f,44,[=](V,V){return o.plate;},rigid("thumb_02"+S_));x.hold=.6f;}
  }

  // ---------------------------------------------------------------- clothes: plain tapered forms with a few crisp folds where a limb bends
  static float tri(float x,float w){return max(0.f,1-fabsf(x)/w);}
  struct Arm{float r0=.060f,r1=.050f,r2=.040f,from=-.045f,end=.92f,fold=.006f;Col a,cuff,edge;float cuffW=.026f,cuffUp=.0025f;int tris=560;float flare=0;};
  /** a sleeve from the shoulder to `end` (0..1 along the whole arm) */
  void arm(string nm,int s,Arm o,function<Col(V,V,Col)> over=nullptr){V sh=rig["upperarm_l"],el=rig["lowerarm_l"],ha=rig["hand_l"];float x1=mixf(sh.x,ha.x,o.end);
    side(nm,s,[=](V p){float d=cone(p,V(sh.x+min(-.05f,o.from+.035f),sh.y-.010f,sh.z+.008f),el,o.r0*1.02f,o.r1);d=U(d,cone(p,el,ha,o.r1,o.r2),.010f);d-=o.flare*smooth(x1-.09f,x1,p.x);float a=atan2f(p.y-sh.y,p.z-sh.z);float in=.35f+.65f*smooth(-.6f,.7f,cosf(a+.5f));
        float f=0;for(auto w:{std::make_pair(-.070f,.5f),std::make_pair(-.034f,.9f),std::make_pair(.004f,1.f),std::make_pair(.044f,.75f)})f+=w.second*tri(p.x-el.x-w.first-.020f*sinf(a+w.first*50),.017f);for(auto w:{std::make_pair(.050f,.6f),std::make_pair(.092f,.5f)})f+=w.second*tri(p.x-sh.x-w.first+.028f*sinf(a+w.first*30),.016f);
        d-=o.fold*f*in*smooth(x1-o.cuffW,x1-o.cuffW-.02f,p.x);if(o.cuffW>0)d-=o.cuffUp*(p.x>x1-o.cuffW?1:0);return XC(X(d,sh.x+o.from-p.x,.002f),p.x-x1,.004f)*.9f;},V(sh.x+o.from-.01f,sh.y-.10f,sh.z-.10f),V(x1+.01f,sh.y+.10f,sh.z+.10f),.0036f,o.tris,[=](V p,V n){Col c=p.x>x1-o.cuffW?o.cuff:o.a;return over?over(p,n,c):c;},soft(.028f));}
  struct Pants{float r0=.088f,r1=.060f,r2=.046f,end=.30f,fold=.007f,stack=.006f;Col a,stripe,cuff;float cuffW=.022f,line=.012f,seat=.088f,hip=1.0f;int tris=760;float stripeTop=.88f;};
  void pants(int s,Pants o,function<Col(V,V,Col)> over=nullptr){V th=rig["thigh_l"],kn=rig["calf_l"],an=rig["foot_l"];
    side("pants",s,[=](V p){V k2(kn.x,kn.y+.02f,kn.z+.004f);float d=cone(p,V(th.x-.010f,th.y-.03f,th.z+.004f),k2,o.r0,o.r1);d=U(d,cone(p,k2,V(an.x,an.y+.07f,an.z+.008f),o.r1,o.r2),.012f);d=U(d,ellipsoid(p-V(kn.x,kn.y-.13f,kn.z-.034f),V(o.r2*1.12f,.11f,o.r2*1.12f)),.03f);d=U(d,ellipsoid(p-V(th.x*.66f,th.y-.030f,th.z-.042f),V(o.seat,.088f,.076f)),.04f);
        float a=atan2f(p.x-th.x,p.z-th.z),back=.30f+.70f*smooth(.5f,-.7f,cosf(a));float f=0;for(auto w:{std::make_pair(.070f,.7f),std::make_pair(.030f,1.f),std::make_pair(-.012f,.9f),std::make_pair(-.052f,.6f)})f+=w.second*tri(p.y-kn.y-w.first-.020f*sinf(a+w.first*40),.018f)*back;for(auto w:{std::make_pair(-.095f,.8f),std::make_pair(-.140f,.55f)})f+=w.second*tri(p.y-th.y-w.first+.40f*(p.x-.06f),.018f)*smooth(-.03f,.03f,p.z-th.z);
        d-=o.fold*f;for(int k=0;k<3;k++)d-=o.stack*tri(p.y-o.end-o.cuffW-.018f-k*.036f-.012f*sinf(a*2+k*2.4f),.016f);if(p.y<o.end+o.cuffW)d-=.002f;return XC(X(X(d,p.y-(th.y+.045f),.002f),.0015f-p.x),o.end-p.y,.004f)*.9f;},V(0,o.end-.01f,th.z-.15f),V(.23f,th.y+.05f,th.z+.14f),.0042f,o.tris,[=](V p,V n){Col c=p.y<o.end+o.cuffW?o.cuff:(p.y<o.stripeTop&&fabsf(p.z-mixf(kn.z,th.z,sat((p.y-kn.y)/.4f))+.006f)<o.line&&p.x>th.x+.02f?o.stripe:o.a);return over?over(p,n,c):c;},leg(s));}
  /** the leg without its folds; plates are cut from this so that no fold comes through them */
  F legPlain(Pants o)const{V th=rig["thigh_l"],kn=rig["calf_l"],an=rig["foot_l"];return [=](V p){V k2(kn.x,kn.y+.02f,kn.z+.004f);float d=cone(p,V(th.x-.010f,th.y-.03f,th.z+.004f),k2,o.r0,o.r1);return U(d,cone(p,k2,V(an.x,an.y+.07f,an.z+.008f),o.r1,o.r2),.03f);};}
  /** the back of the calf, for the plate that sits on it */
  F calfPlain(Pants o)const{F l=legPlain(o);V kn=rig["calf_l"];return [=](V p){return U(l(p),ellipsoid(p-V(kn.x,kn.y-.13f,kn.z-.034f),V(o.r2*1.12f,.11f,o.r2*1.12f)),.03f);};}
  /** a strap round a leg, over the cloth */
  void legStrap(string n,int s,F body,float y,float slope,float h,Col c,string bone,float off=.0105f){V kn=rig["calf_l"];side(n,s,[=](V p){return XC(fabsf(body(p)-off+.004f)-.0040f,fabsf(p.y-y-slope*(p.x-kn.x))-h,.0014f)*.9f;},V(0,y-h-.03f,kn.z-.16f),V(.23f,y+h+.03f,kn.z+.13f),.0034f,130,[=](V,V){return c;},rigid(bone+(s>0?"_l":"_r")));}
  /** a plate on a leg: an outline drawn on it (sideways from `face`, up), bent to three flat faces */
  struct Plate{Poly out;float off=.014f,face=0,bevel=.006f,fold=.30f;};
  F plate(F body,V a,V b,Plate o)const{float c=cosf(o.face),s=sinf(o.face);return [=](V p){float t=sat((p.y-b.y)/(a.y-b.y));V m=mix(b,a,t);float x=p.x-m.x,z=p.z-m.z;float f=x*s+z*c,u=x*c-z*s;float d=body(p)-o.off;d=max(d,f*cosf(.0f)+0-10);float facet=max(f,f*.80f+fabsf(u)*.60f);float rr=hypotf(x,z);d=d+(rr-facet)*-o.fold;d=XC(d,poly(u,p.y,o.out),o.bevel);return max(d,.012f-f);};}
  struct Shoe{Col upper,toe,heel,strap,sole,mid,tongue;float top=.20f,k=1,thick=1;int tris=520;};
  /** a chunky high-top: thick wedge of sole, toe cap, heel counter, a strap across */
  void shoe(int s,Shoe o){V an=rig["foot_l"],tl=rig["ball_leaf_l"];float zh=an.z-.066f,zt=tl.z+.036f,k=o.k,L=zt-zh;auto Z=[=](float t){return zh+L*t;};float T=o.thick;
    Poly pl{{-.030f*k,Z(0)},{.030f*k,Z(0)},{.043f*k,Z(.10f)},{.042f*k,Z(.40f)},{.054f*k,Z(.66f)},{.050f*k,Z(.86f)},{.030f*k,Z(1)},{-.010f*k,Z(1.01f)},{-.036f*k,Z(.92f)},{-.049f*k,Z(.70f)},{-.040f*k,Z(.42f)},{-.043f*k,Z(.10f)}};
    Poly so{{Z(-.03f),.016f},{Z(.03f),0},{Z(.72f),0},{Z(1.03f),.024f},{Z(1.03f),.044f*T},{Z(.80f),.036f*T},{Z(.48f),.038f*T},{Z(.24f),.052f*T},{Z(-.04f),.062f*T}};
    Poly up{{Z(.0f),.03f},{Z(-.01f),.13f},{Z(-.02f),o.top-.012f},{Z(.02f),o.top},{Z(.36f),o.top+.024f},{Z(.405f),o.top+.010f},{Z(.425f),.190f},{Z(.50f),.138f},{Z(.62f),.108f},{Z(.80f),.094f},{Z(.95f),.074f},{Z(1.0f),.045f},{Z(1.0f),.03f}};float ax=an.x+.002f;
    F upf=[=](V p){return XC(poly(p.x-ax,p.z,pl)+.004f-.004f*k*smooth(.09f,.17f,p.y),poly(p.z,p.y,up),.017f*k);};
    side("shoe",s,[=](V p){return upf(p);},V(ax-.075f*k,.02f,Z(-.05f)),V(ax+.075f*k,o.top+.03f,Z(1.05f)),.0032f,o.tris,[=](V p,V n){float st=fabsf((p.z-Z(.50f))*.80f+(p.y-.118f)*.60f)-.0145f*k;if(p.y>o.top-.034f)return o.tongue;if(st<0)return o.strap;if((p.z-Z(.74f))+.55f*(p.y-.06f)>0)return o.toe;if((p.z-Z(.22f))-.35f*(p.y-.10f)<0&&p.y<.165f)return o.heel;return o.upper;},leg(s));
    side("sole",s,[=](V p){float d=XC(poly(p.x-ax,p.z,pl)-.0060f,poly(p.z,p.y,so),.0055f);d=groove(d,p.y-mixf(.030f,.020f,sat((p.z-zh)/L))*T,.0014f,.003f);if(p.z>Z(.34f)&&p.z<Z(.50f))d=max(d,.012f-p.y);return d;},V(ax-.075f*k,-.004f,Z(-.06f)),V(ax+.075f*k,.07f*T,Z(1.06f)),.0032f,260,[=](V p,V){return p.y>mixf(.030f,.020f,sat((p.z-zh)/L))*T?o.mid:o.sole;},leg(s));}
};
