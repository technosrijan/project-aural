// core.hpp: solid shapes as distance functions, skinned into triangles: mesh, thin out, paint, weigh.
#pragma once
#include <cmath>
#include <cstdio>
#include <cstdint>
#include <cstring>
#include <vector>
#include <string>
#include <functional>
#include <algorithm>
#include <map>
#include <unordered_map>
#include <queue>
#include <thread>
#include <array>
#include <fstream>
#include <sstream>
#include <iostream>
using std::vector; using std::string; using std::min; using std::max; using std::function;
struct V { float x=0,y=0,z=0; V(){} V(float a,float b,float c):x(a),y(b),z(c){} };
inline V operator+(V a,V b){return{a.x+b.x,a.y+b.y,a.z+b.z};} inline V operator-(V a,V b){return{a.x-b.x,a.y-b.y,a.z-b.z};}
inline V operator*(V a,float k){return{a.x*k,a.y*k,a.z*k};} inline V operator*(float k,V a){return a*k;} inline V operator*(V a,V b){return{a.x*b.x,a.y*b.y,a.z*b.z};} inline V operator/(V a,V b){return{a.x/b.x,a.y/b.y,a.z/b.z};}
inline V operator-(V a){return{-a.x,-a.y,-a.z};}
inline float dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;} inline V cross(V a,V b){return{a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}
inline float len(V a){return sqrtf(dot(a,a));} inline V norm(V a){float l=len(a);return l>1e-12f?a*(1/l):V(0,1,0);}
inline V vabs(V a){return{fabsf(a.x),fabsf(a.y),fabsf(a.z)};} inline V vmax(V a,float k){return{max(a.x,k),max(a.y,k),max(a.z,k)};}
inline float clampf(float x,float a,float b){return x<a?a:x>b?b:x;} inline float sat(float x){return clampf(x,0,1);}
inline float mixf(float a,float b,float t){return a+(b-a)*t;} inline V mix(V a,V b,float t){return a+(b-a)*t;}
inline float smooth(float a,float b,float x){float t=sat((x-a)/(b-a));return t*t*(3-2*t);}
const float PI=3.14159265f;
// ---- turning
inline V rx(V p,float a){float c=cosf(a),s=sinf(a);return{p.x,c*p.y-s*p.z,s*p.y+c*p.z};}
inline V ry(V p,float a){float c=cosf(a),s=sinf(a);return{c*p.x+s*p.z,p.y,-s*p.x+c*p.z};}
inline V rz(V p,float a){float c=cosf(a),s=sinf(a);return{c*p.x-s*p.y,s*p.x+c*p.y,p.z};}
// ---- solids (distance, negative inside)
inline float sphere(V p,float r){return len(p)-r;}
inline float ellipsoid(V p,V r){float k0=len(p/r),k1=len(p/(r*r));return k1<1e-9f?-min(r.x,min(r.y,r.z)):k0*(k0-1)/k1;}
inline float box(V p,V b,float r=0){V q=vabs(p)-(b-V(r,r,r));return len(vmax(q,0))+min(max(q.x,max(q.y,q.z)),0.f)-r;}
inline float torus(V p,float R,float r){float q=sqrtf(p.x*p.x+p.z*p.z)-R;return sqrtf(q*q+p.y*p.y)-r;} // about y
inline float cylinder(V p,float r,float h,float e=0){float dx=sqrtf(p.x*p.x+p.z*p.z)-(r-e),dy=fabsf(p.y)-(h-e);return min(max(dx,dy),0.f)+sqrtf(max(dx,0.f)*max(dx,0.f)+max(dy,0.f)*max(dy,0.f))-e;}
/** a limb: two spheres and the skin between them */
inline float cone(V p,V a,V b,float r1,float r2){V ba=b-a;float l2=dot(ba,ba),rr=r1-r2,a2=l2-rr*rr,il2=1/l2;V pa=p-a;float y=dot(pa,ba),z=y-l2;V q=pa*l2-ba*y;float x2=dot(q,q),y2=y*y*l2,z2=z*z*l2;
  float k=(rr>0?1:-1)*rr*rr*x2; if((z>0?1:-1)*a2*z2>k)return sqrtf(x2+z2)*il2-r2; if((y>0?1:-1)*a2*y2<k)return sqrtf(x2+y2)*il2-r1; return (sqrtf(x2*a2*il2)+y*rr)*il2-r1;}
inline float capsule(V p,V a,V b,float r){V pa=p-a,ba=b-a;float h=sat(dot(pa,ba)/dot(ba,ba));return len(pa-ba*h)-r;}
// ---- joining
inline float U(float a,float b){return min(a,b);} inline float U(float a,float b,float k){float h=max(k-fabsf(a-b),0.f)/k;return min(a,b)-h*h*k*0.25f;}
inline float S(float a,float b){return max(a,-b);} inline float S(float a,float b,float k){return -U(-a,b,k);} inline float X(float a,float b){return max(a,b);} inline float X(float a,float b,float k){return -U(-a,-b,k);}
/** a bevel instead of a crease */
inline float C(float a,float b,float r){return min(min(a,b),(a+b-r)*0.70710678f);}
inline float halfspace(V p,V n,float d){return dot(p,norm(n))-d;}
// ---- noise
inline float hash3(int x,int y,int z){uint32_t h=x*374761393u+y*668265263u+z*2147483647u;h=(h^(h>>13))*1274126177u;return ((h^(h>>16))&0xffffff)/16777215.f;}
inline float vnoise(V p){int X0=floorf(p.x),Y=floorf(p.y),Z=floorf(p.z);float fx=p.x-X0,fy=p.y-Y,fz=p.z-Z;fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);fz=fz*fz*(3-2*fz);
  auto L=[&](int k){float a=mixf(hash3(X0,Y,Z+k),hash3(X0+1,Y,Z+k),fx),b=mixf(hash3(X0,Y+1,Z+k),hash3(X0+1,Y+1,Z+k),fx);return mixf(a,b,fy);};return mixf(L(0),L(1),fz);}
inline float fbm(V p,int o=3){float v=0,a=.5f,n=0;for(int i=0;i<o;i++){v+=a*vnoise(p);n+=a;a*=.5f;p=p*2.03f+V(7.1f,3.3f,5.7f);}return v/n;}
// ---- a smooth line through points, for locks of hair, straps, folds, seams
struct Curve{ vector<V> p; vector<float> r; vector<V> q; vector<float> qr;
  Curve(){} Curve(vector<V> P,vector<float> Rr,int sub=8){p=P;r=Rr;int n=P.size();for(int i=0;i+1<n;i++)for(int s=0;s<sub+(i+2==n);s++){float t=(float)s/sub;V a=P[max(0,i-1)],b=P[i],c=P[i+1],d=P[min(n-1,i+2)];
      q.push_back((b*2+(c-a)*t+(a*2-b*5+c*4-d)*(t*t)+(b*3-a-c*3+d)*(t*t*t))*.5f);qr.push_back(mixf(Rr[i],Rr[i+1],t));}}
  float tube(V x)const{float d=1e9;for(size_t i=0;i+1<q.size();i++)d=min(d,cone(x,q[i],q[i+1],max(qr[i],1e-4f),max(qr[i+1],1e-4f)));return d;}
  /** nearest place on the line: how far along (0..1), how far off, the point and which way it runs */
  struct Near{float t,d;V c,dir;float r;}; Near near(V x)const{Near n{0,1e9,{},{},0};int m=q.size()-1;for(int i=0;i<m;i++){V ba=q[i+1]-q[i];float h=sat(dot(x-q[i],ba)/max(1e-12f,dot(ba,ba)));V c=q[i]+ba*h;float d=len(x-c);if(d<n.d){n.d=d;n.t=(i+h)/m;n.c=c;n.dir=norm(ba);n.r=mixf(qr[i],qr[i+1],h);}}return n;}
  /** a flattened ribbon or lock: width w and thickness th scale the line's radius; up is the way its flat side faces */
  float ribbon(V x,V up,float w,float th)const{Near n=near(x);V s=norm(cross(n.dir,up)),u=cross(s,n.dir);V d=x-n.c;float a=dot(d,s)/w,b=dot(d,u)/th,c=dot(d,n.dir);float k=sqrtf(a*a+b*b+c*c);float rr=max(n.r,1e-4f);return (k-rr)*min(w,th);}
};
// ---- colour (written as sRGB hex, worked on in linear light)
struct Col{float r=0,g=0,b=0,glow=0;int z=0;Col(){} Col(float a,float c,float d,float e=0,int Z=0):r(a),g(c),b(d),glow(e),z(Z){}}; // z: which piece of cloth, skin or metal this is; borders between pieces stay sharp
inline float lin(float v){return v<.04045f?v/12.92f:powf((v+.055f)/1.055f,2.4f);} inline float srgb(float v){return v<.0031308f?v*12.92f:1.055f*powf(v,1/2.4f)-.055f;}
inline Col hex(uint32_t h,float glow=0){return{lin(((h>>16)&255)/255.f),lin(((h>>8)&255)/255.f),lin((h&255)/255.f),glow,(int)h+1};}
inline Col mix(Col a,Col b,float t){t=sat(t);return{mixf(a.r,b.r,t),mixf(a.g,b.g,t),mixf(a.b,b.b,t),mixf(a.glow,b.glow,t),a.z};} inline Col operator*(Col a,float k){return{a.r*k,a.g*k,a.b*k,a.glow,a.z};}
// ---- parts
typedef function<float(V)> F; typedef function<Col(V,V)> P;
struct W4{int j[4]={0,0,0,0};float w[4]={1,0,0,0};}; typedef function<W4(V)> WF;
struct Part{string name;F f;P paint;WF w;V lo,hi;float cell=.006f;int tris=500;float ao=1;float edge=1;float hold=1; /* how much of the thinning it takes at the lower level of detail */ bool shade=true;bool twoSided=false;function<float(V)> keep;function<float(V)> aoAt;function<V(V,V)> bend;};
struct Mesh{vector<V> p,n;vector<Col> c;vector<W4> w;vector<uint32_t> i;vector<int> z;};
inline V grad(const F&f,V p,float e=.0006f){return norm(V(f({p.x+e,p.y,p.z})-f({p.x-e,p.y,p.z}),f({p.x,p.y+e,p.z})-f({p.x,p.y-e,p.z}),f({p.x,p.y,p.z+e})-f({p.x,p.y,p.z-e})));}
template<class T> void par(int n,T fn){int k=max(1u,std::thread::hardware_concurrency());vector<std::thread> t;for(int i=0;i<k;i++)t.emplace_back([&,i]{for(int q=i;q<n;q+=k)fn(q);});for(auto&x:t)x.join();}

/** surface nets: one point per crossed cell, pulled onto the surface */
inline Mesh skin(const Part&P0){
  const F&f=P0.f;float h=P0.cell;V lo=P0.lo-V(h,h,h)*2,hi=P0.hi+V(h,h,h)*2;int nx=ceilf((hi.x-lo.x)/h)+1,ny=ceilf((hi.y-lo.y)/h)+1,nz=ceilf((hi.z-lo.z)/h)+1;
  vector<float> d((size_t)nx*ny*nz);auto id=[&](int x,int y,int z){return (size_t)z*ny*nx+(size_t)y*nx+x;};
  // a coarse pass skips the empty air: distances are honest to within a factor or so
  const int B=6;par((nz+B-1)/B,[&](int bz){for(int by=0;by*B<ny;by++)for(int bx=0;bx*B<nx;bx++){V c=lo+V((bx+.5f)*B,(by+.5f)*B,(bz+.5f)*B)*h;float m=f(c);bool far=fabsf(m)>h*B*1.6f;
    for(int z=bz*B;z<min(nz,(bz+1)*B);z++)for(int y=by*B;y<min(ny,(by+1)*B);y++)for(int x=bx*B;x<min(nx,(bx+1)*B);x++)d[id(x,y,z)]=far?m:f(lo+V(x,y,z)*h);}});
  Mesh M;std::unordered_map<size_t,int> vi;vi.reserve(1<<16);
  for(int z=0;z+1<nz;z++)for(int y=0;y+1<ny;y++)for(int x=0;x+1<nx;x++){float v[8];int m=0;for(int k=0;k<8;k++){v[k]=d[id(x+(k&1),y+((k>>1)&1),z+(k>>2))];if(v[k]<0)m|=1<<k;}if(m==0||m==255)continue;
    V s;int n=0;static const int E[12][2]={{0,1},{2,3},{4,5},{6,7},{0,2},{1,3},{4,6},{5,7},{0,4},{1,5},{2,6},{3,7}};for(auto&e:E){float a=v[e[0]],b=v[e[1]];if((a<0)==(b<0))continue;float t=a/(a-b);V A(e[0]&1,(e[0]>>1)&1,e[0]>>2),Bv(e[1]&1,(e[1]>>1)&1,e[1]>>2);s=s+mix(A,Bv,t);n++;}
    s=s*(1.f/n);vi[id(x,y,z)]=M.p.size();M.p.push_back(lo+(V(x,y,z)+s)*h);}
  auto quad=[&](size_t a,size_t b,size_t c,size_t e,bool flip){auto A=vi.find(a),Bq=vi.find(b),Cq=vi.find(c),D=vi.find(e);if(A==vi.end()||Bq==vi.end()||Cq==vi.end()||D==vi.end())return;uint32_t q[4]={(uint32_t)A->second,(uint32_t)Bq->second,(uint32_t)Cq->second,(uint32_t)D->second};if(flip)std::swap(q[1],q[3]);
    if(len(M.p[q[0]]-M.p[q[2]])<=len(M.p[q[1]]-M.p[q[3]]))for(int k:{0,1,2,0,2,3})M.i.push_back(q[k]);else for(int k:{0,1,3,1,2,3})M.i.push_back(q[k]);};
  for(int z=1;z+1<nz;z++)for(int y=1;y+1<ny;y++)for(int x=1;x+1<nx;x++){bool a=d[id(x,y,z)]<0;
    if(a!=(d[id(x+1,y,z)]<0))quad(id(x,y-1,z-1),id(x,y,z-1),id(x,y,z),id(x,y-1,z),!a);
    if(a!=(d[id(x,y+1,z)]<0))quad(id(x-1,y,z-1),id(x-1,y,z),id(x,y,z),id(x,y,z-1),!a);
    if(a!=(d[id(x,y,z+1)]<0))quad(id(x-1,y-1,z),id(x,y-1,z),id(x,y,z),id(x-1,y,z),!a);}
  par(M.p.size(),[&](int i){V&p=M.p[i];V p0=p;for(int k=0;k<4;k++){float v=f(p);if(fabsf(v)<1e-5f)break;V g=grad(f,p,h*.12f);p=p-g*clampf(v,-h*.5f,h*.5f);}if(len(p-p0)>h*1.2f)p=p0;});
  return M;}

/** cuts the triangles along the borders between pieces, so that a trim keeps a clean edge however few triangles it gets */
inline void cutZones(Mesh&M,const Part&q){int nv=M.p.size();vector<V> nn(nv);vector<int> z(nv);par(nv,[&](int i){nn[i]=grad(q.f,M.p[i]);z[i]=q.paint(M.p[i],nn[i]).z;});
  std::map<std::pair<int,int>,int> cut;vector<uint32_t> I;vector<int> Z;auto split=[&](int a,int b){if(a>b)std::swap(a,b);auto it=cut.find({a,b});if(it!=cut.end())return it->second;float lo=0,hi=1;for(int k=0;k<9;k++){float m=(lo+hi)/2;V p=mix(M.p[a],M.p[b],m);if(q.paint(p,norm(mix(nn[a],nn[b],m))).z==z[a])lo=m;else hi=m;}float t=clampf((lo+hi)/2,.04f,.96f);int id=M.p.size();M.p.push_back(mix(M.p[a],M.p[b],t));cut[{a,b}]=id;return id;};
  auto tri=[&](int a,int b,int c,int k){I.push_back(a);I.push_back(b);I.push_back(c);Z.push_back(k);};int nt=M.i.size()/3;
  for(int t=0;t<nt;t++){int a=M.i[t*3],b=M.i[t*3+1],c=M.i[t*3+2];if(z[a]==z[b]&&z[b]==z[c]){tri(a,b,c,z[a]);continue;}
    if(z[a]!=z[b]&&z[b]!=z[c]&&z[a]!=z[c]){int ab=split(a,b),bc=split(b,c),ca=split(c,a);int m=M.p.size();M.p.push_back((M.p[ab]+M.p[bc]+M.p[ca])*(1/3.f));tri(a,ab,m,z[a]);tri(a,m,ca,z[a]);tri(b,bc,m,z[b]);tri(b,m,ab,z[b]);tri(c,ca,m,z[c]);tri(c,m,bc,z[c]);continue;}
    if(z[a]==z[b]){int x=a;a=c;c=b;b=x;}else if(z[a]==z[c]){int x=a;a=b;b=c;c=x;} // a is now the odd one out
    int ab=split(a,b),ca=split(c,a);tri(a,ab,ca,z[a]);tri(ab,b,c,z[b]);tri(ab,c,ca,z[b]);}
  M.i=I;M.z=Z;}

/** thins a mesh out, keeping corners, thin things and colour borders (quadric edge collapse) */
inline void thin(Mesh&M,int want,const function<float(V)>*keep=nullptr){
  int nv=M.p.size(),nt=M.i.size()/3;if(nt<=want)return;
  struct Q{double a[10]={0};void add(const Q&o){for(int i=0;i<10;i++)a[i]+=o.a[i];}double at(V v)const{double x=v.x,y=v.y,z=v.z;return a[0]*x*x+2*a[1]*x*y+2*a[2]*x*z+2*a[3]*x+a[4]*y*y+2*a[5]*y*z+2*a[6]*y+a[7]*z*z+2*a[8]*z+a[9];}};
  vector<Q> q(nv);vector<vector<int>> vt(nv);vector<char> dead(nt,0);vector<int> ver(nv,0);vector<char> gone(nv,0);
  auto nrm=[&](int a,int b,int c){return cross(M.p[b]-M.p[a],M.p[c]-M.p[a]);};
  for(int t=0;t<nt;t++){int a=M.i[t*3],b=M.i[t*3+1],c=M.i[t*3+2];V n=nrm(a,b,c);float ar=len(n)*.5f;n=norm(n);double d=-dot(n,M.p[a]);double k[4]={n.x,n.y,n.z,d};Q x;int w=0;for(int i=0;i<4;i++)for(int j=i;j<4;j++)x.a[w++]=k[i]*k[j]*(ar*1e4+.02);for(int v:{a,b,c}){q[v].add(x);vt[v].push_back(t);}}
  // borders between pieces, and open rims, hold their line
  vector<char> bd(nv,0);std::map<std::pair<int,int>,int> be;{std::map<std::pair<int,int>,vector<int>> et;for(int t=0;t<nt;t++)for(int k=0;k<3;k++){int a=M.i[t*3+k],b=M.i[t*3+(k+1)%3];if(a>b)std::swap(a,b);et[{a,b}].push_back(t);}
    for(auto&e:et){auto&l=e.second;if(l.size()==2&&(M.z.empty()||M.z[l[0]]==M.z[l[1]]))continue;int a=e.first.first,b=e.first.second;bd[a]=bd[b]=1;be[e.first]=1;V d=M.p[b]-M.p[a];float L2=dot(d,d);for(int t:l){V n=norm(nrm(M.i[t*3],M.i[t*3+1],M.i[t*3+2]));V m=norm(cross(d,n));double D=-dot(m,M.p[a]);double k[4]={m.x,m.y,m.z,D};Q x;int w=0;for(int i=0;i<4;i++)for(int j=i;j<4;j++)x.a[w++]=k[i]*k[j]*(L2*2e4+.02);q[a].add(x);q[b].add(x);}}}
  struct E{float c;int a,b,va,vb;V p;bool operator<(const E&o)const{return c>o.c;}};std::priority_queue<E> H;
  auto push=[&](int a,int b){Q s=q[a];s.add(q[b]);V m=(M.p[a]+M.p[b])*.5f;V best=m;double c=1e30;for(V x:{m,M.p[a],M.p[b]}){double e=s.at(x);if(e<c){c=e;best=x;}}
    // the best point of all, when the numbers allow it
    double A=s.a[0],Bq=s.a[1],Cq=s.a[2],D=s.a[4],Eq=s.a[5],Fq=s.a[7],u=-s.a[3],v=-s.a[6],w=-s.a[8],det=A*(D*Fq-Eq*Eq)-Bq*(Bq*Fq-Eq*Cq)+Cq*(Bq*Eq-D*Cq);if(fabs(det)>1e-7){V o((u*(D*Fq-Eq*Eq)-Bq*(v*Fq-Eq*w)+Cq*(v*Eq-D*w))/det,(A*(v*Fq-Eq*w)-u*(Bq*Fq-Eq*Cq)+Cq*(Bq*w-v*Cq))/det,(A*(D*w-v*Eq)-Bq*(Bq*w-v*Cq)+u*(Bq*Eq-D*Cq))/det);if(len(o-m)<len(M.p[a]-M.p[b])*1.2f){double e=s.at(o);if(e<c){c=e;best=o;}}}
    float l=len(M.p[a]-M.p[b]);float kp=keep?(*keep)(m):1;H.push({(float)(kp*(max(c,0.)+l*l*1e-4)+(bd[a]&&bd[b]&&!be.count({min(a,b),max(a,b)})?l*l*4.f:bd[a]!=bd[b]?0.f:0.f)),a,b,ver[a],ver[b],best});};
  {std::map<std::pair<int,int>,int> seen;for(int t=0;t<nt;t++)for(int k=0;k<3;k++){int a=M.i[t*3+k],b=M.i[t*3+(k+1)%3];if(a>b)std::swap(a,b);if(!seen[{a,b}]++)push(a,b);}}
  int live=nt;while(live>want&&!H.empty()){E e=H.top();H.pop();if(gone[e.a]||gone[e.b]||ver[e.a]!=e.va||ver[e.b]!=e.vb)continue;
    // no triangle may turn over, and the ring round the edge must be simple
    bool bad=false;for(int s=0;s<2&&!bad;s++){int v=s?e.b:e.a,o=s?e.a:e.b;for(int t:vt[v])if(!dead[t]){int*T=(int*)&M.i[t*3];if(T[0]==o||T[1]==o||T[2]==o)continue;V a=nrm(T[0],T[1],T[2]);V sv=M.p[v];M.p[v]=e.p;V b=nrm(T[0],T[1],T[2]);M.p[v]=sv;if(dot(norm(a),norm(b))<.35f||len(b)<1e-10f){bad=true;break;}}}
    if(!bad){vector<int> ra,rb;auto ring=[&](int v,vector<int>&r){for(int t:vt[v])if(!dead[t])for(int k=0;k<3;k++){int x=M.i[t*3+k];if(x!=v)r.push_back(x);}std::sort(r.begin(),r.end());r.erase(std::unique(r.begin(),r.end()),r.end());};ring(e.a,ra);ring(e.b,rb);vector<int> c;std::set_intersection(ra.begin(),ra.end(),rb.begin(),rb.end(),std::back_inserter(c));if(c.size()>2)bad=true;}
    if(bad)continue;
    {for(int t:vt[e.b])if(!dead[t])for(int k=0;k<3;k++){int x=M.i[t*3+k];if(x!=e.b&&x!=e.a&&be.count({min(x,e.b),max(x,e.b)}))be[{min(x,e.a),max(x,e.a)}]=1;}bd[e.a]|=bd[e.b];}
    M.p[e.a]=e.p;q[e.a].add(q[e.b]);gone[e.b]=1;ver[e.a]++;for(int t:vt[e.b]){if(dead[t])continue;int*T=(int*)&M.i[t*3];if(T[0]==e.a||T[1]==e.a||T[2]==e.a){dead[t]=1;live--;continue;}for(int k=0;k<3;k++)if(T[k]==e.b)T[k]=e.a;vt[e.a].push_back(t);}
    vector<int> r;for(int t:vt[e.a])if(!dead[t])for(int k=0;k<3;k++){int x=M.i[t*3+k];if(x!=e.a)r.push_back(x);}std::sort(r.begin(),r.end());r.erase(std::unique(r.begin(),r.end()),r.end());for(int x:r)push(e.a,x);}
  vector<int> re(nv,-1);Mesh O;for(int t=0;t<nt;t++)if(!dead[t]&&!M.z.empty())O.z.push_back(M.z[t]);for(int t=0;t<nt;t++)if(!dead[t])for(int k=0;k<3;k++){int v=M.i[t*3+k];if(re[v]<0){re[v]=O.p.size();O.p.push_back(M.p[v]);}O.i.push_back(re[v]);}M=O;}
