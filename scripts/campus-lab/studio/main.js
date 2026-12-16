import {$,esc,icon,button,tag,tableHTML,neat,number,need,fmt,valueOf,makeText,sendToClipboard,save,bound,safeFilename} from './base.js';
import {xlsx,docx,wordType,dataType,csv,zipFiles,raster} from './office.js';
import {editGrid,saveTemplate} from './sheet.js';
import {chem} from './chem.js';
import {pharm} from './pharm.js';
import {power} from './power.js';
import {space} from './space.js';
import {clinic} from './clinic.js';
import {pickTool} from './pick.js';
import {notices} from './legal.js';
const tracks=[
 {id:'chem',title:'化学与化工',compact:'化学',icon:'lab',tone:'#11695e',list:chem},
 {id:'pharm',title:'药学',compact:'药学',icon:'pill',tone:'#226b77',list:pharm},
 {id:'power',title:'电气工程',compact:'电气',icon:'bolt',tone:'#345e91',list:power},
 {id:'space',title:'建筑设计',compact:'建筑',icon:'room',tone:'#88502d',list:space},
 {id:'clinic',title:'临床医学',compact:'临床',icon:'clinic',tone:'#315e76',list:clinic}
];
const state=new Map(),visited=new Map();
const sourceLabel={sample:'课堂示例',adjusted:'示例已调整',entered:'手工填写',imported:'导入数据',restored:'恢复的记录'};
let def,session,track,result,dialogType='',localAct=null,closeCb=null,priorFocus=null,timer,toastHandle,tick=0,pickCallback=null;
const dialog=$('dialog'),label=(k,t)=>{$(k).textContent=String(t)};
const unique=a=>[...new Set(a)];
const asFields=()=>def.controls?.(session)||[];
const cols=()=>def.columns?.(session.p);
const ref=(s,txt)=>`<a target="_blank" rel="noopener noreferrer" href="${esc(s)}">${esc(txt)} ↗</a>`;
const prose=lines=>lines.filter(Boolean).map(s=>'<p>'+esc(s)+'</p>').join('');
const source=()=>sourceLabel[session.origin]||'课堂练习';
const boundary=()=>def.boundary||'课堂简化模型，具体假设和数据以老师的要求为准。';
const formatParam=(f)=>{
 const x=session.p[f.key];
 if(f.type==='toggle')return x?'已选择':'未选择';
 if(f.options)return f.options.find(o=>String(o[0])===String(x))?.[1]??'';
 return x+(f.unit?' '+f.unit:'');
};
function fresh(d){
 const a=d.initial();
 return {origin:'sample',rows:[],p:{},...a,originalRows:(a.rows||[]).map(r=>[...r]),guideStep:0,quizIndex:null};
}
function close(){
 const had=dialog.open;
 if(had)dialog.close();
 dialogType='';localAct=null;
 dialog.onchange=dialog.oninput=dialog.onpaste=null;
 const cb=closeCb;closeCb=null;cb?.();
 dialog.replaceChildren();dialog.className='';
 if(had&&priorFocus?.isConnected)priorFocus.focus({preventScroll:true});priorFocus=null;
}
function modal(name,title,body,cls='',onClose=null){
 if(!dialog.open)priorFocus=document.activeElement;
 if(closeCb&&dialogType!==name){const cb=closeCb;closeCb=null;cb()}
 dialogType=name;localAct=null;dialog.onchange=dialog.oninput=dialog.onpaste=null;
 closeCb=onClose;dialog.className=cls;
 dialog.innerHTML=`<div class="dlgTop"><h2 id="dlgTitle">${esc(title)}</h2>${button('close','','iconText','close','aria-label="关闭"')}</div><div id="dialogScroll">${body}</div><div class="toast" id="dialogNotice" role="status" hidden></div>`;
 if(!dialog.open)dialog.showModal();
 $('dialogScroll').scrollTop=0;
}
function notice(msg,error=false){
 clearTimeout(toastHandle);const el=dialog.open?$('dialogNotice'):$('message');
 el.classList.toggle('bad',error);el.textContent=String(msg||'').slice(0,302);el.hidden=false;
 toastHandle=setTimeout(()=>{el.textContent='';el.hidden=true},error?6500:3300)
}
function fail(e){notice(e?.message||'暂时没能完成，请再试一次。',true)}
function chooseFile(accept,cb){
 const p=$('picker');p.value='';p.accept=accept;
 pickCallback={cb,at:session,type:dialogType};p.click();
}
$('picker').onchange=async e=>{
 const ev=pickCallback;pickCallback=null;
 if(!ev||ev.at!==session||ev.type!==dialogType)return;
 const f=e.target.files?.[0];if(!f)return;
 try{await ev.cb(f)}catch(e){fail(e)}
};
const focusTo=key=>{
 const a=$(key);a?.scrollIntoView({behavior:'smooth',block:'center'});
 if(a){a.classList.remove('signal');void a.offsetWidth;a.classList.add('signal')}
};
const self=()=>({def,track,session,result,modal,close,notice,chooseFile,ask,exportMenu,update,focusTo,dialogIs:k=>dialogType===k,setHandler:fn=>localAct=fn,change:()=>{if(session.origin==='sample')session.origin='adjusted'},current:s=>s===session});
function tasks(){
 const first=!!def.columns;
 return (first?button('data','换成我的数据','outline','grid'):'')+button('ask','问 AI','quiet','ask')+button('export','保存结果','primary','down');
}
function navLink(d,t,n){
 const active=def===d;
 return `<a href="#${t.id}/${d.id}" class="navItem ${active?'active':''}" ${active?'aria-current="page"':''}><small>${String(n+1).padStart(2,'0')}</small><span>${esc(d.short||d.title)}</span>${active?icon('right'):''}</a>`;
}
function allTracks(){
 const plans=tracks.map(t=>`<section class="trackBlock"><div>${icon(t.icon)}<b>${t.title}</b></div><div class="trackLinks">${t.list.map(d=>`<a href="#${t.id}/${d.id}" class="${def===d?'active':''}">${esc(d.title)}</a>`).join('')}</div></section>`).join('');
 modal('subjects','今天学哪一门？',`<p class="hint">每个工具都有例题和操作提示。切换时保留本页的进度，刷新前先保存需要的结果。</p>${plans}<div class="links"><a href="../study/index.html" target="_blank" rel="noopener">整份课件研读 ↗</a><a href="../model/index.html" target="_blank" rel="noopener">犀牛模型台 ↗</a></div>`);
}
function renderRail(){
 $('subjectButton').innerHTML=icon(track.icon)+track.title+icon('drop');
 $('local').innerHTML=icon('lock')+'本机计算';
 $('help').innerHTML=icon('help')+'<span>怎么用</span>';
 $('topActions').innerHTML=tasks();$('mobileActions').innerHTML=tasks();
 let previous='';
 const nav=track.list.map((d,i)=>{
   const next=d.section||'实训项目';
   const h=previous!==next?'<h3>'+esc(next)+'</h3>':'';previous=next;
   return h+navLink(d,track,i);
 }).join('');
 $('rail').innerHTML=`<section class="navList">${nav}</section><section class="asideLinks">
 <h3>其他工具</h3>${track.id==='space'?'<a class="asideLink" href="../model/index.html" rel="noopener" target="_blank">'+icon('logo')+'犀牛模型台 ↗</a>':''}<a class="asideLink" href="../study/index.html" rel="noopener" target="_blank">${icon('book')}整份课件研读 ↗</a>
 ${button('subjects','切换专业','asideLink','swap')}
 <button class="asideLink" data-act="about">${icon('lock')}文件与隐私</button></section>`;
 $('lessonTabs').innerHTML=`<nav aria-label="本专业其他题目">${track.list.map((d,i)=>navLink(d,track,i)).join('')}</nav>`;
 const selected=$('lessonTabs').querySelector('.active');
 if(selected)$('lessonTabs').firstElementChild.scrollLeft=Math.max(0,selected.offsetLeft-30);
 $('intro').innerHTML=`<div class="kicker"><span>${esc(def.section||track.title)}</span><i></i><span id="sourceLabel"></span>${button('pickTool','我该选哪项？','linkLike pickLink','compass')}</div>
 <div class="titleLine"><h1>${esc(def.title)}</h1><button data-act="restore" class="quiet" aria-label="恢复本题示例">${icon('undo')}恢复示例</button></div>
 <p class="sub">${esc(def.intro)}</p>`;
 $('note').innerHTML=`<span>${esc(boundary())}</span><div>${button('help','操作与资料','linkLike')+button('about','文件与隐私','linkLike')}</div>`;
}
function drawGuide(){
 const guide=def.guide;const n=session.guideStep;
 if(n===-1){
   $('onboard').innerHTML=button('guide','再看跟练提示','linkLike','compass');return;
 }
 const [step,tip,target,action]=guide[n];
 $('onboard').innerHTML=`<div class="walk" aria-live="polite">
 <div class="marker">${icon('compass')}<span>跟练 ${n+1}/${guide.length}</span></div>
 <div class="instruction"><b>${esc(step)}</b><span>${esc(tip)}</span></div>
 <div class="walkBtns">${target?button('watch',action||'带我去','tagButton'):''}${n?button('prevTip','','iconText','back','aria-label="上一步"'):''}${button('nextTip',n<guide.length-1?'下一步':'完成','tight')}
 ${button('hideGuide','','iconText','close','aria-label="收起跟练"')}</div></div>`;
}
function showHelp(){
 modal('help','从这里开始',`<div class="actions helpPick">${button('pickTool','按手里的材料找工具','outline','compass')}</div><div class="helpTitle">${icon(track.icon)}<div><b>${esc(def.title)}</b><p>${esc(def.intro)}</p></div></div>
 ${def.guide.map(([a,b],i)=>`<div class="helpRow"><b>${i+1}</b><div><strong>${esc(a)}</strong><p>${esc(b)}</p></div></div>`).join('')}
 ${def.columns?`<h3>手里有老师的表格？</h3>${prose([def.inputHelp,'点「换成我的数据」→ 选择「从表格粘贴」或「打开文件」。核对哪一列是哪个量，看清单位，点「用这组数据计算」。填错的地方会指出行数。'])}<div class="actions">${button('data','打开数据表','outline','grid')+button('blankXlsx','下载填写模板','quiet','down')}</div>`:''}
 ${def.tutorial?'<h3>做题时要注意</h3>'+prose(def.tutorial):''}
 <p class="notice amber">${esc(boundary())}</p><h3>参考资料</h3><div class="refs">${(def.refs||[]).map(([s,t])=>ref(s,t)).join('')||'详见计算过程中的条件与公式。'}</div>
 <div class="dlgFoot">${button('about','隐私说明','quiet')+button('guide','开始一步步练习','primary','play')}</div>`);
}
function about(){
 modal('about','文件与隐私',`<h3>输入保留在当前页面</h3>${prose(['本工具在浏览器里运算。课程数据不会自动发给模型或上传到服务器。点参考资料会打开外站。离开或刷新前请保存要带走的内容。','请使用教学材料和已去除个人信息的数据。切勿输入真实病历、联系方式、证件、账号或密码。演示图表和简化模型只用于课堂练习。','需要进一步讲解时，点「问 AI」先预览文字。只有你主动复制或添加到对话后，才会离开当前工具。发送前请检查内容。','打开 Excel 时只读取表内值和已保存的公式结果，不执行表格程序。导出文件可能包含你输入的数据，请妥善保管。'])}
 <div class="dlgFoot">${button('notices','组件许可','outline','down')+button('close','知道了','primary')}</div>`)
}
function drawControls(){
 const fields=asFields(),p=session.p;
 const items=fields.map(f=>{
    const id='set-'+f.key,key='data-param="'+f.key+'"',hint=f.hint?`<small class="fieldHelp">${esc(f.hint)}</small>`:'';
    const title=`<label for="${id}">${esc(f.label)}</label>`;
    if(f.type==='toggle')return `<div class="field"><label class="option"><input type="checkbox" id="${id}" ${key} ${p[f.key]?'checked':''}>${esc(f.label)}</label>${hint}</div>`;
    if(f.type==='choice')return `<div class="field">${title}<select id="${id}" ${key}>${f.options.map(([x,name])=>`<option value="${esc(x)}" ${String(x)===String(p[f.key])?'selected':''}>${esc(name)}</option>`).join('')}</select>${hint}</div>`;
    const attrs=`min="${f.lo}" max="${f.hi}" step="${f.step}" value="${esc(p[f.key])}"`;
    return `<div class="field"><div class="spread">${title}<div class="number"><input type="number" inputmode="${f.lo<0?'text':'decimal'}" id="${id}" ${key} ${attrs} aria-label="${esc(f.label)}数值">${f.unit?'<span>'+esc(f.unit)+'</span>':''}</div></div>
     ${f.type==='slider'?`<input aria-label="${esc(f.label)}滑杆" type="range" ${attrs} data-range="${f.key}">`:''}${hint}</div>`;
 }).join('');
 const extra=def.panel?.(session,result)||'';
 const data=def.columns?`<div class="dataMini">
   <div class="spread"><b>${esc(def.dataLabel||'数据表')}</b><span>${session.rows.length} 组</span></div>
   <div class="miniGrid">${tableHTML(cols(),session.rows.slice(0,3))}</div>
   <button class="outline full" data-act="data">${icon('edit')}编辑、粘贴或导入</button>
   ${button('blankXlsx','下载填写模板','linkLike','down')}</div>`:'';
 $('controls').innerHTML=`<div class="panelTitle"><b>${icon('gear')}${esc(def.settings||'调整条件')}</b>${button('help','','iconText','help','aria-label="查看本题说明"')}</div>${extra}${data}<div class="fields">${items}</div><div id="controlTail"></div>`;
 $('controls').hidden=!(fields.length||extra||data);
 document.querySelector('.workspace').classList.toggle('fullview',$('controls').hidden);
}
function metrics(list){
 return `<div class="readings" style="--parts:${Math.min(4,list.length)}">${list.map(([label,v,unit,why])=>`<div class="measure"><div>${esc(label)}</div><strong>${esc(fmt(v,5))}</strong>${unit?'<small>'+esc(unit)+'</small>':''}${why?'<p>'+esc(why)+'</p>':''}</div>`).join('')}</div>`;
}
function drawQuiz(){
 const q=def.quiz;if(!q||!$('quizBlock'))return;
 const [question,choices,right,why]=q,idx=session.quizIndex;
 $('quizBlock').innerHTML=`<div class="sectionHeading"><b>${icon('light')}我学会了吗</b>${idx!==null?button('quizAgain','再答一次','linkLike','undo'):''}</div>
 <strong>${esc(question)}</strong><div class="answers">${choices.map((s,i)=>button('answer',String.fromCharCode(65+i)+'. '+s,i===idx?idx===right?'correct':'wrong':'answer','','data-i="'+i+'" aria-pressed="'+(idx===i)+'"')).join('')}</div>
 ${idx!==null?`<div class="notice ${idx===right?'':'amber'}" role="status">${idx===right?'答对了。':'再试一次。'}${esc(why)}</div>`:''}`;
}
function figures(){
 return [...document.querySelectorAll('#figure svg.chart,#figure svg.exportable,#explain svg.chart,#more svg.exportable')].slice(0,4).map(e=>new XMLSerializer().serializeToString(e));
}
function drawResult(){
 const r=result;
 $('figure').innerHTML=`<div class="panelTitle"><b>${icon(def.symbol||'chart')}${esc(r.title||def.title)}</b><span>${esc(r.hint||'')}</span></div><div class="graphic">${r.viz||''}</div>`;
 $('sceneActions').innerHTML=r.actions||'';
 $('readout').innerHTML=(r.metrics?.length?metrics(r.metrics):'')+
 (r.insight?`<p class="resultNote"><b>${icon('light')}怎么看</b><span>${esc(r.insight)}</span></p>`:'')+
 (r.warnings||[]).map(w=>`<p class="notice amber">${esc(w)}</p>`).join('');
 $('explain').innerHTML=`${r.after||''}
 ${r.steps?.length?`<details class="panel expand" id="math" ${session.openMath?'open':''}><summary>${icon('book')}${esc(def.explainTitle||'一步一步看过程')}<small>${r.steps.length} 步</small>${icon('drop')}</summary>
 <div class="breakdown">${r.steps.map(([a,b,c],i)=>`<div class="step"><i>${i+1}</i><div><strong>${esc(a)}</strong><div class="eq">${esc(b)}</div><p>${esc(c||'')}</p></div></div>`).join('')}</div></details>`:''}
 ${r.tables?.length?`<details id="rawTables" class="panel expand" ${session.openTables?'open':''}><summary>${icon('grid')}明细表<small>${r.tables.length} 张</small>${icon('drop')}</summary>
 <div class="tableBlock">${r.tables.map(t=>`<h3>${esc(t.name)}</h3>${tableHTML(t.head,t.rows)}`).join('')}</div></details>`:''}`;
 if($('math'))$('math').ontoggle=e=>{if(e.target.isConnected)session.openMath=e.target.open};
 if($('rawTables'))$('rawTables').ontoggle=e=>{if(e.target.isConnected)session.openTables=e.target.open};
 $('more').innerHTML=(r.more||'')+(def.quiz?'<section id="quizBlock" class="panel"></section>':'');
 drawQuiz();
}
function update(redraw=false){
 label('sourceLabel',source());
 let error;
 try{
   for(const f of asFields())if(f.type==='slider'||f.type==='number'){
      const n=session.p[f.key];need(Number.isFinite(n)&&n>=f.lo&&n<=f.hi,'「'+f.label+'」请填 '+f.lo+' 到 '+f.hi+' 之间的数字。');
      if(f.step===1)need(Number.isInteger(n),'「'+f.label+'」请输入整数。');
   }
   result=def.calc(session);
 }catch(e){result=null;error=e.message||'请检查参数和单位。'}
 if(redraw)drawControls();
 if(!result){
    $('figure').innerHTML=`<div class="errorBox" role="alert">${icon('edit')}<h2>请再看一下输入</h2><p>${esc(error)}</p>${def.columns?button('data','检查表格','outline','grid'):''}${button('restore','恢复示例','quiet','undo')}</div>`;
    for(const id of ['sceneActions','readout','explain','more','controlTail'])if($(id))$(id).innerHTML='';
 }else{
    drawResult();if($('controlTail'))$('controlTail').innerHTML=result.tail||'';
    def.mounted?.(self());
 }
 document.querySelectorAll('[data-act="export"],[data-act="ask"]').forEach(el=>el.disabled=!result);
}
function sheetData(){
 need(result,'请先检查数据和参数。');
 const context=track.title+' · '+def.title,params=asFields().map(f=>[f.label,formatParam(f)]);
 const inputs=def.columns?{name:'输入数据',head:cols(),rows:session.rows}:null;
 return {title:context,source:source()+'　·　校园工作台',params,result,figures:figures(),inputs,boundary:boundary()};
}
function bookData(s){
 const summary=[['来源',s.source],['题目',s.title],['说明',s.boundary],['理解',s.result.insight],...s.params,...s.result.metrics.map(([a,b,c,d])=>[a,valueOf(b,c)+(d?'　'+d:'')]),...(s.result.warnings||[]).map(w=>['注意',w])];
 const parts=[{name:'阅读说明',head:['项目','结果与条件'],rows:summary,widths:[27,76]}];
 if(s.inputs)parts.push(s.inputs);
 if(s.result.tables)parts.push(...s.result.tables);
 if(s.result.steps?.length)parts.push({name:'过程',head:['步骤','依据','说明'],rows:s.result.steps,widths:[24,47,55]});
 return parts;
}
const expRow=(id,title,sub,i,attrs='')=>`<button type="button" data-act="${id}" class="exportItem" ${attrs}>${icon(i)}<span><b>${esc(title)}</b><small>${esc(sub)}</small></span>${icon('right')}</button>`;
function exportMenu(){
 if(!result)return;
 const extras=def.files?.(session,result)||[];
 const arts=figures().length;
 modal('export','把这次的结果带走',`<p>${esc(def.title)}　${tag(source())}</p>
 ${['sample','adjusted'].includes(session.origin)?'<p class="notice amber">含教学示例，请勿当成个人实测记录提交。</p>':''}
 ${extras.map(([title,desc],i)=>expRow('artifact',title,desc,'down','data-i="'+i+'"')).join('')}
 ${expRow('word',def.wordLabel||'可编辑的 Word 记录','包括本次结果、计算过程和图示。长表只预览前 80 行。','file')}
 ${expRow('excel','Excel 明细表','保留数值、单位和本次说明，适合复查或重新作图。','grid')}
 ${arts?expRow('chartPng','高清插图 · PNG',arts+' 张图，适合放进报告或 PPT。','photo')+expRow('chartSvg','矢量图 · SVG','放大后可继续编辑。','chart'):''}
 ${def.columns?expRow('inputCsv','输入数据 · CSV','只包含本次读入的列和单位，可用来复算。','grid'):''}
 <div class="dlgFoot">${button('close','返回','quiet')+button('ask','准备提问','outline','ask')}</div>`);
}
let writing=false;
async function output(k,el){
 if(writing)return;
 const info=sheetData(),d=def,s=session,r=result;
 const label=safeFilename(d.title+'-'+source());
 writing=true;el.disabled=true;
 try{
   if(k==='word')save(label+'.docx',await docx(info),wordType);
   if(k==='excel')save(label+'.xlsx',await xlsx(bookData(info)),dataType);
   if(k==='inputCsv'&&info.inputs)save(label+'.csv','\uFEFF'+csv([info.inputs.head,...info.inputs.rows]),'text/csv;charset=utf-8');
   if(k==='chartSvg'||k==='chartPng'){
     const list=info.figures,raw=k==='chartSvg',type=raw?'image/svg+xml':'image/png';
     const assets={};
     for(const [i,t] of list.entries())assets[label+'-'+(i+1)+(raw?'.svg':'.png')]=raw?t:(await raster(t,3)).data;
     if(list.length>1)save(label+'-插图.zip',await zipFiles(assets),'application/zip');
     else save(Object.keys(assets)[0],Object.values(assets)[0],type);
   }
   if(k==='artifact'){
      const list=d.files?.(s,r)||[];const entry=list[Number(el.dataset.i)];
      need(entry,'找不到这份输出。');
      await entry[2](self());
   }
   notice('已生成，去浏览器的下载列表查看。')
 }finally{writing=false;el.disabled=false}
}
const chooseAtStart=location.hash.split('?')[0]==='#topics';
const draftCode=location.hash.match(/[?&]draft=([a-f0-9]{32})(?:&|$)/)?.[1];
let bus=null,awaitDraft=false;
if(draftCode&&/^https?:$/.test(location.protocol)){
 try{
   history.replaceState(null,'',location.pathname+location.search+location.hash.split('?')[0]);
   bus=new BroadcastChannel('campus.tutor.'+draftCode);
   bus.onmessage=e=>{
      if(e.origin!==location.origin||e.data!=='accepted'||!awaitDraft)return;
      awaitDraft=false;
      const button=dialog.querySelector('[data-act="sendDraft"]');if(button){button.textContent='已加到草稿';button.disabled=true;$('prompt').addEventListener('input',()=>{button.disabled=false;button.textContent='带到原对话草稿'},{once:true})}
      notice('已放进原对话的输入框。回到原标签页检查后再发送。');
   }
 }catch{}
}
function ask(promptValue){
 if(!result)return;
 const data=sheetData();
 let body=promptValue||def.prompt?.(session,result);
 if(!body){
   body=['我是大三学生，请先用通俗中文解释结果，再用本题数据带我复算关键步骤，指出单位、假设和可能的误差。保留课堂示例标记，不要替我编造实测结果。',
    data.source,boundary(),makeText(result,data.title),data.params.map(p=>p.join('　')).join('\n'),
    data.inputs?['输入数据　'+(session.rows.length>48?'只附前 48 行，无法据此复算全表。':''),csv([data.inputs.head,...session.rows.slice(0,48)])].join('\n'):''].filter(Boolean).join('\n\n');
 }
 const clipped=body.length>7600;
 modal('ask','请 AI 接着讲',`<p>先检查这段话，再复制到你自己的对话。发送后才会调用模型。</p>
 ${clipped?'<div class="notice amber">内容较长，只保留了开头。可以继续编辑。</div>':''}
 <label class="stack">准备好的提问<textarea id="prompt" rows="11" maxlength="8000"></textarea></label>
 <p class="hint">不要填写真实病历、姓名、口令和其他隐私。添加草稿时请保留原对话和登录状态。切换对话或超过两小时后，请改用复制。</p>
 <div class="dlgFoot">${button('copy','复制提问',bus?'outline':'primary','copy')+(bus?button('sendDraft','带到原对话草稿','primary','ask'):'')}</div>`);
 $('prompt').value=body.slice(0,7600);
}
async function sendDraft(){
 const txt=$('prompt').value.trim();need(txt&&txt.length<=8000,'请检查提问，最多 8,000 字。');
 need(bus,'请直接复制这段文字。');
 if(awaitDraft)return;
 const btn=dialog.querySelector('[data-act="sendDraft"]');
 if(btn)btn.disabled=true;
 awaitDraft=true;bus.postMessage({type:'draft',text:txt});
 setTimeout(()=>{if(awaitDraft&&dialogType==='ask')notice('暂时没连到原对话。请复制提问，回到聊天页粘贴。',true);if(awaitDraft&&btn)btn.disabled=false;awaitDraft=false},2600);
}
function handleTip(){
 const target=def.guide[session.guideStep]?.[2];
 if(target==='data')return editGrid(self());
 if(target==='export')return exportMenu();
 if(target==='ask')return ask();
 if(target==='math'||target==='rawTables'){
    const t=$(target);if(t)t.open=true;
 }
 const el=$(target);
 if(el)focusTo(target);
 else if(target?.startsWith('action:'))return handle(target.slice(7),document.createElement('button'));
 else notice('请先完成上面的输入步骤。');
}
function drawAll(){
 renderRail();drawGuide();update(true);
 document.title=def.title+' · '+track.title+' · 校园工作台';
}
function view(){
 const [a,b]=location.hash.slice(1).split('?')[0].split('/');
 const unit=tracks.find(t=>t.id===a)||tracks[0];
 const mode=unit.list.find(x=>x.id===b)||unit.list.find(x=>x.id===visited.get(unit.id))||unit.list[0];
 if(def===mode){if(dialog.open)close();return}
 if(def)def.leave?.(self());
 close();track=unit;def=mode;visited.set(track.id,def.id);
 const key=track.id+'/'+def.id;
 if(!state.has(key))state.set(key,fresh(def));
 session=state.get(key);tick++;result=null;
 document.body.dataset.subject=track.id;document.body.dataset.tool=def.id;
 document.documentElement.style.setProperty('--accent',track.tone);
 drawAll();window.scrollTo(0,0);
}
async function handle(k,el){
 if(k==='close')return close();
 if(k==='about')return about();
 if(k==='notices'){save('专业工具-组件许可.txt',notices,'text/plain;charset=utf-8');return}
 if(k==='help')return showHelp();
 if(k==='subjects')return allTracks();
 if(k==='pickTool')return pickTool(self());
 if(k==='selectCurrent'){close();session.guideStep=0;drawGuide();focusTo('onboard');return}
 if(k==='guide'){close();session.guideStep=0;drawGuide();focusTo('onboard');return}
 if(k==='nextTip'||k==='prevTip'||k==='hideGuide'){
    const n=session.guideStep+(k==='nextTip'?1:-1);
    session.guideStep=k==='hideGuide'||n>=def.guide.length?-1:Math.max(0,n);drawGuide();return
 }
 if(k==='watch')return handleTip();
 if(k==='restore'){
    modal('restore','重新开始这道题？',`<p>本题的输入和练习进度会被示例替换，其他工具不受影响。想保留结果可以先下载。</p><div class="dlgFoot">${button('close','继续当前练习','outline')+button('restoreYes','使用示例','primary','undo')}</div>`);return;
 }
 if(k==='restoreYes'){
    close();def.leave?.(self());state.set(track.id+'/'+def.id,session=fresh(def));drawAll();notice('已恢复初始示例。');return
 }
 if(k==='data'){close();return editGrid(self())}
 if(k==='blankXlsx'){await saveTemplate(def,session);notice('模板已下载。打开后删除示例行，保留标题。');return}
 if(k==='answer'||k==='quizAgain'){session.quizIndex=k==='answer'?+el.dataset.i:null;drawQuiz();return}
 if(k==='ask')return ask();
 if(k==='copy'){if(await sendToClipboard($('prompt').value))notice('已复制。回到对话框粘贴即可。');else{$('prompt').select();notice('请按 Ctrl + C 或长按文字复制。')}return}
 if(k==='sendDraft')return sendDraft();
 if(k==='export')return exportMenu();
 if(['word','excel','chartPng','chartSvg','inputCsv','artifact'].includes(k))return output(k,el);
 if(dialog.open&&localAct)return localAct(k,el);
 if(def?.action)return def.action(k,el,self());
}
function patchInput(el,type){
 const key=el.dataset.param||el.dataset.range;
 if(!key||!session)return;
 const f=asFields().find(o=>o.key===key);if(!f)return;
 if(type==='input'&&['toggle','choice'].includes(f.type))return;
 const val=f.type==='toggle'?el.checked:f.type==='choice'?el.value:number(el.value);
 if(type==='change'&&el.type==='range'&&session.p[key]===val)return;
 if(type==='input'&&Number.isNaN(val)&&el.type==='number')return;
 if(session.p[key]===val)return;
 session.p[key]=val;self().change();
 if(el.type==='range')$('set-'+key).value=val;
 else if(f.type==='slider'&&Number.isFinite(val))$('controls').querySelector('[data-range="'+key+'"]').value=val;
 const reset=def.changed?.(key,self());
 update(!!reset||f.type==='choice'||f.type==='toggle');
}
$('controls').addEventListener('input',e=>patchInput(e.target,'input'));
$('controls').addEventListener('change',e=>patchInput(e.target,'change'));
dialog.addEventListener('cancel',e=>{e.preventDefault();close()});
document.addEventListener('click',e=>{
 if(e.target===dialog){close();return}
 const link=e.target.closest('a');if(link?.closest('#dialog')&&link.hash===location.hash)close();
 const b=e.target.closest('[data-act]');if(b&&!b.disabled)handle(b.dataset.act,b).catch(fail)
});
window.addEventListener('hashchange',view);
window.addEventListener('pagehide',()=>{def?.leave?.(self());bus?.close();bus=null});
window.addEventListener('pageshow',e=>{if(e.persisted&&def)update(true)});
$('shell').hidden=false;view();$('startup').remove();if(chooseAtStart)allTracks();
