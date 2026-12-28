const fs=require('node:fs'),path=require('node:path'),es=require('esbuild'),vm=require('node:vm');
const base=path.join(__dirname,'..'),out=process.env.LAB_OUT?path.resolve(process.env.LAB_OUT):path.join(base,'release'),site=path.join(base,'build','site');
const files=[['01-廊架原案-16.4m','canopy-16','廊架原案 16.4 m'],['02-廊架调整-18.6m','canopy-18','廊架调整版 18.6 m'],['03-看台原案','theater','看台原案'],['04-看台图层副本','theater-layers','看台图层副本']];
function load(source,env={}){
 const code=es.buildSync({entryPoints:[path.join(base,source)],platform:'node',format:'cjs',bundle:true,write:false}).outputFiles[0].text;
 const module={exports:{}};vm.runInNewContext(code,{module,...env},{timeout:3000});return module.exports;
}
const {build,options,corners,faces}=load('model/design.js');
function model(){
 const proj=([x,y,z])=>[x*.88+y*.51,x*.185-y*.326-z*.871,.48*x-.75*y+.43*z];
 const q=build(options[0]);
 const items=q.items.map(t=>({...t,points:corners(t).map(proj)})).sort((a,b)=>proj(a.at)[2]-proj(b.at)[2]);
 const all=items.flatMap(i=>i.points);
 const extent=i=>{const v=all.map(p=>p[i]);return [Math.min(...v),Math.max(...v)]};
 const [x,X]=extent(0),[y,Y]=extent(1),s=Math.min(377/(X-x),160/(Y-y));
 const p=([a,b])=>[Math.round(10*(234+(a-(x+X)*.5)*s))/10,Math.round(10*(102+(b-(y+Y)*.5)*s))/10].join(' ');
 const pal=[['#e5ddce','#b6ac9c','#c9b8a2','#726a5f'],['#42554d','#2f4b44','#547066','#37433b'],['#47574c','#324b47','#5b6758','#31463c'],['#f2bb7c','#975327','#c57940','#894927'],['#d88948','#904325','#ae5c34','#904325']];
 let body='';
 for(const b of items){
    const colors=pal[b.id];
    for(const [i,f] of [faces[1],faces[3],faces[2]].entries())body+='<path stroke="'+colors[3]+'" fill="'+colors[i]+'" d="M'+f.map(k=>p(b.points[k])).join('L')+'Z"/>';
 }
 return '<svg viewBox="0 0 460 200" aria-hidden="true"><g stroke-width=".54" stroke-linejoin="round">'+body+'</g><path d="M56 128l242 52M73 145l179 38" fill="none" stroke="#9f7a4f" stroke-width=".8" opacity=".4"/></svg>';
}
function course(){
 const tag={innerHTML:''},icons=load('study/icons.js',{document:{getElementById:()=>tag,querySelectorAll:()=>[]}});
 icons.paint();return `<svg viewBox="0 0 460 200" aria-hidden="true"><g transform="rotate(6 240 100)"><rect x="121" y="21" width="231" height="165" rx="4" fill="#bdcfbf" stroke="#b2c9b9"/></g><g transform="rotate(-5 207 110)">
 <rect x="104" y="22" width="233" height="161" rx="3" stroke="#b2c4b9" fill="#fffef8"/>
 <path d="M118 33h205" stroke="#28745f" stroke-width="1.5"/>
 <text x="118" y="55" fill="#1e584b" font-size="13" font-weight="600">建筑声学基础</text>
 <text x="119" y="71" fill="#456c5b" font-size="10.5" font-style="italic">Room Acoustics</text>
 <g transform="translate(119,78) scale(.38)">${tag.innerHTML}</g></g>
 <g transform="rotate(5 323 122)"><rect x="276" y="98" width="100" height="65" rx="3" fill="#fcecd5" stroke="#e0ac82"/>
 <text x="286" y="118" fill="#9d542f" font-size="10" font-weight="600">P26　吸声面积</text>
 <text x="286" y="142" fill="#78442e" font-size="17" font-style="italic" font-family="Georgia,serif">A = S × α</text></g></svg>`;
}
const arrow='<svg class="arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h17m-6-6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const galleryJS=fs.readFileSync(path.join(__dirname,'models.js'),'utf8').replace(/\r\n?/g,'\n');
const galleryCSS=fs.readFileSync(path.join(__dirname,'models.css'),'utf8');
const digest=require('node:crypto').createHash('sha256').update(galleryJS).digest('base64');
const webOnly=process.argv.includes('--web-portal');
const portal=web=>fs.readFileSync(path.join(base,'portal','index.html'),'utf8')
 .replace('@@catalogScript',()=>galleryJS).replace('@@scriptHash',()=>digest)
 .replace('@@catalogStyle',()=>galleryCSS).replace('@@catalog',()=>require('./catalog.cjs')(web)).replace('@@course-art',course).replace('@@model-art',model).replace('@@subjects',require('./subjects.cjs')).replaceAll('@@arrow',arrow);
if(!webOnly)fs.mkdirSync(path.join(site,'examples'),{recursive:true});
for(const [name,short] of webOnly?[]:files){
 const existing=path.join(out,'模型样例',name+'.3dm'),src=path.join(base,'samples',name+'.3dm');
 if(!fs.existsSync(src))throw Error('Prepare the four checked-in samples first.');
 if(fs.existsSync(existing)&&!fs.readFileSync(src).equals(fs.readFileSync(existing)))
   throw Error('Local sample has changed. Please choose a clean LAB_OUT folder.');
 if(!fs.existsSync(existing)){
   fs.mkdirSync(path.dirname(existing),{recursive:true});fs.copyFileSync(src,existing);
 }
 fs.copyFileSync(src,path.join(site,'examples',short+'.3dm'));
}
let hosted;
for(const web of [true,false]){
 const content=portal(web).replace('@@utilities',web?require('./tools.cjs'):'').replaceAll('@@study',web?'./study/index.html':'./课件研读.html').replace(/@@model(?![a-z-])/g,web?'./model/index.html':'./犀牛模型台.html')
  .replace('@@offline',web?'<a class="offline" href="./offline/index.html">电脑离线包 ↓</a>':'')
  .replace('@@lessonPack', web ? '<a class="lessonPack" href="./examples/lesson-pack.zip" download="课堂样例包.zip" aria-label="下载五专业课堂样例包，含 52 页 PDF、工程、表格和识图 PPTX" title="下载五专业课堂样例包，解压后先看使用说明"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg><span>样例包</span></a>' : '')
  .replace('@@chatModels',web?'<a class="openInChat" href="/#/chat?tool=models">在问答中打开 ↗</a>':'')
  .replace('@@guide',web?'./guide/index.html':'./五专业上手卡.html')
  .replaceAll('@@studio',web?'./studio/index.html':'./专业工作室.html')
  .replace('@@edition',web?'网页版':'离线版 · 请保持文件夹完整')
  .replace('@@models',files.map(([name,short,label])=>`<a download="${name}.3dm" href="${web?'./examples/'+short:'./模型样例/'+name}.3dm">${label}</a>`).join(''));
 if(content.includes('@@'))throw Error('portal slots');
 const result=require('./navigation.cjs')(content,'home',web).replace(/\r\n?/g,'\n');
 if(webOnly){
   if(web) hosted=result;
   else require('./offline.cjs').refreshPortal(path.resolve(base,'../../public/campus-lab'),hosted,result);
 } else fs.writeFileSync(path.join(web?site:out,web?'index.html':'开始试用.html'),result);
}
if(webOnly)return;
console.log('Portals built with 4 sample files.');
require('./guide.cjs');
require('./offline.cjs')(site,out,files);
require('./lesson-pack.cjs')(site,files).catch(error=>{console.error(error);process.exitCode=1;});
