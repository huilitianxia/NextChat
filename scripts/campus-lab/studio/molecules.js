import {esc,button,fmt,need,slider,choose,tick,save,bound,number} from './base.js';
import {svg,rect,txt,line,dot} from './charts.js';
const colors={C:'#424d56',O:'#db553c',H:'#c7d6de',N:'#3165cb',F:'#4a8658',Cl:'#6c9937',Br:'#95462d',S:'#d1991f',P:'#cf7935',Si:'#8c789f',I:'#7b659e'};
const radii={C:.76,O:.66,H:.31,N:.71,F:.57,Cl:1.02,Br:1.20,S:1.05,P:1.07,Si:1.11,I:1.39};
const vsub=(a,b)=>a.map((x,i)=>x-b[i]),norm=v=>Math.hypot(...v);
const atom=(t,x,y,z=0)=>[t,x,y,z];
const presets={
 water:['水 · H₂O',()=>[atom('O',0,0),...[-1,1].map(k=>atom('H',k*.9572*Math.sin(52.25*Math.PI/180),-.9572*Math.cos(52.25*Math.PI/180)))]],
 methane:['甲烷 · CH₄',()=>[atom('C',0,0),...[[-1,1,1],[1,-1,1],[1,1,-1],[-1,-1,-1]].map(v=>atom('H',...v.map(n=>n*1.09/Math.sqrt(3))))]],
 carbon:['二氧化碳 · CO₂',()=>[atom('C',0,0),atom('O',-1.16,0),atom('O',1.16,0)]],
 benzene:['苯 · C₆H₆',()=>[1.397,2.48].flatMap((r,k)=>Array.from({length:6},(_,i)=>atom(k?'H':'C',r*Math.cos(i*Math.PI/3),r*Math.sin(i*Math.PI/3))))],
 ethene:['乙烯 · C₂H₄',()=>[-1,1].flatMap(k=>[atom('C',k*.667,0),atom('H',k*1.24,.922),atom('H',k*1.24,-.922)])]
};
const distance=(a,b)=>norm(vsub(a,b));
const project=(v,az,el)=>{
 const [x,y,z]=v,xx=x*Math.cos(az)-z*Math.sin(az),zz=z*Math.cos(az)+x*Math.sin(az);
 return [xx,y*Math.cos(el)-zz*Math.sin(el),zz*Math.cos(el)+y*Math.sin(el)];
};
export function readXYZ(raw){
 const [count,note,...lines]=raw.trim().split(/\r?\n/);const n=Number(count);
 need(Number.isInteger(n)&&n>=2&&n<=140&&lines.length===n,'只支持单帧 XYZ。第一行写 2 至 140 的原子数，第二行是标题，往后每行一个元素和三个坐标。');
 return lines.map((v,i)=>{
   const [t,...a]=v.trim().split(/\s+/),xyz=a.map(number);
   need(Object.hasOwn(colors,t)&&xyz.length===3&&xyz.every(q=>Number.isFinite(q)&&Math.abs(q)<100000),'第 '+(i+3)+' 行请填元素符号和三个数值坐标。当前支持 '+Object.keys(colors).join('、')+'。');
   return [t,...xyz]
 });
}
function art(s,atoms,pairs){
 const {p,picked}=s,coords=atoms.map(v=>v.slice(1));
 const c=[0,1,2].map(j=>coords.reduce((a,v)=>a+v[j],0)/coords.length);
 const len=Math.max(...coords.map(a=>distance(a,c)));need(len>1e-8,'原子重合，无法显示。请检查输入坐标。');
 const zoom=124/len,r=Math.max(5,Math.min(26,zoom*.27));
 const points=coords.map(v=>project(vsub(v,c),p.turn*.01745329252,p.pitch*.01745329252));
 const xy=points.map(([x,y,z])=>[340+zoom*x,177-zoom*y,z]);
 let body=rect(0,0,680,350,'#f5f8f5',14)+'<defs>';
 for(const t of new Set(atoms.map(v=>v[0]))){
    body+=`<radialGradient id="el${t}" cx="31%" cy="25%" r="73%"><stop stop-color="#fff"/><stop offset=".43" stop-color="${colors[t]}"/><stop offset="1" stop-color="${colors[t]}"/><stop offset="1" stop-color="#102029"/></radialGradient>`
 }
 body+='<radialGradient id="shine" cx="30%" cy="26%" r="80%"><stop stop-color="#fff" stop-opacity=".3"/><stop offset=".7" stop-color="#1b3033" stop-opacity="0"/><stop offset="1" stop-color="#162d2c" stop-opacity=".36"/></radialGradient></defs>';
 body+=txt(18,26,'按顺序选 2 个点量距离，选第 3 个点量夹角',14,'#486b60');
 const stack=[];
 for(const [a,b] of pairs){
   const [x,y,z]=xy[a],[X,Y,Z]=xy[b],w=r*.5;
   stack.push([(z+Z)*.5,line(x,y,X,Y,'#819a95',w,'stroke-linecap="round"')+line(x,y-1,X,Y-1,'#bdcbc7',w*.45,'stroke-linecap="round"')])
 }
 for(const [i,[x,y,z]] of xy.entries()){
   const t=atoms[i][0],rr=r*(t==='H'?.74:1)*(1+.1*z/len),on=picked.indexOf(i);
   stack.push([z+.0001,`<g class="atom" data-act="atom" data-i="${i}" tabindex="0" role="button" aria-label="选取 ${t}${i+1}" aria-pressed="${on>=0}">
   ${dot(x,y,Math.max(rr+4,18),'transparent')}
   ${on>=0?dot(x,y,rr+4,'none','stroke="#c96b35" stroke-width="3"'):''}
   ${dot(x,y,rr,'url(#el'+t+')')+dot(x,y,rr,'url(#shine)')}
   ${p.names||on>=0?txt(x,y+5,t+(i+1),bound(rr*.62,10,16),t==='H'?'#193635':'#fff','middle',680):''}</g>`])
 }
 body+=stack.sort((a,b)=>a[0]-b[0]).map(v=>v[1]).join('');
 body+=txt(20,332,'选中  '+(picked.map(i=>atoms[i][0]+(i+1)).join(' → ')||'无'),15,'#11685c')+txt(658,332,'拖动可旋转',14,'#698177','end');
 return svg(680,350,body,'可旋转分子坐标模型','chart mol')
}
export const molecules={
 id:'mol',section:'数据与作图',title:'转一转分子，量键角',short:'三维分子',
 intro:'直接拖动分子。按顺序点三个原子，中间的原子就是角的顶点。',
 initial:()=>({p:{compound:'water',turn:-8,pitch:12,names:true},picked:[1,0,2],custom:null}),
 controls:s=>[choose('compound','选择模型',Object.entries(presets).map(([k,[v]])=>[k,v]).concat(s.custom?[['file','导入的 XYZ']]:[])),slider('turn','左右旋转',-180,180,1,'°'),slider('pitch','上下旋转',-90,90,1,'°'),tick('names','标出元素和序号')],
 changed(k,{session:s}){if(k==='compound'){s.picked=[];s.origin=s.p.compound==='file'?'imported':'sample'}},
 guide:[['看水分子的夹角','示例已选 H2、O1 和 H3。试着旋转，真实空间夹角不会跟着投影改变。','figure','看模型'],['自己选一次','清除选择后，按 H、C、H 顺序点选甲烷三个原子。','set-compound','切换模型'],['带走坐标','可导出当前模型的 XYZ 文件，再拖回工具时用「打开 XYZ」。','export','保存']],
 tutorial:['XYZ 必须是纯文本、单帧、坐标单位 Å。输入首行为原子数，第二行备注，之后每行用空格分开元素、x、y、z。','连线用元素共价半径近似猜测，未区分单双键或芳香性，不是电子结构计算。'],
 refs:[['https://openstax.org/books/chemistry-2e/pages/7-6-molecular-structure-and-polarity','OpenStax · 分子构型']],
 boundary:'内置为理想化教学坐标，连线仅示意空间邻近。两点间距不一定是化学键长。',
 quiz:['选中 H2 → O1 → H3，角的顶点是哪一个？',['H2','O1','H3'],1,'连续选择三个点时，以第二个点为顶点。'],
 calc(s){
   const a=s.p.compound==='file'?s.custom:presets[s.p.compound][1](),picked=s.picked;
   const pairs=[];
   for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length;j++){
      const d=distance(a[i].slice(1),a[j].slice(1));need(d>1e-5,'有重合原子，请检查坐标。');
      if(d<(radii[a[i][0]]+radii[a[j][0]])*1.20&&d>.35)pairs.push([i,j])
   }
   const [f,g,h]=picked.map(i=>a[i].slice(1));
   let ang=null;
   if(h){const u=vsub(f,g),v=vsub(h,g);ang=180/Math.PI*Math.acos(bound(u.reduce((n,x,i)=>n+x*v[i],0)/norm(u)/norm(v),-1,1))}
   const labels=picked.map(i=>a[i][0]+(i+1));
   return {title:s.p.compound==='file'?'本地 XYZ':presets[s.p.compound][0],hint:'坐标单位 Å',viz:art(s,a,pairs),
     actions:button('clearPick','清除选择','outline','undo')+button('xyzIn','打开 XYZ','outline','up')+button('artifact','导出 XYZ','quiet','down','data-i="0"'),
     metrics:[['原子数',a.length],[labels[1]?labels.slice(0,2).join(' — '):'两点间距',g?distance(f,g):null,'Å'],['三点夹角',ang,'°']],
     insight:ang===null?'选出三个不同的原子试试。再次点击已选原子可以撤销该点。':'以 '+labels[1]+' 为顶点，夹角约 '+fmt(ang,6)+'°。再次选取新原子，会从第一个点重新开始。',
     steps:[['取两个点的真实坐标','距离 = √(Δx² + Δy² + Δz²)','使用原始空间坐标，不量屏幕像素。'],['把第二个点当作起点','夹角 θ = arccos[(u · v) / (|u| |v|)]','向量 u 和 v 分别从中间点指向两侧。']],
     tables:[{name:'原子坐标',head:['元素','x / Å','y / Å','z / Å'],rows:a}]};
 },
 files(s,r){return [['分子坐标 · XYZ','可在支持 XYZ 的分子工具中查看。',()=>{const a=r.tables[0].rows;save('classroom.xyz',a.length+'\nTeaching coordinates in Angstrom\n'+a.map(r=>r.join(' ')).join('\n')+'\n','text/plain')}]]},
 action(k,b,ctx){
   const s=ctx.session;
   if(k==='clearPick'){s.picked=[];ctx.update()}
   if(k==='atom'){
      if(s.dragged&&performance.now()-s.dragged<190)return;
      const i=+b.dataset.i;
      if(s.picked.includes(i))s.picked=s.picked.filter(v=>v!==i);
      else if(s.picked.length===3)s.picked=[i];else s.picked.push(i);
      ctx.update()
   }
   if(k==='xyzIn')ctx.chooseFile('.xyz,.txt',async file=>{
      need(file.size<=64000,'请选择小于 64 KB 的单帧 XYZ。');
      const atoms=readXYZ(await file.text());if(!ctx.current(s))return;
      const next={...s,custom:atoms,picked:[],p:{...s.p,compound:'file'}};
      this.calc(next);Object.assign(s,next);s.origin='imported';ctx.update(true)
   })
 },
 mounted(ctx){
   const svgEl=document.querySelector('.mol');const s=ctx.session;
   if(!svgEl)return;
   svgEl.onkeydown=e=>{if([' ','Enter'].includes(e.key)&&e.target.matches('.atom')){e.preventDefault();this.action('atom',e.target,ctx)}};
   svgEl.onpointerdown=e=>{
     if(e.button!==0)return;
     const a=e.clientX,b=e.clientY,x=s.p.turn,y=s.p.pitch;
     const move=t=>{
        if(t.pointerId!==e.pointerId||!ctx.current(s)||Math.hypot(t.clientX-a,t.clientY-b)<4)return;
        s.p.turn=Math.round(bound(x+(t.clientX-a)*.7,-180,180));s.p.pitch=Math.round(bound(y-(t.clientY-b)*.7,-90,90));s.dragged=performance.now();
        for(const k of ['turn','pitch']){document.getElementById('set-'+k).value=s.p[k];document.querySelector('[data-range="'+k+'"]').value=s.p[k]}
        ctx.update()
     };
     const done=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',done);window.removeEventListener('pointercancel',done)};
     window.addEventListener('pointermove',move);window.addEventListener('pointerup',done);window.addEventListener('pointercancel',done)
   }
 }
};
