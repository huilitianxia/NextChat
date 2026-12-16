// Local numerical checks. No model requests or student data.
const assert = require('node:assert/strict');
const es = require('esbuild'), path = require('node:path');
const build=es.buildSync({
 absWorkingDir:__dirname,
 stdin:{contents:['base','chem','pharm','power','space','clinic','pick','signals','digital','classroom','molecules'].map(n=>'export * from "./studio/'+n+'.js"').join('\n'),resolveDir:__dirname},
 platform:'node',format:'cjs',write:false,bundle:true,logLevel:'silent',
 define:{__ROOM_WORKER__:'""',__ROOM_LINKS__:'{}'}
});
const m={exports:{}};
new Function('require','module','exports',build.outputFiles[0].text)(require,m,m.exports);
const T=m.exports;
const near=(actual,expected,tolerance=1e-8)=>assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<tolerance,actual+' vs '+expected);
const find=(set,key)=>set.find(v=>v.id===key);
const docs=new Set();
for(const list of [T.chem,T.pharm,T.power,T.space,T.clinic]){
  assert.equal(list.length,new Set(list.map(d=>d.id)).size);
  for(const d of list){
    assert(T.jobs[d.id],d.id);
    assert(d.guide.length>=3 && d.boundary,d.id);
    const s={origin:'sample',rows:[],...d.initial()},r=d.calc(s);
    assert(!/NaN|undefined|Infinity/.test(r.viz),d.id);
    assert(r.metrics.length&&r.title,d.id);
    docs.add(d.id);
  }
}
for(const [n,f] of [t=>1-.08*t,t=>Math.exp(-.08*t),t=>1/(1+.08*t)].entries()){
 const rows=T.span(0,6,20).map(t=>[t,f(t)]);
 const candidate=T.rateFits(rows)[n];near(candidate.k,.08);near(candidate.rmse,0);
}
assert.throws(()=>T.rateFits([[0,1],[1,0],[2,.5],[3,.2]]));
near(T.meanDelta(12,12),12);
near(T.meanDelta(10,20),10/Math.log(2));
near(T.peakStats([[0,2],[1,4],[3,2]],0,2).sum,3);
const pk=T.pkStats([[0,0],[1,8],[2,4],[3,2],[4,1]],3);
near(pk.auc,14.5);near(pk.tmax,1);near(pk.half,1);
assert.equal(T.pkStats([[0,0],[1,8],[2,4],[3,5],[4,1]],3).half,null);
near(T.effectAt(3,70,3),35);
near(T.stepY(1,1,1,1),1-2/Math.E);
for(const z of [0,.1,.7,.99999,1,1.00001,2]){
 for(const t of [.1,.45,1.3]){
   const y=x=>T.stepY(x,z,5,1),h=1e-4;
   near((y(t+h)+y(t-h)-2*y(t))/h**2+10*z*(y(t+h)-y(t-h))/(2*h)+25*y(t),25,.0001);
 }
}
for(const kind of ['low','high','band']){
 const s=T.analog.initial();s.p.kind=kind;s.p.f=T.corner(s.p);
 const a=T.filterAt(s.p,s.p.f);
 near(a.a,kind==='band'?1:Math.SQRT1_2);
 near(a.deg,{low:-45,high:45,band:0}[kind]);
 const ch=T.channels(T.analog.calc(s).wave,1);
 near(ch.first.freq,s.p.f,1e-5);near(ch.diff,a.deg,1e-4);near(ch.second.rms,s.p.v*a.a/Math.SQRT2);
}
const room=find(T.space,'sound').initial();
for(const cover of [0,42.5,65,100]){
 const a=T.acoustics({...room.p,cover});
 const area=a.plan.boxes.filter(v=>v.layer===3).reduce((x,{hi,lo})=>x+(hi[0]-lo[0])*(hi[1]-lo[1]),0);
 near(area,room.p.len*room.p.wid*cover/100);
 near(a.after,.161*a.V/(a.beforeA+area*(room.p.pad-room.p.bare)));
 assert(a.bounces.every(v=>v.ms>0));
}
let tested=0;
for(const n of [2,3,4]){
 const size=2**n, count=n===4&&!process.argv.includes('--full')?256:2**size;
 for(let t=0;t<count;t++){
   const k=n===4&&count===256?(t*33181)%65536:t;
   const v=Array.from({length:size},(_,i)=>(k>>i)&1);
   const q=T.minimize(v,n);
   for(let i=0;i<size;i++){
     const on=q.selected.some(b=>[...b.pattern].every((t,j)=>t==='-'||+t===((i>>(n-1-j))&1)));
     assert.equal(Number(on),v[i]);tested++;
   }
 }
}
console.log(docs.size,'studio lessons,',tested,'truth rows and numerical checks passed.');
