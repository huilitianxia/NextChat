import {fromChat,previewQuestion} from '../engine/host.js';
import {build,options,canonical,specs,met,finishes} from './design.js';
import {viewer} from './view.js';
import {asset,save,esc,el as $} from '../engine/box.js';
import {call} from './bridge.js';
const paths={
 plus:'M12 4v16M4 12h16',minus:'M4 12h16',
 down:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
 open:'M3 17V5h7l2 3h9v3M3 19l3-8h16l-3 8z',
 help:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M9 9a3 3 0 0 1 6 0c0 2-3 2.2-3 4m0 3.2v.4',
 fit:'M3 9V4h6m6 0h6v5M3 15v5h6m6 0h6v-5M7 12h10m-5-4v8',
 size:'M4 6h16M4 4v4m16-4v4M3 12h18v7H3zM7 12v3m5-3v2m5-2v3',
 box:'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10m0-20v4M3 17l4-2.3m14 2.3-4-2.3',
 grid:'M4 4h16v16H4zM4 9h16M4 15h16M9 4v16m6-16v16',
 spin:'M3 15c-2-4 2-7 9-7 5 0 10 2 10 5 0 4-6 6-11 6H6l3-3m-3 3 3 3M11 4l4-3m-4 3 3 4',
 reset:'M4 5v5h5M4.4 10a8 8 0 1 1 1 7',undo:'M9 6l-5 5 5 5m-5-5h11c4 0 5 2 5 7',
 lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
 close:'M6 6l12 12M18 6 6 18',eye:'M2 12Q12-3 22 12 12 27 2 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',hide:'M3 3l18 18M2 12q3-5 5-5M2 12q7 9 14 5M10 6q6-1 12 6l-3 4'
};
const icon=k=>`<svg class="ic" aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[k]}"/></svg>`;
document.querySelectorAll('[data-i]').forEach(e=>e.outerHTML=icon(e.dataset.i));
document.querySelectorAll('button[title]').forEach(e=>e.setAttribute('aria-label',e.title));
const unit=u=>({Millimeters:'毫米',Centimeters:'厘米',Meters:'米',Inches:'英寸',Feet:'英尺',Yards:'码',Kilometers:'千米',None:'未指定'}[u]||u);
const text=(k,v)=>{$(k).textContent=String(v)};
const cmd=(k,v,cls='outline')=>`<button data-act="${k}" class="${cls}">${esc(v)}</button>`;
const on=(el,val)=>{el.classList.toggle('on',!!val);el.setAttribute('aria-pressed',!!val)};
const preset=x=>JSON.stringify(canonical(x));
const matched=d=>options.findIndex(o=>preset(o)===preset(d));
const limits=(v,min,max)=>Math.max(min,Math.min(max,v));
const init=canonical(options[0]);
let current=build(init),source=null,fileName='',baseline=init,extLayers=[],history=[],tab='form',busy=false,hidden=new Set(),last=null,blink,guard=null,downloaded=null,selected=0;
const external=()=>current.kind==='external';
function toast(note,error=false){
 clearTimeout(blink);const el=$('feedback');el.hidden=false;el.classList.toggle('error',error);el.textContent=note;
 blink=setTimeout(()=>{el.hidden=true},error?6800:3900);
}
function waiting(t){
 busy=!!t;$('busy3').hidden=!busy;text('state',t||'');$('app').setAttribute('aria-busy',String(busy));
 for(const el of [document.querySelector('main'),document.querySelector('header')])el.inert=busy;
}
function show(title,contents){
 const d=$('modal3');d.innerHTML=`<div class="dialogTitle"><h2>${esc(title)}</h2><button data-act="close" aria-label="关闭">${icon('close')}</button></div>`+contents;
 if(!d.open)d.showModal();d.scrollTop=0;
}
function dismiss(){$('modal3').close();guard=null}
function safeError(e){$('feedback').hidden=true;show('这次没有完成',`<p>${esc(e.message||'请重试。')}</p><p>当前模型仍在这里，原文件保持不变。</p><div class="btns">${cmd('close','知道了','primary')}</div>`)}
$('modal3').addEventListener('click',e=>{if(e.target===$('modal3'))dismiss()});
$('modal3').addEventListener('cancel',e=>{e.preventDefault();dismiss()});
const display=viewer({container:$('stage3'),canvas:$('surface'),labels:$('dimensions'),compass:$('compass'),notify:toast,onMove:(v,s)=>{
 document.querySelectorAll('#views button').forEach(b=>on(b,b.dataset.view===v));on(document.querySelector('[data-view=spin]'),s)
}});
function sampleCard(d,id){
 let paths='';
 const w=[69,54,78][id],base=[6,11,2][id];
 for(let j=0;j<=17;j++){
     const t=j/17,x=base+w*t,y=14-d.wave/340*(.5+.5*Math.cos(Math.PI*2*(1.07*t-.112))),z=10-d.wave/340*(.5+.5*Math.cos(Math.PI*2*(1.07*t+.13)));
     paths+=`M${x} ${y}l8 ${z-y}`;
     if([1,6,11,16].includes(j))paths+=`M${x+.8} ${y+.4}V24M${x+7} ${z+1}V20`;
 }
 const graphic=`<svg viewBox="0 0 90 28" aria-hidden="true"><path d="M${base-1} 24h${w+1}l8-4H${base+8}z" fill="#dadacf" stroke="#88958a" stroke-width=".8"/><path d="${paths}" fill="none" stroke="${finishes[d.finish].roof}" stroke-width="1.3"/></svg>`;
 return `<button data-sample="${id}" aria-label="${d.title}方案">${graphic}${d.title}</button>`;
}
$('samples').innerHTML=options.map(sampleCard).join('');
$('sliders').innerHTML=specs.map(([k,title,a,b,step,u])=>{
  const f=u==='m'?1000:1;
  return `<div class="set"><label for="slide-${k}">${title}</label><span class="number"><input type="number" title="输入${title}" min="${a/f}" max="${b/f}" step="${step/f}" id="num-${k}" inputmode="${u==='m'?'decimal':'numeric'}" aria-label="${title}数值，${u}">${u}</span><input type="range" id="slide-${k}" min="${a}" max="${b}" step="${step}"></div>`;
}).join('');
$('finish').innerHTML=finishes.map((d,i)=>`<button style="--color:${d.roof}" data-paint="${i}" title="${d.title}" aria-label="${d.title}"></button>`).join('');
const activeParams=()=>external()?JSON.stringify(extLayers):preset(current.d);
const beforeState=()=>external()?JSON.stringify(current.layers.map(({id,name,color})=>({id,name,color}))):preset(baseline);
function unsaved(){return activeParams()!==(downloaded||beforeState())}
function stash(){
 $('feedback').hidden=true;const s=activeParams();
 if(history.at(-1)!==s){history.push(s);if(history.length>60)history.shift()}
 $('undo').disabled=false;
}
function updateUI(){
 const ext=external(),changed=unsaved(),ready=!ext||(ext&&!current.why&&activeParams()!==beforeState());
 $('new').hidden=!fileName; $('undo').disabled=!history.length;$('reset').disabled=activeParams()===beforeState()&&!hidden.size;
 $('out').disabled=!ready;$('out').title=ready?'保存并回读校验':(current.why||'在图层页修改图层后，可以另存副本。');
 $('out').querySelector('b').textContent=ext?'另存':'导出';
 $('out').setAttribute('aria-label',ext?'另存图层副本':'导出 3DM');
 text('formTab',ext?'文件信息':'设计参数');text('lc',current.layers.length);
 $('showAll').hidden=!hidden.size; text('fileLabel',(fileName||'参数化方案')+(changed?'  ·  已修改':''));$('fileLabel').title=fileName;
 text('safe',display.flat?'本机简化视图 · 文件不上传':ext?'原文件保留在本机':'文件在本机处理，导出时自动回读');
 const number=ext?current.count:current.items.length,metric=ext?' 个对象':' 个实体';
 text('entity',number+metric+'　·　'+current.layers.length+' 个图层　·　'+(ext?unit(current.unit):'毫米'));
 text('legend',hidden.size?'已隐藏 '+hidden.size+' 层，仅影响预览':display.flat?'简化视图 · 拖动旋转，滚轮缩放':ext?'几何预览 · 请在文件信息中查看显示范围':'拖动旋转，滚轮缩放，右键平移');
 if(ext)return;
 const d=current.d;selected=matched(d);
 for(const [k,,min,max,step,u] of specs){
    const slide=$('slide-'+k),input=$('num-'+k);slide.value=d[k];
    slide.style.setProperty('--fraction',((d[k]-min)/(max-min)*100)+'%');
    slide.setAttribute('aria-valuetext',u==='m'?met(d[k])+' 米':d[k]+' 片');
    if(document.activeElement!==input)input.value=u==='m'?met(d[k]):d[k];
 }
 text('stamp',changed?'已调整':fileName?'回读成功':selected>=0?options[selected].title:'自定义');$('stamp').classList.toggle('edited',changed);
 text('area',(d.width*d.length/1e6).toFixed(1));$('seat').checked=d.seat;
 document.querySelectorAll('[data-sample]').forEach(b=>on(b,+b.dataset.sample===selected));
 document.querySelectorAll('[data-paint]').forEach(b=>on(b,+b.dataset.paint===d.finish));
 text('tips',fileName?'已按文件参数还原。另存会重新生成廊架，不保留额外批注、视图和对象编号。':'格栅中心距约 '+Math.round(current.pitch)+' mm。调整任一参数即可预览。仅作方案讨论，未做结构验算。');
}
function updateView(fresh=false,layers=false){
 const tints=external()?Object.fromEntries(extLayers.map(l=>[l.id,l.color])):{};
 display.update(current,{hidden,tints,fresh,layers});updateUI();
}
function tabs(page='form'){
 tab=page;on($('formTab'),tab==='form');on($('layerTab'),tab==='layers');
 $('form').hidden=page!=='form'||external();$('external').hidden=!external()||page!=='form';
 $('layers').hidden=tab!=='layers';if(tab==='layers')layerList();if(page==='form'&&external())profile();
 $('pane3').scrollTop=0;
}
function edit(v,remember=true){
 if(busy||external())return;
 const d=canonical({...current.d,...v});if(preset(d)===activeParams())return;
 if(remember)stash();current=build(d);hidden=new Set([...hidden].filter(k=>k<current.layers.length));
 updateView();if(tab==='layers')layerList();
}
for(const [k,label,min,max,step,u] of specs){
 const slide=$('slide-'+k),num=$('num-'+k);
 let moving=false;
 slide.addEventListener('input',()=>{edit({[k]:+slide.value},!moving);moving=true});
 slide.addEventListener('change',()=>moving=false);slide.addEventListener('blur',()=>moving=false);
 const fmt=x=>u==='m'?met(x):x;
 num.addEventListener('keydown',e=>{if(e.key==='Enter')num.blur()});
 num.addEventListener('change',()=>{
   let n=num.valueAsNumber*(u==='m'?1000:1);
   if(!Number.isFinite(n))n=current.d[k];
   const val=limits(min+Math.round((n-min)/step)*step,min,max);
   if(Math.abs(n-val)>.001)toast(label+'已吸附到可调范围内的 '+fmt(val)+' '+u);
   edit({[k]:val});num.value=fmt(val)
 });
}
$('seat').onchange=()=>edit({seat:$('seat').checked});
function restore(serial){
 const info=JSON.parse(serial);
 if(external())extLayers=info;else current=build(info);
 hidden=new Set();updateView(false,false);if(tab==='layers')layerList();if(external()&&tab==='form')profile();
}
function profile(){
 const q=current,b=q.bbox;
 const item=(label,v)=>`<div class="pair"><span>${label}</span><strong>${esc(v)}</strong></div>`;
 const kinds={Brep:'边界表示',Mesh:'网格',Curve:'曲线',Point:'点',Extrusion:'挤出物',PointSet:'点云',TextDot:'注释点',InstanceReference:'块实例',Surface:'曲面',Annotation:'标注'};
 const types=Object.keys(q.types).map(k=>(kinds[k]||k)+' '+q.types[k]).join(' · ');
 const fmt=v=>v.toLocaleString('zh-CN',{maximumFractionDigits:3});
 $('external').innerHTML=`<span class="chip">外部模型 · 3DM ${esc(q.archive/10)}</span>
 <h2>${esc(fileName)}</h2>
 ${item('模型单位',unit(q.unit))}${item('几何对象',q.count+' 个')+item('对象类型',types)}
 ${item('闭合 Brep',q.solid+' 个')+item('显示范围 XYZ',b.max.map((v,i)=>fmt(v-b.min[i])).join(' × '))}
 <p class="explain">显示已有网格和可确认的长方体，曲线分段预览。${q.wire||0} 件显示边线，${q.approx||0} 件仅显示外框，${q.lost||0} 件未显示。请在 Rhino 中查看原始曲面和材质。</p>
 <p class="explain ${q.why?'alert':''}">${esc(q.why||'可在图层页改名称、颜色并另存副本。写入后会核对单位、图层、对象编号和几何。建议在 Rhino 里再检查材质与文档设置。')}</p>
 <div class="btns">${cmd('home','新建廊架')+cmd('layers',q.why?'查看图层':'编辑图层','primary')}</div>`;
}
function layerList(){
 const ext=external(),can=ext&&!current.why;
 const tip=can?'点色块改颜色，点名称可重命名。单独指定过对象颜色的物体在 Rhino 里可能不随图层变色。':ext?'这个模型只开放预览。':'台基、柱、檐梁、格栅与木座面分层保存。';
 const rows=current.layers.map((layer,i)=>{
   const l=ext?extLayers[i]:layer,visible=!hidden.has(l.id),name=esc(l.name);
   const actions=can?`<input type="color" value="${l.color}" data-color="${i}" aria-label="图层 ${i+1} 的颜色"><input value="${name}" class="name" data-layername="${i}" maxlength="72" aria-label="图层 ${i+1} 的名称" spellcheck="false">`:`<span class="swatch" style="background:${l.color}"></span><span class="name">${name}</span>`;
   return `<div class="row ${visible?'shown':''}"><button title="${visible?'隐藏':'显示'}这一层" aria-label="${visible?'隐藏':'显示'}图层 ${i+1}" data-hide="${i}" aria-pressed="${visible}">${icon(visible?'eye':'hide')}</button>${actions}<small>${layer.count} 件</small></div>`;
 }).join('');
 $('layers').innerHTML=`<div class="layerHead">模型图层${cmd('visible','全部显示')}</div><p class="explain">${tip}显隐只用于预览，导出仍包含所有图层。</p>${rows}<div class="btns">${cmd('form',ext?'文件信息':'回到设计')}</div>`;
}
$('layers').addEventListener('change',e=>{
 const b=e.target;if(!external()||current.why||busy)return;
 const isColor=b.hasAttribute('data-color'),k=isColor?'color':'name',i=Number(isColor?b.dataset.color:b.dataset.layername),val=b.value.trim();
 if(!extLayers[i]||extLayers[i][k]===val)return;
 stash();extLayers[i][k]=val;b.value=val;
 if(isColor)updateView(false,true);else updateUI();
});
$('layers').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT')e.target.blur()});
function help(){
 show('怎样和 Rhino 往返',`<h3>先试一次参数建模</h3><p>拖动格栅数量或高度，点「导出」。网页会生成 Rhino 7 格式的闭合 Brep 实体，单位为毫米。保存后把文件拖回本页，参数就能继续调。</p>
 <h3>导入自己画的 3DM</h3><p>可查看图层、对象类型和范围。简单模型可以改图层名与颜色，另存前会回读几何。复杂文件只读或拒绝导入。建议先把要测试的部分另存为独立文件。导入上限 48 MB，图层修改上限 18 MB。</p>
 <h3>保留原稿</h3><p>本页只读你主动选择的文件。模型和更改留在当前页面，不自动上传或保存。廊架用参数重建，附加数据不会一并重建。外部文件另存也不能保证第三方插件、材质和显示设置完整，请保留原件。</p>
 <h3>视图操作</h3><p>单指或鼠标左键旋转，双指或滚轮缩放，右键平移。尺寸显示廊架名义长宽和最高点，外部模型显示预览边界。关闭「地面」可从下方查看。${display.flat?'当前设备使用简化绘图。':''}</p>
 <p>模型仅作设计示意，未做结构验算。几何由 McNeel rhino3dm 处理，三维视图使用 Three.js。无需连接桌面 Rhino，不运行 Grasshopper。</p><div class="btns">${cmd('notices','组件许可')+cmd('close','开始试用','primary')}</div>`)
}
function ensure(then,force=false){
 if(!force&&!unsaved())return then();
 guard=then;show('切换模型？',`<p>当前更改还没有导出，切换后不会保留。可以先返回页面保存一份 3DM。</p><div class="btns">${cmd('close','留在这里')+cmd('proceed','继续切换','primary')}</div>`);
}
function home(){
 fileName='';source=null;baseline=canonical(options[0]);current=build(baseline);extLayers=[];downloaded=null;history=[];hidden=new Set();
 updateView(true);tabs('form');toast('已打开默认廊架');
}
async function loadModel(file){
 if(!file||busy)return;
 if(!file.name.toLowerCase().endsWith('.3dm'))throw Error('请选择 .3dm 文件。');
 if(!file.size||file.size>48*1024*1024)throw Error('请选择非空且不超过 48 MB 的 .3dm 文件。');
 waiting('正在本机读取模型和图层…');
 try{
    const original=new Uint8Array(await file.arrayBuffer());
    const {info}=await call('inspect',{source:original});
    const design=info.kind==='design';
    const doc=design?build(info.d):info;
    current=doc;baseline=design?canonical(info.d):null;history=[];hidden=new Set(design?[]:info.layers.filter(l=>!l.shown).map(l=>l.id));downloaded=null;
    fileName=file.name;source=design?null:original;
    extLayers=design?[]:info.layers.map(({id,name,color})=>({id,name,color}));
    updateView(true);tabs('form');
    toast(design?'廊架参数已还原，核对了 '+info.solids+' 个实体':'读到 '+info.count+' 个对象。'+(info.why?'本次为只读预览。':'可以调整图层。'));
 }finally{waiting('')}
}
const tryOpen=file=>{if(file&&!busy)ensure(()=>loadModel(file).catch(safeError))};
$('file3').onchange=()=>tryOpen($('file3').files[0]);
async function write(){
 if(busy)return;
 const ext=external(),marker=activeParams();if(ext&&(current.why||marker===beforeState()))return;
 waiting(ext?'正在核对原文件与图层副本…':'建立闭合实体，回读检查顶点与图层…');
 try{
   const res=await call(ext?'revise':'make',ext?{source,changes:extLayers}:{params:current.d});
   const name=ext?fileName.slice(0,-4).slice(0,74)+'-图层副本.3dm':'波形廊架-'+met(current.d.length)+'m-'+current.d.count+'片.3dm';
   save(name,res.bin,'application/octet-stream');downloaded=marker;updateUI();
   const msg=ext?'核对了 '+res.info.verified+' 个对象的几何和编号。':'闭合实体 '+res.info.solids+' 个，核对了 '+res.info.checkedVertices+' 个顶点。';
   toast('已回读，'+msg+'请查看下载列表。');
 }finally{waiting('')}
}
async function run(k){
 if(busy)return;
 switch(k){
    case 'open':$('file3').value='';$('file3').click();break;
    case 'form':case 'layers':tabs(k);break;
    case 'visible':hidden.clear();updateView(false,true);if(tab==='layers')layerList();break;
    case 'undo':if(history.length)restore(history.pop());break;
    case 'reset':if(activeParams()!==beforeState())stash();restore(beforeState());break;
    case 'home':ensure(home);break;
    case 'proceed':{const fn=guard;dismiss();if(fn)await fn();break}
    case 'help':help();break;
    case 'notices':save('犀牛模型台-组件许可.txt',await asset('notices'),'text/plain;charset=utf-8');break;
    case 'close':dismiss();break;
    case 'out':await write();break;
 }
}
function handleView(v){
 const active=display.perform(v);
 if(active&&v in active)on(document.querySelector('[data-view="'+v+'"]'),active[v]);
}
document.addEventListener('click',ev=>{
 const b=ev.target.closest('button');if(!b||b.disabled||busy)return;
 const t=b.dataset;
 if(t.act)run(t.act).catch(safeError);
 if(t.view)handleView(t.view);
 if('sample' in t){edit(options[+t.sample]);display.perform('reset')}
 if('paint' in t)edit({finish:+t.paint});
 if('hide' in t){
     const id=current.layers[+t.hide].id;
     if(hidden.has(id))hidden.delete(id);else hidden.add(id);
     updateView(false,true);layerList();
     $('layers').querySelector('[data-hide="'+t.hide+'"]').focus({preventScroll:true});
 }
});
$('surface').addEventListener('keydown',e=>{
 const v={ArrowUp:'top',ArrowLeft:'front',ArrowRight:'end',ArrowDown:'iso','+':'closer','=':'closer','-':'away',Home:'reset'}[e.key];
 if(v){e.preventDefault();handleView(v)}
});
document.addEventListener('keydown',e=>{
 if((e.ctrlKey||e.metaKey)&&e.key==='z'&&!busy&&e.target.tagName!=='INPUT'&&!$('modal3').open){e.preventDefault();run('undo')}
});
for(const k of ['drop','dragenter','dragover','dragleave'])window.addEventListener(k,e=>{
 e.preventDefault();
 if(k==='dragleave'){$('drag3').hidden=true;return}
 if(busy||$('modal3').open)return;
 if(k==='drop'){
    $('drag3').hidden=true;
    if(e.dataTransfer.files.length===1)tryOpen(e.dataTransfer.files[0]);else toast('一次打开一份 .3dm 文件。',true)
 }else if(e.dataTransfer?.types?.includes('Files'))$('drag3').hidden=false;
});
updateView(true);tabs('form');

fromChat(({ask,file})=>{
 if(busy||$('modal3').open)return false;
 if(file instanceof File && /\.3dm$/i.test(file.name)){
   tryOpen(file);
   return true;
 }
 if(!ask)return false;
 const d=current.d;
 const details=external()
  ? ['这是一份外部 3DM 的概况。','文档单位　'+unit(current.unit),'对象数　'+current.count,'图层数　'+current.layers.length,'隐藏图层数　'+hidden.size]
  : ['课堂练习 · 波形廊架',...specs.map(([k,label,,,,u])=>label+'　'+(u==='m'?met(d[k])+' 米':d[k]+' 片')),
     '格栅中心距约 '+Math.round(current.pitch)+' 毫米','配色　'+finishes[d.finish].title,'座椅　'+(d.seat?'有':'无')];
 return previewQuestion(external()?'引用模型概况':'引用廊架参数',
  [external()?'请根据概况帮我列一份导入 Rhino 后的核对清单，只讨论已知内容。':'请根据这些参数解释空间尺度和遮阳的关系，建议我先改哪一项来对比效果。只用于课堂方案讨论，不作结构验算。',...details].join('\n'),
  '只引用下方的文字，不包含 3DM、文件名、图层名称或几何数据。');
});
