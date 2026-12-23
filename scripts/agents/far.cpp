// far: a sparse version of a packed agent's mesh, colours and bones from the nearest corner of the full one
#include "body.hpp"
#include <cstring>
int main(int c,char**v){std::ifstream s(v[1],std::ios::binary);uint32_t h[2];s.read((char*)h,8);vector<V> p(h[0]);vector<uint32_t> I(h[1]);s.read((char*)p.data(),12*h[0]);s.read((char*)I.data(),4*h[1]);
  Mesh M;std::map<std::array<int,3>,int> g;vector<int> to(h[0]);for(uint32_t k=0;k<h[0];k++){std::array<int,3> q{(int)lroundf(p[k].x*2e4f),(int)lroundf(p[k].y*2e4f),(int)lroundf(p[k].z*2e4f)};auto it=g.find(q);if(it==g.end()){g[q]=to[k]=M.p.size();M.p.push_back(p[k]);}else to[k]=it->second;}
  for(size_t t=0;t+2<I.size();t+=3){int a=to[I[t]],b=to[I[t+1]],d=to[I[t+2]];if(a!=b&&b!=d&&a!=d){M.i.push_back(a);M.i.push_back(b);M.i.push_back(d);}}
  float top=0;for(V q:M.p)top=max(top,q.y);function<float(V)> keep=[=](V q){return q.y>top*.86f?1.8f:1.f;};thin(M,atoi(v[3]),&keep);
  vector<V> n(M.p.size());for(size_t t=0;t<M.i.size();t+=3){V x=cross(M.p[M.i[t+1]]-M.p[M.i[t]],M.p[M.i[t+2]]-M.p[M.i[t]]);for(int k=0;k<3;k++)n[M.i[t+k]]=n[M.i[t+k]]+x;}
  vector<int> src(M.p.size());par(M.p.size(),[&](int i){float b=1e9;for(uint32_t k=0;k<h[0];k++){float d=dot(p[k]-M.p[i],p[k]-M.p[i]);if(d<b){b=d;src[i]=k;}}});
  std::ofstream o(v[2],std::ios::binary);uint32_t q[2]={(uint32_t)M.p.size(),(uint32_t)M.i.size()};o.write((char*)q,8);o.write((char*)M.p.data(),12*q[0]);for(V&x:n)x=norm(x);o.write((char*)n.data(),12*q[0]);o.write((char*)src.data(),4*q[0]);vector<uint32_t> ii(M.i.begin(),M.i.end());o.write((char*)ii.data(),4*q[1]);printf("%u points %u triangles\n",q[0],q[1]/3);}
