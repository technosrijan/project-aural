// body.hpp: the fitted skeleton and the finishing of parts into one skinned mesh
#pragma once
#include "core.hpp"
struct Rig{vector<string> names;vector<V> at;vector<std::array<float,9>> rot;std::map<string,int> id;vector<V> P,N;vector<W4> w;vector<uint32_t> I;
  V operator[](const string&n)const{auto i=id.find(n);if(i==id.end()){fprintf(stderr,"no bone %s\n",n.c_str());exit(1);}return at[i->second];} int b(const string&n)const{return id.at(n);}
  void load(const string&f){std::ifstream s(f,std::ios::binary);uint32_t h[3];s.read((char*)h,12);for(uint32_t i=0;i<h[0];i++){char n[24];s.read(n,24);V p;s.read((char*)&p,12);std::array<float,9> r;s.read((char*)&r,36);id[n]=i;names.push_back(n);at.push_back(p);rot.push_back(r);}
    P.resize(h[1]);N.resize(h[1]);s.read((char*)P.data(),12*h[1]);s.read((char*)N.data(),12*h[1]);vector<int> J(4*h[1]);vector<float> W(4*h[1]);s.read((char*)J.data(),16*h[1]);s.read((char*)W.data(),16*h[1]);w.resize(h[1]);for(uint32_t i=0;i<h[1];i++)for(int k=0;k<4;k++){w[i].j[k]=J[i*4+k];w[i].w[k]=W[i*4+k];}I.resize(h[2]*3);s.read((char*)I.data(),12*h[2]);grid();}
  // ---- weights from the guide body: the few nearest points, nearer counting more
  std::unordered_map<long,vector<int>> g;static long key(int x,int y,int z){return (long)(x+512)<<40|(long)(y+512)<<20|(z+512);} 
  void grid(){for(size_t i=0;i<P.size();i++)g[key(floorf(P[i].x/.04f),floorf(P[i].y/.04f),floorf(P[i].z/.04f))].push_back(i);}
  function<bool(int)> only; // limit which bones may be used
  W4 skinAt(V p,float soft=.02f,const vector<char>*allow=nullptr)const{std::map<int,float> acc;int X=floorf(p.x/.04f),Y=floorf(p.y/.04f),Z=floorf(p.z/.04f);vector<std::pair<float,int>> c;
    for(int R=1;R<9&&c.size()<12;R+=2){c.clear();for(int x=-R;x<=R;x++)for(int y=-R;y<=R;y++)for(int z=-R;z<=R;z++){auto it=g.find(key(X+x,Y+y,Z+z));if(it!=g.end())for(int i:it->second){if(allow&&!(*allow)[w[i].j[0]])continue;c.push_back({len(P[i]-p),i});}}}
    std::sort(c.begin(),c.end());float d0=c.empty()?0:c[0].first;int n=min((int)c.size(),24);for(int k=0;k<n;k++){float u=(c[k].first-d0)/soft;float q=expf(-u*u*2);const W4&a=w[c[k].second];for(int j=0;j<4;j++)acc[a.j[j]]+=a.w[j]*q;}
    return pack(acc);}
  static W4 pack(const std::map<int,float>&acc){vector<std::pair<float,int>> v;for(auto&x:acc)if(x.second>1e-4f)v.push_back({x.second,x.first});std::sort(v.rbegin(),v.rend());W4 r;float s=0;for(int k=0;k<4;k++){r.j[k]=k<(int)v.size()?v[k].second:0;r.w[k]=k<(int)v.size()?v[k].first:0;s+=r.w[k];}for(float&x:r.w)x/=max(s,1e-6f);return r;}
  static W4 mixW(const W4&a,const W4&b,float t){std::map<int,float> c;for(int k=0;k<4;k++){c[a.j[k]]+=a.w[k]*(1-t);c[b.j[k]]+=b.w[k]*t;}return pack(c);}
  W4 rigid(const string&n)const{W4 r;r.j[0]=b(n);return r;}
  W4 blend(std::initializer_list<std::pair<const char*,float>> l)const{std::map<int,float> a;for(auto&x:l)a[b(x.first)]+=max(0.f,x.second);return pack(a);}
};
struct Figure{Rig rig;vector<Part> parts;vector<Mesh> raw;vector<V> inside;vector<int> zone;string name;float budget=1;
  Part&add(string n,F f,V lo,V hi,float cell,int tris,P paint,WF w){Part p;p.name=n;p.f=f;p.lo=lo;p.hi=hi;p.cell=cell;p.tris=tris;p.paint=paint;p.w=w;parts.push_back(p);return parts.back();}
  void write(const string&out,float quality=1){
    auto scene=[&](V p,size_t){float d=1e9;for(auto&q:parts){ // only parts near enough to matter
        V c=vabs(p-(q.lo+q.hi)*.5f)-(q.hi-q.lo)*.5f;float far=max(c.x,max(c.y,c.z));if(far>.09f||far>d)continue;d=min(d,q.f(p));}return d;};
    Mesh A;size_t total=0;
    for(size_t k=0;k<parts.size();k++){Part&q=parts[k];Part r=q;r.cell=q.cell/quality;Mesh m=skin(r);if(m.i.empty()){fprintf(stderr,"  %s: empty\n",q.name.c_str());continue;}int raw=m.i.size()/3;
      cutZones(m,q);
      thin(m,max(24,(int)(q.tris*powf(budget,q.hold))),q.keep?&q.keep:nullptr);
      // every piece gets its own corner points, coloured from just inside itself
      {std::map<std::pair<int,int>,int> id;Mesh o;vector<V> in;vector<int> cnt,zz;for(size_t t=0;t<m.i.size()/3;t++){V g=(m.p[m.i[t*3]]+m.p[m.i[t*3+1]]+m.p[m.i[t*3+2]])*(1/3.f);for(int k=0;k<3;k++){int v=m.i[t*3+k];auto it=id.find({v,m.z[t]});int n;if(it==id.end()){n=o.p.size();id[{v,m.z[t]}]=n;o.p.push_back(m.p[v]);in.push_back({});cnt.push_back(0);zz.push_back(m.z[t]);}else n=it->second;o.i.push_back(n);in[n]=in[n]+g;cnt[n]++;}}m.p=o.p;m.i=o.i;m.w.clear();inside.resize(m.p.size());for(size_t k=0;k<m.p.size();k++)inside[k]=in[k]*(1.f/cnt[k]);zone=zz;}
      m.n.resize(m.p.size());m.c.resize(m.p.size());m.w.resize(m.p.size());
      par(m.p.size(),[&](int i){V p=m.p[i];V p0=p;for(int s=0;s<3;s++){V g=grad(q.f,p,.0008f);p=p-g*clampf(q.f(p),-q.cell,q.cell);}m.p[i]=p;V n=grad(q.f,p,.0012f);m.n[i]=q.bend?norm(q.bend(p,n)):n;Col a=q.paint(p,n);for(float t:{.04f,.12f,.3f,.6f,1.f}){if(a.z==zone[i])break;V x=mix(p,inside[i],t);a=q.paint(x,n);if(a.z!=zone[i])a=q.paint(x,grad(q.f,x,.0012f));}
        if(q.shade&&a.glow<=0){ // painted-in shade: how closed in the spot is, near and wide
          float o=0,s=1;for(float e:{.008f,.02f,.045f,.085f}){o+=s*max(0.f,e-scene(p+n*(e+.0015f),k))/e;s*=.62f;}float ao=1-sat(o*.52f)*q.ao*(q.aoAt?q.aoAt(p):1);
          // and edges that catch a brush: where the surface turns outward sharply
          float cv=0;for(V t:{norm(cross(n,V(.3f,1,.2f))),V()}){if(dot(t,t)<.5f)t=cross(n,norm(cross(n,V(.3f,1,.2f))));cv+=q.f(p+t*.006f)+q.f(p-t*.006f);}cv=sat(cv/.012f*1.6f);
          a=mix(Col(a.r*.36f,a.g*.35f,a.b*.43f,0,a.z),a,ao);a=mix(a,Col(min(1.f,a.r*1.45f+.035f),min(1.f,a.g*1.45f+.035f),min(1.f,a.b*1.42f+.035f)),cv*.55f*q.edge);}
        m.c[i]=a;m.w[i]=q.w(p);});
      uint32_t o=A.p.size();A.p.insert(A.p.end(),m.p.begin(),m.p.end());A.n.insert(A.n.end(),m.n.begin(),m.n.end());A.c.insert(A.c.end(),m.c.begin(),m.c.end());A.w.insert(A.w.end(),m.w.begin(),m.w.end());for(uint32_t i:m.i)A.i.push_back(i+o);total+=m.i.size()/3;
      printf("  %-16s %7d -> %5zu\n",q.name.c_str(),raw,m.i.size()/3);}
    std::ofstream s(out,std::ios::binary);uint32_t h[2]={(uint32_t)A.p.size(),(uint32_t)A.i.size()};s.write((char*)h,8);s.write((char*)A.p.data(),12*h[0]);s.write((char*)A.n.data(),12*h[0]);for(auto&c:A.c)s.write((char*)&c,16);s.write((char*)A.w.data(),32*h[0]);s.write((char*)A.i.data(),4*h[1]);printf("%s: %u points, %zu triangles\n",out.c_str(),h[0],total);}
};
