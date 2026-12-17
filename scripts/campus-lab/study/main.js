import {el as $,esc,save,safeBase,asset,pauseFor,sendToClipboard} from '../engine/box.js';
import {openPDF,release,blank,clean,compressPage} from '../engine/pdf.js';
import {reader} from '../engine/ocr.js';
import {openPresentation} from '../engine/slides.js';
import {courseFormat,presentInfo,lectureDetails} from './slide-info.js';
import {outline,stateLabel,range,metaSummary,places,slice,clamp,listRanges,quiz,protect,plain} from '../engine/notes.js';
import {reviewGuide,shortTitle,tagline,safeBrief,formulaBrief} from '../engine/revise.js';
import {guideWord,packets,studyTypes,rawText,markdown,word,wordType,zipped} from '../engine/share.js';
import {memoKey,encodeMemo,validateMemo,saveMemo,readMemo,eraseMemo,clearAll} from '../engine/cache.js';
import {fromChat,previewQuestion} from '../engine/host.js';
import {receiveFromChat} from './receive.js';
import {paint,icon} from './icons.js';
import {openCorrection,correction} from './correct.js';
import {endPreparation,lessonCards,lessonPicture,lessonTable} from './practice.js';
paint();
let live=null,run=0,busy=false,dialogMode='',timer=null,sourceTick=0,zoomTick=0,lastControl=null,deck=[],card=0,reveal=false,focus='',plan=0,pickBatch=0,rememberedRead=null;
const text=(id,v)=>{if($(id).textContent!==String(v))$(id).textContent=v};
const fmt=v=>new Intl.NumberFormat('zh-CN').format(v);
const current=()=>live?.pages[live.at-1];
const atEntry=()=>live.book.entries.find(e=>e.p.n===live.at);
const phone=()=>matchMedia('(max-width:770px)').matches;
const title=()=>safeBase(live.pdf.name);
const hot=(k,s,c='outline',i='',more='')=>`<button class="${c}" data-do="${k}" ${more}>${i?icon(i):''}${esc(s)}</button>`;
const row=(k,i,name,hint,disabled=false)=>`<button class="exportRow" data-do="${k}" ${disabled?'disabled':''}>${icon(i)}<span><b>${esc(name)}</b><small>${esc(hint)}</small></span>${icon('right')}</button>`;
const flash=(v,fail=false)=>{
  clearTimeout(timer);
  const id=$('dialog').open?'dialogMessage':'toast';
  if(!$(id))return;
  $(id).classList.toggle('error',fail&&id==='dialogMessage');text(id,v);
  if(!fail)timer=setTimeout(()=>{if($(id)?.textContent===v)text(id,'')},3000);
  else if(id==='toast')timer=setTimeout(()=>text(id,''),6500);
};
const start=document.querySelector('.start');
const normalStart=[start.querySelector('h1').innerHTML,start.querySelector('.lead').textContent];
function goalCards(cards){
 if(!cards){start.querySelector('h1').innerHTML=normalStart[0];start.querySelector('.lead').textContent=normalStart[1];return}
 start.querySelector('h1').innerHTML='从课件出发，<br>做一组<em>自测题</em>。';
 start.querySelector('.lead').textContent='先打开 PDF 或 PPTX，再点「自测」或「翻卡自测」。选几页，或填老师划的关键词，就能带走离线练习。';
}
goalCards(location.hash==='#cards');
const loading=(msg='')=>{busy=!!msg;$('mask').hidden=!busy;if(busy)text('loading',msg)};
function close(){
 endPreparation();
 if($('proofPage'))release($('proofPage'));
 if(!$('dialog').open)return;
 if(dialogMode==='replace')rememberedRead=null;
 if($('large'))release($('large'));
 ++zoomTick;dialogMode='';$('dialog').close();$('dialogBody').replaceChildren();$('dialog').className='';
 if(lastControl?.isConnected)lastControl.focus({preventScroll:true});lastControl=null;
}
function modal(mode,name,body,wide=false){
 endPreparation();
 if($('proofPage'))release($('proofPage'));
 const d=$('dialog');if(!d.open)lastControl=document.activeElement;
 if($('large'))release($('large'));
 dialogMode=mode;d.className=wide?'enlarge':'';
 $('dialogBody').innerHTML=`<div class="dialogTop"><h2 id="dialogTitle">${esc(name)}</h2>${hot('close','','mini','close','aria-label="关闭"')}</div><div class="dialogContent">${body}</div><p class="dialogMessage" role="status" id="dialogMessage"></p>`;
 d.setAttribute('aria-labelledby','dialogTitle');
 if(!d.open)d.showModal();
 d.querySelector('.dialogContent').scrollTop=0;
}
$('dialog').addEventListener('cancel',e=>{e.preventDefault();if(!busy)back()});
$('dialog').addEventListener('click',e=>{if(e.target===$('dialog')&&!busy)back()});
function back(){
 if(dialogMode==='resume'){leave(true);return}
 close();
}
function help(){
 modal('help','怎样用一整份课件复习',`
 <h3>打开一次，按页读完</h3><p>选 PDF、PPTX，或用 52 页自编样例先试试。每页先检查文字层，只有文字缺失、乱码或带大图且正文很少时才在本机识别图片。没有调用付费模型。</p>
 <h3>研读幻灯片</h3><p>PPTX 按幻灯片顺序读取正文和表格。讲者备注可单独查看，默认不带入提纲。讲义预览不播放动画，遇到复杂公式或图表请核对原件。</p>
 <h3>核对原件</h3><p>点提纲中的要点会定位到原页。用「待核对」优先检查读失败的页、公式和图表。扫描件的识别不等于逐字准确。可以旋转后重识别，也可以直接校订文字。</p>
 <h3>复习或导出</h3><p>点「考前速览」可先按章节选读，优先回顾自己标过的重点和自测没记住的内容。每页的短句来自原文摘录。目录优先用 PDF 书签，其次找章标题，找不到就按连续页分组。自测先回忆再看原文。需要更深入的归纳时，下载带完整文字的任务文件，或按批次交给自己的 GPT。</p>
 <h3>拿一页或一章去练习</h3><p>在「原页」下方点「拿这页练习」，框出曲线图、数字表或教学插图。点「翻卡自测 → 做成工作室复习卡」按页码选题，或点「老师划了几个词」把原句做成填空，直接下载离线自测网页。从问答进入时，直接在工作台切换。单独打开网页版会新开练习页。离线时可以先保存选图或卡片文件。</p>
 <h3>关掉页面前</h3><p>手机切到后台可能暂停。在本机保存进度或导出进度文件，下次重新选择同一份课件。建议始终保留原文件。</p><div class="btns">${hot('privacy','本机记录')+hot('close','知道了','primary')}</div>`);
}
function privacy(){
 modal('privacy','本机记录与隐私',`<p>PDF、PPTX 和扫描页只在这个浏览器里处理。网页版本会向本站取得识别组件，不会自动上传页面、文本或笔记。离线单文件已内置组件。</p>
 <p>默认仅保留本次打开期间的数据。勾选保留进度后，识别文字、校订结果、页码、重点标记和自测进度写入本机浏览器。用原文件的 SHA-256 匹配，不保存课件本体。共享设备上建议关闭。浏览器清理后进度可能丢失。</p>
 <p>导出和复制时请自行核对隐私内容。文字中常见密钥格式会在发给模型的材料中遮挡，但图片和进度文件不做遮挡，不要外发含个人信息的页面或进度。</p>
 <div class="btns">${hot('confirmClear','清除本工具的进度','danger')+hot('close','返回','outline')}</div>`);
}
function credits(){
 modal('credits','关于试读材料',`<p>《建筑声学基础》是为测试流程创作的 52 页教学示例，包含 43 页可提取正文和 9 页需要图像识别的内容。测点、教室、练习均为示意。演示文件与实际课程无关。</p>
 <h3>知识核对</h3><p>波长和声强级参考 <a rel="noreferrer" target="_blank" href="https://openstax.org/books/university-physics-volume-1/pages/17-key-equations">OpenStax 物理学</a>。混响时间估算参考 <a rel="noreferrer" target="_blank" href="https://www.montana.edu/rmaher/eele417_fl14/reverberation_time.pdf">Montana State University 的混响时间讲义</a>。只有点击这些链接才会前往外部网站。</p>
 <h3>网页组件</h3><p>PDF.js 解析 PDF，JSZip 读取 PPTX，Tesseract.js 在后台线程识别中英文，JSZip 打包 Word 与图片。原页图片只在需要时绘制。</p>
 <div class="btns">${hot('notices','组件许可','outline')+hot('exampleDownload','保存样例 PDF','outline','down')+hot('example','试读','primary')}</div>`);
}
function noDoc(){return !live||live.closed}
function newLive(pdf,isExample){
 return {pdf,isExample,at:1,render:0,pages:Array.from({length:pdf.count},(_,i)=>({n:i+1,rot:0,star:false,pick:false,grade:0})),book:null,
   filter:'all',search:'',keep:false,queue:Promise.resolve(),running:false,pausing:false,closed:false,doing:0,part:0,ocr:null,idx:++run,exporting:false,caption:'',lastRender:0,stopReason:''};
}
const saveKey=job=>memoKey(job.pdf.hash);
function store(job,force=false){
 if(!job.keep||!job.pdf.hash)return job.queue;
 if(!force&&job.lastSave&&Date.now()-job.lastSave<1200)return job.queue;
 job.lastSave=Date.now();
 job.queue=job.queue.catch(()=>{}).then(()=>job.keep?saveMemo(encodeMemo(job.pdf,job.pages,job.at)):null).catch(()=>{
   job.keep=false;
   if(live===job){stage();flash('浏览器没有保存本机进度。请在换文件前导出进度。',true)}
 });
 return job.queue;
}
async function forget(job){
 job.keep=false;await job.queue;
 if(job.pdf.hash)await eraseMemo(saveKey(job));
}
async function loadCourse(file,example=false){
 if(live||busy||!file)return;
 const slides=/\.pptx$/i.test(file.name);
 if(/\.(?:ppt|pptm|pps|ppsx)$/i.test(file.name))throw Error('请先在 PowerPoint 或 WPS 中另存为 .pptx 或 .pdf。');
 close();loading(slides?'正在打开 PPTX':'正在打开 PDF');const start=++run;
 try{
    const doc=await (slides?openPresentation:openPDF)(file,loading);
    if(run!==start){await doc.close();return}
    const job=newLive(doc,example);live=job;focus='';plan=0;pickBatch=0;
    job.keep=$('remember').checked&&!!doc.hash;
    let saved=null;
    if(doc.hash){
       try{const record=await readMemo(saveKey(job));if(record){saved=validateMemo(doc,record);saved.time=record.time}}
       catch(e){if(job.keep){job.keep=false;flash('本机进度不可用，可在阅读后导出进度文件。',true)}}
    }
    loading();
    if(saved&&saved.pages.some(p=>p.method)){
      rememberedRead=saved;
      modal('resume','上次读到这里',`<h3>${esc(file.name)}</h3><p>同一份课件已处理 ${saved.pages.filter(p=>p.method).length} / ${doc.count} 页，当前定位第 ${saved.at} 页。继续时将保留本机校订和自测记录。</p><p>选择重新读取时默认不覆盖上次进度。</p><div class="btns">${hot('startFresh','重新读取')+hot('resumeSaved','继续上次','primary','play')}</div>`);return;
    }
    startReading(job);
 }catch(e){live=null;loading();modal('problem','没能打开课件',`<p>${esc(e.message||'请检查文件是否完整，或换一个较新的浏览器。')}</p><div class="btns">${hot('close','返回')+hot('pick','选择其他 PDF','primary')}</div>`)}
}
function startReading(job){
 close();rememberedRead=null;$('home').hidden=true;$('study').hidden=false;document.body.classList.add('reading');
 for(const k of ['docName','give','leaveDoc'])$(k).hidden=false;
 courseFormat(job.pdf);
 text('docName',job.pdf.name);$('docName').title=job.pdf.name;
 text('total',' / '+job.pdf.count);$('query').value='';$('find').hidden=true;
 $('entries').scrollTop=0;$('chapterList').scrollTop=0;
 mobile(false);refresh(true);jump(job.at,false,true);
 if(job.pages.some(p=>!p.method))readAll(job);
}
async function leave(force=false){
 const job=live;if(!job)return;
 if(job.exporting){flash('请等这次导出结束');return}
 if(!force){
    modal('leave','换一份课件？',`<p>${job.keep?'当前进度会保留在本机。重新打开同一份课件即可继续。':'未在本机保留进度。返回首页后，本次读取的结果和改动将丢失。'}</p><div class="btns">${hot('close','留在这里')+(!job.keep&&job.pdf.hash?hot('saveExit','保存再返回','outline'):'')+hot('confirmLeave','返回首页','primary')}</div>`);return;
 }
 close();job.closed=true;live=null;rememberedRead=null;run++;sourceTick++;
 await store(job,true);job.ocr?.close().catch(()=>{});job.pdf.close().catch(()=>{});
 $('home').hidden=false;$('study').hidden=true;document.body.classList.remove('reading');
 for(const k of ['docName','give','leaveDoc'])$(k).hidden=true;
 for(const k of ['entries','source','chapterList','docName'])$(k).replaceChildren();
 promptMap=null;focus='';release($('preview'));$('file').value='';$('memo').value='';deck=[];window.scrollTo(0,0);
}
const stopped=job=>job.closed||job!==live;
function stage(){
 if(noDoc())return;
 const j=live,b=j.book,pct=b?.total?b.done/b.total:0,done=b?.done===j.pdf.count,can=!!b?.entries.length;
 const paused=!done&&!j.running;
 text('stage',j.pausing?'正在暂停':j.running?j.retry?'重新识别':'正在研读':done?b.missing.length?'已处理，有缺页':'已读完':'已暂停');
 text('ratio',(b?.done||0)+' / '+j.pdf.count+' 页');
 const hints=j.running?'第 '+j.doing+' 页　'+(j.caption||'读取文字层'):j.stopReason||('文字 '+b.native+' · 扫描 '+b.ocr+' · 待核对 '+b.need.length+(b.missing.length?' · 缺 '+b.missing.length+' 页':''));
 text('progressHint',hints);$('progressHint').title=hints;
 $('bar').style.width=(pct*100).toFixed(2)+'%';$('statusDot').className=j.running?'busy':paused||b.missing.length?'warn':'';
 $('give').disabled=!can;$('pause').hidden=done&&!j.running;
 $('pause').disabled=j.pausing||j.exporting||j.retry;
 const label=j.running?(j.pausing?'本页完成后暂停':'暂停'):'继续读取';
 const pause=$( 'pause');if(pause.dataset.label!==label){pause.dataset.label=label;pause.innerHTML=icon(j.running?'pause':'play')+label}
 const mem=j.keep?'已暂存':'存进度';
 if($('stay').dataset.label!==mem){$('stay').dataset.label=mem;$('stay').innerHTML=icon(j.keep?'check':'memory')+'<span>'+mem+'</span>';$('stay').setAttribute('aria-label',mem)}
 text('quizCount',b?.read||'');
 document.querySelectorAll('[data-do=quiz],[data-do=prompt],[data-do=download],[data-do=guide]').forEach(btn=>btn.disabled=!can||j.exporting);
}
async function readOne(job,p,forced=false,mode='3'){
 let info=forced?{needs:true,text:'',lead:'',visual:p.visual}:await job.pdf.inspect(p.n);
 if(stopped(job))return;
 const prior={rot:p.rot||0,star:p.star===true,grade:p.grade||0,pick:p.pick===true};
 const base={...prior,n:p.n,visual:!!info.visual,damaged:!!info.damaged,ack:false,custom:'',score:0,uncertain:false};
 if(!forced&&info.empty&&!info.text)return {...base,text:'',method:'blank',from:'blank',lead:''};
 if(!info.needs)return {...base,text:info.text,lead:info.lead,method:'text',from:'text'};
 const canvas=await job.pdf.draw(p.n,forced?2060:1400,p.rot);
 try{
   if(stopped(job))return;
   if(blank(canvas))return {...base,method:'blank',from:'blank',lead:'',text:''};
   if(!job.ocr)job.ocr=reader((caption,progress)=>{
     if(!stopped(job)){
       job.caption=caption+(progress?' '+Math.round(progress*100)+'%':'');stage();
     }
   });
   const r=await job.ocr.read(canvas,mode);
   const fallback=(!r.text||r.text.replace(/\s/g,'').length<info.text.replace(/\s/g,'').length*.5)&&info.text.length>16;
   const raw=fallback?info.text:r.text;
   if(!raw||!/[一-龥A-Za-z0-9]/.test(raw))return {...base,text:'',method:'blank',from:'ocr',lead:''};
   return {...base,text:raw,method:fallback?'text':'ocr',from:fallback?'text':'ocr',lead:fallback?info.lead:r.lead,damaged:fallback||base.damaged,uncertain:r.uncertain,score:r.score};
 }finally{release(canvas)}
}
async function readAll(job,list=null,mode='3'){
 if(stopped(job)||job.running||job.exporting)return;
 let attempted=0,fails=0;
 job.running=true;job.pausing=false;job.retry=!!list;job.stopReason='';
 const queue=list||job.pages.filter(p=>!p.method);
 if(!list)job.retry=false;
 try{
   for(const p of queue){
      if(stopped(job)||job.pausing)break;
      job.doing=p.n;job.caption='读取文字层';stage();updateControls();
      let q;
      try{
        q=await readOne(job,p,!!list,mode);
        if(stopped(job)||!q)break;
        if(list&&q.method==='blank'&&p.text){flash('重新识别没有得到可用文字，保留原文。',true);continue}
        fails=0;
      }catch(e){
        if(stopped(job))break;
        if(job.ocr){await job.ocr.close().catch(()=>{});job.ocr=null}
        if(list&&p.text){flash('重新识别失败，原文还在。',true);continue}
        q={n:p.n,rot:p.rot||0,method:'error',from:'error',text:'',lead:'',ack:false,reason:'页面未能读取'};
        fails++;
        if(fails>=2){job.pausing=true;job.stopReason='连续两页未能读取，请核对后继续'}
      }
      const old=job.pages[p.n-1];
      job.pages[p.n-1]={...q,star:!!old.star,pick:!!old.pick,grade:list?0:old.grade||0};
      attempted++;const now=Date.now(),refreshNow=attempted<=2||now-job.lastRender>350||job.at===p.n;
      if(refreshNow){job.lastRender=now;refresh(true);store(job)}
      if(attempted%4===0||refreshNow)await pauseFor(12);
   }
 }finally{
   if(!stopped(job)){
      const wasRetry=job.retry;job.running=false;job.pausing=false;job.retry=false;job.doing=0;
      const unused=job.ocr;job.ocr=null;
      await unused?.close().catch(()=>{});
      if(!stopped(job)){
        refresh(true);store(job,true);text('announce',metaSummary(job.book));
        if(job.openExport){const op=job.openExport;job.openExport=false;if(!$('dialog').open&&job.book.done)afterReading(op)}
        if(wasRetry&&attempted)flash('已更新本次识别，请对照原页核验。');
      }
   }
 }
}
function requestPause(){
 if(!live||live.retry||live.exporting)return;
 if(live.running){live.pausing=true;stage()}
 else readAll(live);
}
function updateControls(){
 if(!live)return;
 const p=current();
 $('again').disabled=!!live.retry||live.exporting||live.doing===p.n;
 $('again').title=live.running?'暂停后可单独重读':'按更高分辨率单独重新识别';
 $('pin').disabled=!p.method||live.exporting;$('pin').classList.toggle('on',!!p.pick);
 const label=live.pdf.kind==='pptx'?(p.pick?'已选预览':'选入预览'):(p.pick?'已选原图':'选入原图');
 $('pin').innerHTML=icon(p.pick?'check':'plus')+label+' '+live.pages.filter(p=>p.pick).length;
 $('prev').disabled=live.at===1;$('next').disabled=live.at===live.pdf.count;
}
function mobile(show){
 $('desk').classList.remove('menu');$('desk').classList.toggle('original',show);
 $('showView').classList.toggle('on',show);$('showNotes').classList.toggle('on',!show);
}
function badges(e){
 const items=[`<span class="badge">${esc(stateLabel(e.p))}</span>`];
 if(e.p.ack)items.push('<span class="badge done">已核对</span>');
 else e.flags.slice(0,3).forEach(v=>items.push(`<span class="badge attention">${esc(v)}</span>`));
 if(e.p.pick)items.push('<span class="badge">'+(live.pdf.kind==='pptx'?'预览已选':'原图已选')+'</span>');
 return items.join('');
}
function refresh(rebuild=true){
 const j=live;if(!j||j.closed)return;
 if(rebuild)j.book=outline(j.pages,j.pdf.outline);
 const b=j.book;
 stage();
 $('chapterList').innerHTML=b.chapters.map((c,i)=>`<button class="chapter ${j.at>=c.start&&j.at<=c.end?'on':''}" data-do="chapter" data-n="${c.start}"><b>${esc(c.label)}</b><small>${String(i+1).padStart(2,'0')}　P${range(c.start,c.end)}</small></button>`).join('')||'<div class="empty">读完首页后显示</div>';
 $('filters').innerHTML=[['all','全部',b.done],['pending','待核对',b.need.length],['star','重点',j.pages.filter(p=>p.star).length]].map(([k,label,n])=>`<button class="${j.filter===k?'on':''}" data-do="filter" data-f="${k}" aria-pressed="${j.filter===k}">${label}<small>${n}</small></button>`).join('');
 if(!$('query').value)j.search='';
 const query=j.search.trim().toLowerCase();
 const show=e=>(j.filter==='all'||j.filter==='star'&&e.p.star||j.filter==='pending'&&e.needs)&&(!query||String(e.p.n)===query||(e.title+'\n'+e.p.text).toLowerCase().includes(query));
 const list=b.entries.filter(show);
 const pages=80,top=Math.max(0,Math.min(j.part,Math.ceil(list.length/pages)-1));j.part=top;
 j.filtered=list;
 const nav=list.length>pages?`<div class="spread" style="padding:9px 0">${hot('earlier','上一组','minor','left',top?'':'disabled')}<small>${top+1} / ${Math.ceil(list.length/pages)} 组 · 共 ${list.length} 页</small>${hot('later','下一组','minor','right',list.length>(top+1)*pages?'':'disabled')}</div>`:'';
 let c=-1,s=nav;
 if(j.filter==='pending'&&!query&&list.some(e=>e.usable))s+=hot('walkChecks','对照原页，逐张校订','outline checkQueue','edit');
 for(const e of list.slice(top*pages,(top+1)*pages)){
    if(c!==e.section){c=e.section;const h=b.chapters[c];
       s+=`<div class="groupLabel">${esc(h.label)}<span>P${range(h.start,h.end)}</span></div>`}
    const p=e.p;
    s+=`<article id="entry${p.n}" class="entry ${j.at===p.n?'on':''}" data-do="entry" data-n="${p.n}">
    <div class="headerRow"><span class="pNum">P${p.n}</span><button class="jumpTo" data-do="entry" data-n="${p.n}" aria-label="第 ${p.n} 页　${esc(e.title)}">${esc(e.title)}</button><button class="mini ${p.star?'favorite':''}" data-do="star" data-n="${p.n}" aria-label="${p.star?'取消重点':'标为重点'} 第 ${p.n} 页" aria-pressed="${!!p.star}">${icon('star')}</button></div>
    <p>${esc(e.brief)}</p>
    ${e.formula?'<p class="equation">'+(e.p.from==='ocr'&&!e.p.ack?'<small>机读待核　</small>':'')+esc(e.formula)+'</p>':''}
    ${e.prompt?'<p class="checkQ">'+esc(e.prompt)+'</p>':''}
    <div class="badges">${badges(e)}</div></article>`;
 }
 if(!list.length){
    const idle=!b.done;
    s=`<div class="empty">${icon(idle?'scan':'layers')}<h3>${idle?'正在读第一页':query?'没有匹配的内容':j.filter==='star'?'还没有标记重点':'目前没有待核对页'}</h3><p>${idle?'扫描页要多等几秒，建议保持页面打开。':query?'试试更短的词语或页码。':j.filter==='star'?'点每条右侧的星号，考前只看选中的内容。':'自动提示只能辅助检查，仍需以原件为准。'}</p></div>`;
 }else s+=nav;
 if(b.pending.length)s+=`<p class="notice">还有 ${b.pending.length} 页${j.running?'正在排队':'没有处理'}。${!j.running?'点上方「继续读取」即可恢复。':''}</p>`;
 const y=$('entries').scrollTop;$('entries').innerHTML=s;$('entries').scrollTop=y;
 updateControls();updateText();
}
function updateText(){
 const e=atEntry(),p=current();
 if(!e){$('source').innerHTML='<p class="notice">第 '+p.n+' 页还没有处理。可以先查看原页。</p>';return}
 const tip=p.method==='error'?'本页处理失败，暂停后可单独重试。':!e.usable?'这页未得到可用的正文，可能是图页或空白页。可手动补充文字。':p.from==='ocr'?'文字由本机识别。请重点检查数字、单位、分栏和公式。':p.visual||e.flags.includes('图表')?'图表中的信息可能没有包含在文字层里。':'以下来自本页的文字层。';
 $('source').innerHTML=`<div class="spread"><b>${p.method==='edit'?'校订文字':'本页文字'}</b>${hot('edit','校订','minor','edit')}</div>
 <div class="badges">${badges(e)}</div>
 <p class="fine" style="margin-top:8px">${esc(tip)}</p>
 <div class="raw">${esc(p.text||'')}</div>
 <div class="btns">${e.usable?hot('approve',p.ack?'撤销核对':'已核对本页',p.ack?'outline':'primary','check'):hot('edit','手动补写','primary','edit')}${hot('copyText','复制原文','outline','copy',p.text?'':'disabled')}</div>`;
}
async function jump(n,openView=true,force=false,reposition=false){
 const j=live;if(!j||!Number.isInteger(n))return;
 n=clamp(n,1,j.pdf.count);const same=n===j.at;j.at=n;
 if(openView)mobile(true);else $('desk').classList.remove('menu');
 $('page').value=String(n);
 const a=j.filtered?.findIndex(e=>e.p.n===n)??-1;
 if(a>=0&&Math.floor(a/80)!==j.part){j.part=Math.floor(a/80);refresh(false)}
 for(const t of document.querySelectorAll('.entry'))t.classList.toggle('on',+t.dataset.n===n);
 const sec=j.book?.chapters.find(c=>c.start<=n&&c.end>=n);
 for(const t of document.querySelectorAll('.chapter'))t.classList.toggle('on',+t.dataset.n===sec?.start);
 if(reposition)$('entry'+n)?.scrollIntoView({block:'nearest'});
 updateControls();updateText();
 if(!force&&same)return;
 const tick=++sourceTick,rot=current().rot;
 presentInfo(j,n);
 $('pane').scrollTop=0;$('waitPage').hidden=false;text('waitPage','第 '+n+' 页');
 try{
    const c=await j.pdf.draw(n,1140,rot);
    if(stopped(j)||sourceTick!==tick){release(c);return}
    release($('preview'));c.id='preview';c.setAttribute('aria-label','第 '+n+(j.pdf.kind==='pptx'?' 页讲义预览':' 页原图'));$('preview').replaceWith(c);$('waitPage').hidden=true;
 }catch(e){if(tick===sourceTick){release($('preview'));text('waitPage','原页预览失败，请重新选择课件。')}}
 if(!stopped(j)&&!j.running)store(j,true);
}
async function zoom(){
 const n=live.at,j=live,p=current();
 modal('zoom','第 '+n+(j.pdf.kind==='pptx'?' 页讲义预览':' 页原图'),`<div class="largePage"><p id="bigStatus">正在绘制原页…</p><canvas id="large" hidden></canvas></div><div class="btns">${hot('magnify','原始尺寸','outline','expand')+hot('original',j.pdf.kind==='pptx'?'保存预览图':'保存原图','outline','down')+hot('close','返回','primary')}</div>`,true);
 const k=++zoomTick;
 try{
    const c=await j.pdf.draw(n,2300,p.rot);
    if(dialogMode!=='zoom'||k!==zoomTick){release(c);return}
    c.id='large';$('large').replaceWith(c);$('bigStatus').hidden=true;
 }catch{if($('bigStatus'))text('bigStatus','绘制失败，请检查文件。')}
}

function stay(){
 if(!live)return;
 const on=live.keep,ok=!!live.pdf.hash;
 modal('stay','在同一页接着读',`<h3>${esc(title())}</h3>
 <p>${esc(metaSummary(live.book))}。${ok?(on?'本机暂存已开启。':'当前仅在页面中保留。'):'当前环境无法生成文件指纹，请勿关闭页面。'}</p>
 <p>进度包含课件文字、校订、重点和自测情况，不含课件原文件。仅在自己的设备上保存。重新选择同一份课件才能恢复。</p>
 ${row('rememberNow','memory',on?'关闭并清除这份本机进度':'开启本机暂存',on?'当前打开的内容不会丢失。':'用文件指纹匹配，仅保留在本浏览器。',!ok)}
 ${row('progressOut','down','导出进度文件','保存到自己的设备。文件包含课件原文，请勿转发。',!ok)}
 ${row('progressIn','up','从文件恢复进度','暂停后再操作。导入前会核对文件和页数。',!ok||live.running)}
 <div class="btns">${hot('close','返回','primary')}</div>`);
}
async function importMemo(file){
 if(!file||!live||live.running)return;
 const job=live;
 if(file.size>32*1024*1024)throw Error('进度文件过大。');
 const copy=validateMemo(live.pdf,JSON.parse(await file.text()));
 if(stopped(job)||job.running)return;
 rememberedRead=copy;
 modal('replace','恢复这份进度？',`<p>已匹配当前课件。将用进度文件中的 ${copy.pages.filter(p=>p.method).length} 页处理记录替换当前内容。不会修改课件原文件。</p><div class="btns">${hot('close','先不恢复')+hot('replace','恢复进度','primary')}</div>`);
}
function edit(){
 const p=current(),e=atEntry();
 if(!e)return;
 openCorrection(live,e,{modal,hot});
}
function mark(){
 refresh(true);store(live,true);
}
function walkChecks(after=0){
 const queue=live.book.need.filter(e=>e.usable);
 const next=queue.find(e=>e.p.n>after)||queue[0];
 if(!next)return flash(live.book.need.length?'其他待核对页没有可用正文，请查看原件或重新识别。':'本轮待核对页已处理。');
 jump(next.p.n,true,false,true).catch(fail);
 edit();
}
function finishEdit(next=false){
 const p=current();
 Object.assign(p,correction(p,atEntry()));
 close();mark();
 if(next)return walkChecks(p.n);
 flash('已更新第 '+p.n+' 页');
}
function chooseOcr(){
 if(live.running)return flash('请先点上方「暂停」，等当前页处理完成。');
 if(live.exporting)return;
 const p=current();
 modal('ocr','重读第 '+p.n+' 页',`<p>用更大的原图在本机重读。结果会替换本页现有文字和人工校订，其他页保持不变。若没有读出新文字，仍保留原文。</p><label for="mode">页面排版</label><select id="mode"><option value="3">自动判断版面</option><option value="6">单栏连续正文</option><option value="11">散落的图注和短句</option></select><div class="btns">${hot('close','取消')+hot('doOCR','重新识别','primary','scan')}</div>`);
}
function review(){
 const j=live,b=j.book,stars=b.entries.filter(e=>e.usable&&e.p.star);
 if(!b.read)return flash('还没有可用于自测的正文。先完成一页识别。');
 modal('quizMenu','翻卡自测',`<p>先看标题或填空，再回想课件中的解释。对照原页确认后，记录是否记住。</p>
 ${row('allCards','cards','全部可读页',b.read+' 张，按页码顺序回顾')}
 ${row('starCards','star','我的重点',stars.length+' 张已标记',!stars.length)}
 ${row('wrongCards','rotate','再学一遍',b.entries.filter(e=>e.usable&&e.p.grade===-1).length+' 张需要回顾',!b.entries.some(e=>e.usable&&e.p.grade===-1))}
 ${row('keywordDeck','edit','老师划了几个词','把原文里的关键词挖空，下载能翻卡、能打印的自测网页。')}
 ${row('studioDeck','layers','做成工作室复习卡','按页码筛选，带到你的专业练习，也可下载卡片文件。')}
 <div class="btns">${hot('close','返回')}</div>`);
}
function beginCards(kind){
 const b=live.book;
 deck=b.entries.filter(t=>t.usable&&(kind==='allCards'||(kind==='wrongCards'?t.p.grade===-1:t.p.star))).map(e=>e.p.n);
 card=0;reveal=false;renderCard();
}
function renderCard(){
 const e=live.book.entries.find(e=>e.p.n===deck[card]);
 if(!e){
    const score=deck.filter(n=>live.pages[n-1].grade===1).length;
    modal('quizEnd','这一轮复习完成',`<h3>记住了 ${score} / ${deck.length} 页</h3><p>「再学一遍」里保留了需要巩固的页面。</p><div class="btns">${hot('quiz','选择卡组')+hot('close','回到提纲','primary')}</div>`);return
 }
 const q=quiz(e);
 modal('quiz','翻卡自测',`<div class="spread"><span>${card+1} / ${deck.length}</span><button class="minor" data-do="quizPage">查看第 ${e.p.n} 页 ${icon('right')}</button></div>
 <div class="quizCard"><span class="fine">按原文回想</span><strong>${esc(q.question)}</strong>${reveal?`<div class="reply">${esc(q.answer)}</div>`:''}</div>
 ${e.needs?'<p class="fine">这页有待核对项，作答后请查看原件。</p>':''}
 <div class="btns">${reveal?hot('miss','再学一遍','outline','rotate')+hot('ok','记住了','primary','check'):hot('answer','对照原文','primary','eye')}</div>`);
}
function chosen(){return live?.book.entries.filter(e=>e.p.pick)||[]}
function warnings(book){
 let t=[];
 if(book.pending.length)t.push('尚未处理第 '+slice(listRanges(book.pending),75)+' 页');
 if(book.missing.length)t.push('第 '+slice(places(book.missing),72)+' 页未读出有效文字');
 if(book.entries.some(e=>protect(e.p.text)!==e.p.text))t.push('已遮挡疑似密钥，请检查文本和图片中的隐私');
 if(t.length)return `<p class="notice alert">${esc(t.join('。'))}。导出只包含当前结果，请勿把它当作完整课件。</p>`;
 return `<p class="notice">${esc(metaSummary(book))}。图表、公式和扫描文字需要对照原件。</p>`;
}
function afterReading(k){if(k==='guide')guide();else if(k==='prompt')preparePrompt();else download()}
function guide(){
 const book=live.book,g=reviewGuide(book);
 const cite=(e,detail)=>`<button class="goPage" data-do="guidePage" data-n="${e.p.n}"><span>P${e.p.n}</span><div><b>${esc(shortTitle(e))}</b>${tagline(e)?'<small>'+esc(tagline(e))+'</small>':''}<p>${esc(detail)}</p></div>${icon('right')}</button>`;
 const person=g.flagged.length?`<section class="briefSection"><h3>先复习我标过的页</h3>${g.flagged.map(e=>cite(e,safeBrief(e))).join('')}</section>`:'';
 const titles=g.chapters.map(c=>`<section class="briefSection"><h3>${esc(c.name)}<small>P${c.span}</small></h3>${c.picks.map(e=>cite(e,safeBrief(e))).join('')||'<p class="fine">本段没有足够文字，请查看原页。</p>'}
 ${c.question?`<button class="fromBook" data-do="guidePage" data-n="${c.question.p.n}">课件练习 · P${c.question.p.n}　${esc(protect(c.question.prompt))}</button>`:''}</section>`).join('');
 const more=(label,list,fn)=>list.length?`<details class="readingIndex"><summary>${label} · ${list.length} 页</summary>${list.map(e=>cite(e,fn(e))).join('')}</details>`:'';
 modal('guide','考前速览',`<div class="quickIntro"><p>从各章选出几条原文，点开可查出处。重点和自测没记住的页会优先显示。这份速览不预测考题。</p>${hot('miniWord','下载速览 Word','primary','down')}</div>
 ${warnings(book)}${more('课件中提到的重点与总结',g.goals,safeBrief)}${more('公式与计算线索',g.formula,formulaBrief)}${more('图表线索',g.fig,safeBrief)}
 ${person}${titles}<div class="btns">${hot('close','回到提纲')+hot('download','其他导出')+hot('miniWord','下载速览 Word','primary','down')}</div>`);
 $('dialog').classList.add('revision');
}
function download(){
 const b=live.book,pinned=chosen(),slides=live.pdf.kind==='pptx';
 modal('export','导出复习材料',`${warnings(b)}
 ${row('miniWord','layers','考前速览 · Word','按章选读，附原文练习、计算线索和图表索引。')}
 ${row('word','doc','逐页提纲 · Word','按章排列重点、练习和原页编号，重要内容可以手工补充。')}
 ${row('studioDeck','cards','做成工作室复习卡','每页一张，带走页码、原文摘录和自测标记。')}
 ${row('markdown','edit','提纲 · Markdown','适合导入笔记软件或继续排版。')}
 ${row('txt','layers','逐页全文 · TXT','保留当前原文和页码，标出没有读出的部分。')}
 ${row('prompt','send','交给自己的 GPT','选择提纲、公式或模拟问答，生成一份带任务说明的材料。')}
 ${row('bundle','folder','完整复习包 · ZIP','含速览、提纲、原文、自测、分批任务、合并提示和已选的 '+pinned.length+(slides?' 张讲义预览图。':' 张原图。'))}
 <p class="fine" style="margin-top:13px">${pinned.length?'已选第 '+esc(places(pinned))+' 页，共 '+Math.ceil(pinned.length/5)+' 组。':slides?'可以在讲义页点「选入预览」。':'可以在原页点「选入原图」。'}每组最多 5 张，每包最多附 60 张。图片可能含隐私，请先检查再分享。</p>
 <div class="btns">${b.need.length?hot('selectNeed','附上待核对页','outline','plus'):''}${pinned.length?hot('unselect',slides?'清空预览选择':'清空原图选择','minor'):''}</div>
 <div class="btns">${hot('close','返回')}</div>`);
}
let promptMap=null;
function preparePrompt(){
 const b=live.book;
 modal('prompt','给我的 GPT',`<p>只准备材料，不自动上传。下载完整文件后，把它交给自己的 GPT。也可用下面的分批文本回到校园工作台提问。</p>
 ${warnings(b)}
 <label for="goal">想得到什么</label><select id="goal">${studyTypes.map(([t],i)=>`<option value="${i}" ${i===plan?'selected':''}>${esc(t)}</option>`).join('')}</select>
 <label for="focus">补充要求（可选）</label><input id="focus" maxlength="240" placeholder="例如，老师特别强调混响时间的例题" value="${esc(focus)}">
 <div class="btns">${hot('oneFile','下载完整任务 TXT','primary','down')+hot('copyIntro','复制提问词','outline','copy')}</div>
 <h3>按现有网站的单次预算分批</h3><p class="fine">每批至多 25 页，另留文字余量。不带原文件或上批图片。所有批次做完后，可将各批笔记放在一起再汇总。</p>
 <div id="manualMap"></div> <div class="btns">${hot('download','返回导出选项')+hot('close','回到课件')}</div>`);
 recalcPrompt();
 $('focus').oninput=()=>{focus=$('focus').value;recalcPrompt(false);previewPrompt()};
 $('goal').onchange=()=>{plan=Number($('goal').value);recalcPrompt()};
}
function recalcPrompt(build=true){
 if(dialogMode!=='prompt')return;
 promptMap=packets(live.book,title(),plan,focus);
 if(!build)return;
 const parts=promptMap.parts;pickBatch=clamp(pickBatch,0,parts.length-1);
 $('manualMap').innerHTML=`<label for="batch">选择批次</label>
 <select id="batch">${parts.map((q,i)=>`<option value="${i}" ${i===pickBatch?'selected':''}>第 ${i+1} / ${parts.length} 批　P${q.span}</option>`).join('')}${parts.length>1?'<option value="-1">最后一步　合并各批笔记</option>':''}</select>
 <label for="question" id="countPrompt">材料预览</label>
 <textarea readonly id="question" rows="5" spellcheck="false"></textarea>
 <div class="btns">${hot('copyPart','复制这一批','outline','copy')+hot('partFile','保存这一批','outline','down')}</div>`;
 const refresh=()=>{pickBatch=Number($('batch').value);previewPrompt()};
 $('batch').onchange=refresh;refresh();
}
function previewPrompt(){
 const txt=pickBatch<0?promptMap.final:promptMap.parts[pickBatch]?.txt||'';
 $('question').value=txt;text('countPrompt','预览　'+fmt(Array.from(txt).length)+' 字符');
}
async function copy(textValue){
 if(await sendToClipboard(textValue))flash('已复制到剪贴板');
 else{modal('copy','复制文本',`<textarea id="copyfallback" rows="12" readonly></textarea><p class="fine">浏览器限制了自动复制。请在上面选择文本后手动复制。</p>`);$('copyfallback').value=textValue;$('copyfallback').select()}
}
function put(name,t){save(name,'\uFEFF'+t,'text/plain;charset=utf-8')}
async function exportNow(op){
 const j=live;if(!j||j.exporting)return;
 j.exporting=true;
 const name=title(),book=outline(j.pages.map(p=>({...p})),j.pdf.outline);
 document.querySelectorAll('#dialogBody button').forEach(b=>b.disabled=true);stage();
 try{
   if(op==='miniWord')save(name+'-考前速览.docx',await guideWord(book,name),wordType);
   if(op==='word')save(name+'-复习提纲.docx',await word(book,name),wordType);
   if(op==='markdown')put(name+'-复习提纲.md',markdown(book,name));
   if(op==='txt')put(name+'-逐页文字.txt',rawText(book,name));
   if(op==='bundle')save(name+'-复习包.zip',await zipped(j.pdf,book,plan,focus,flash),'application/zip');
   if(op==='oneFile')put(name+'-给GPT的材料.txt',promptMap.all);
   if(op==='partFile')put(name+(pickBatch===-1?'-最后合并.txt':'-第'+(pickBatch+1)+'批.txt'),$('question').value);
   if(op==='original'){
      const p=current();save(name+(j.pdf.kind==='pptx'?'-讲义预览':'-原页')+p.n+'.jpg',await compressPage(j.pdf,p.n,p.rot),'image/jpeg');
   }
   flash('已生成文件，请在浏览器下载列表查看。');
 }finally{
   j.exporting=false;document.querySelectorAll('#dialogBody button').forEach(b=>b.disabled=false);stage();updateControls()
 }
}
async function action(k,b){
 if(busy||!k||live?.exporting)return;
 if(live?.running&&['download','prompt','guide'].includes(k)){
   modal('reportWhenReady','还有页面在处理',`<p>建议读完整册后再查看速览或导出。也可以暂停，只使用已完成的页，文件会标明未处理的部分。</p><div class="btns">${live.retry?'':hot('pauseForExport',k==='guide'?'暂停后速览':'暂停后导出','outline','','data-after="'+k+'"')}${hot('close','继续研读','primary')}</div>`);return;
 }
 if(k==='close'){back();return}
 if(k==='slideDetails'&&live)return lectureDetails(live,modal,flash);
 if(k==='slideTables'&&live)return lessonTable(live,modal);
 if(k==='help'){help();return}
 if(k==='privacy'){privacy();return}
 if(k==='credits'){credits();return}
 if(k==='notices'){save('课件研读-组件许可.txt',await asset('notices'),'text/plain;charset=utf-8');return}
 if(k==='confirmClear'){
   modal('clear','清除暂存进度？','<p>仅影响此工具保存在当前浏览器中的课件记录，不删除原课件或已下载的文件。</p><div class="btns">'+hot('close','取消')+hot('clear','确认清除','danger')+'</div>');return;
 }
 if(k==='clear'){
    if(live){live.keep=false;await live.queue;stage()}await clearAll();close();$('remember').checked=false;flash('本机暂存已清除');return
 }
 if(k==='pick'&&!live){close();$('file').value='';$('file').click();return}
 if(k==='trySlides'){
   if(live||busy)return;
   loading('正在准备图表课件');
   try{const bin=await asset('slidesdemo');loading();await loadCourse(new File([bin],'药时曲线-可编辑图表.pptx',{type:'application/vnd.openxmlformats-officedocument.presentationml.presentation'}),true)}
   finally{loading()}
   return;
 }
 if(k==='exampleDownload'){save('建筑声学基础-自编样例.pdf',await asset('demo'),'application/pdf');return}
 if(k==='example'&&!live){
    loading('准备 52 页示例');try{const a=await asset('demo');loading();await loadCourse(new File([a],'建筑声学基础 · 自编样例.pdf',{type:'application/pdf'}),true)}finally{loading()}
    return
 }
 const j=live;if(!j)return;
 const n=Number(b?.dataset.n)||j.at,p=j.pages[n-1];
 switch(k){
  case 'resumeSaved':
    j.pages=rememberedRead.pages;j.at=rememberedRead.at;j.keep=true;startReading(j);break;
  case 'startFresh':j.keep=false;startReading(j);break;
  case 'leave':await leave();break;
  case 'saveExit':
    j.keep=true;await store(j,true);if(!j.keep){flash('本机无法写入。建议导出进度后再返回。',true);break}
    await leave(true);break;
  case 'confirmLeave':await leave(true);break;
  case 'pause':requestPause();break;
  case 'pauseForExport':{const op=b.dataset.after;close();if(j.running){j.openExport=op;requestPause()}else afterReading(op);break}
  case 'stay':stay();break;
  case 'rememberNow':
    if(j.keep){modal('forget','关闭这份课件的本机暂存？','<p>清除后，本次页面中的内容还在，已导出的文件也不受影响。</p><div class="btns">'+hot('close','取消')+hot('forget','停止暂存并清除','danger')+'</div>');return}
    j.keep=true;await store(j,true);stage();if(j.keep){close();flash('已在本机暂存进度')}break;
  case 'forget':await forget(j);close();stage();flash('已清除这份课件的本机进度');break;
  case 'progressOut':
    save(title()+'-阅读进度.json',JSON.stringify(encodeMemo(j.pdf,j.pages,j.at)),'application/json');break;
  case 'progressIn':$('memo').value='';$('memo').click();break;
  case 'replace':
    if(!j.running&&rememberedRead){const state=rememberedRead;j.pages=state.pages;j.filter='all';j.part=0;j.search=$('query').value='';close();refresh();await jump(state.at,false,true,true);rememberedRead=null;store(j,true);flash('进度已恢复。'+(j.book.pending.length?'点继续读取可处理剩下的页。':''))}break;
  case 'list':mobile(false);break;
  case 'view':mobile(true);break;
  case 'chapters':$('desk').classList.toggle('menu');break;
  case 'chapter':
    j.filter='all';j.search=$('query').value='';$('find').hidden=true;j.part=Math.floor((n-1)/80);mobile(false);refresh(false);await jump(n,false,false,true);
    $('entry'+n)?.scrollIntoView({block:'start'});break;
  case 'entry':await jump(n,true);break;
  case 'filter':j.filter=b.dataset.f;j.part=0;refresh(false);$('entries').scrollTop=0;break;
  case 'find':
    $('find').hidden=!$('find').hidden;
    if($('find').hidden){j.search=$('query').value='';j.part=0;refresh(false)}
    else $('query').focus();break;
  case 'earlier':case 'later':j.part+=k==='earlier'?-1:1;refresh(false);$('entries').scrollTop=0;break;
  case 'star':p.star=!p.star;mark();break;
  case 'prev':case 'next':await jump(j.at+(k==='next'?1:-1),true,false,true);break;
  case 'approve':p.ack=!p.ack;mark();flash(p.ack?'已核对第 '+p.n+' 页':'已撤销核对');break;
  case 'selectNeed':{
    let left=60-chosen().length,more=0;
    for(const e of j.book.need){if(e.p.pick)continue;if(left>0){left--;e.p.pick=true}else more++}
    mark();download();if(more)flash('已选满 60 张，还有 '+more+' 页待核对。可另行选择。',true);break;
  }
  case 'unselect':j.pages.forEach(e=>e.pick=false);mark();download();break;
  case 'pin':
    if(p.pick)p.pick=false;
    else if(chosen().length<60)p.pick=true;
    else{flash('每包最多附 60 张原图，先导出这批，或取消其他页。',true);break}
    mark();flash(p.pick?'第 '+p.n+' 页将随复习包导出':'已取消这一页原图');break;
  case 'copyText':await copy(protect(p.text||''));break;
  case 'rotate':p.rot=((p.rot||0)+90)%360;await jump(j.at,true,true);store(j,true);flash('已转向。需要重读文字时请选择重新识别。');break;
  case 'zoom':await zoom();break;
  case 'magnify':b.textContent=$('large').classList.toggle('plus')?'适应窗口':'原始尺寸';break;
  case 'edit':edit();break;
  case 'finishEdit':finishEdit();break;
  case 'walkChecks':walkChecks();break;
  case 'verifyNext':finishEdit(true);break;
  case 'ocr':chooseOcr();break;
  case 'doOCR':{
     const psm=$('mode').value;close();await readAll(j,[p],psm);break
  }
  case 'guide':guide();break;
  case 'guidePage':
    j.search=$('query').value='';j.filter='all';j.part=0;$('find').hidden=true;close();refresh(false);await jump(n,true,false,true);break;
  case 'quiz':if(j.book.read){if(location.hash==='#cards'&&!dialogMode)lessonCards(j,modal);else review();}break;
  case 'keywordDeck':lessonCards(j,modal,true);break;
  case 'studioDeck':lessonCards(j,modal);break;
  case 'pagePractice':lessonPicture(j,modal);break;
  case 'allCards':case 'starCards':case 'wrongCards':beginCards(k);break;
  case 'answer':reveal=true;renderCard();break;
  case 'miss':case 'ok':j.pages[deck[card]-1].grade=k==='ok'?1:-1;card++;reveal=false;store(j,true);renderCard();break;
  case 'quizPage':close();await jump(deck[card],true,false,true);break;
  case 'download':download();break;
  case 'prompt':preparePrompt();break;
  case 'copyIntro':await copy(promptMap.core);break;
  case 'copyPart':await copy($('question').value);break;
  case 'miniWord':case 'word':case 'markdown':case 'txt':case 'oneFile':case 'partFile':case 'bundle':case 'original':await exportNow(k);break;
 }
}
function fail(e){flash(e?.message||'操作未完成，请重试。',true)}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-do]');
  if(b&&!b.disabled)action(b.dataset.do,b).catch(fail);
  else if(live&&$('desk').classList.contains('menu')&&!e.target.closest('#chapters'))$('desk').classList.remove('menu')
});
$('file').onchange=()=>loadCourse($('file').files[0]).catch(fail);
$('memo').onchange=()=>importMemo($('memo').files[0]).catch(fail);
$('query').oninput=()=>{if(live){live.search=$('query').value;live.part=0;refresh(false);$('entries').scrollTop=0}};
function toPage(){if(!live)return;const n=Number($('page').value);if(Number.isInteger(n)&&n>0&&n<=live.pdf.count)jump(n,true,false,true);else{$('page').value=live.at;flash('请输入 1 至 '+live.pdf.count+' 的页码')}}
$('page').addEventListener('change',toPage);
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&$('dialog').open)return;
 if(busy||!live||$('dialog').open||live.exporting)return;
 if(e.target.matches('input,textarea,select')){
    if(e.target===$('page')&&e.key==='Enter'){toPage();$('page').blur()}
    if(e.target===$('query')&&e.key==='Escape')action('find');
    return
 }
 if(e.key==='Escape')mobile(false);
 if(e.metaKey||e.altKey||e.ctrlKey)return;
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();jump(live.at+(e.key==='ArrowLeft'?-1:1),true,false,true).catch(fail)}
});
for(const k of ['dragenter','dragover','dragleave','drop'])window.addEventListener(k,e=>{
 if(k==='dragleave'){$('drag').hidden=true;return}
 e.preventDefault();
 if(busy||live||$('dialog').open)return;
 if(k==='drop'){
   $('drag').hidden=true;
   if(e.dataTransfer.files.length===1)loadCourse(e.dataTransfer.files[0]).catch(fail);else flash('一次请只选择一份 PDF 或 PPTX。')
 }else if(e.dataTransfer?.types?.includes('Files'))$('drag').hidden=false;
});
window.addEventListener('pagehide',()=>{if(live)store(live,true)});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&live)store(live,true)});
receiveFromChat(file=>loadCourse(file).catch(fail),()=>!busy&&!live&&!$('dialog').open,flash);

fromChat(({topic,file,ask})=>{
 if(file){
   if(!(file instanceof File)||!file.size||file.size>100*1024*1024||(file.type!=='application/pdf'&&!/\.(?:pdf|pptx)$/i.test(file.name)))return false;
   if(!live&&!busy&&!$('dialog').open){loadCourse(file).catch(fail);return true}
   if(busy||$('dialog').open||live?.exporting){flash('这份课件还有未结束的操作，请先完成后再选新文件。',true);return false}
   const job=live;
   modal('switchCourse','要换一份课件吗？',`<p>当前课件仍在这里。打开新文件前，请确认已保存需要的内容。${job.keep?'当前课件会在本机保留阅读进度。':'未保存的校订和进度将丢失。'}</p><div class="btns">${hot('close','继续读原课件')+hot('switchCourse','打开新课件','primary')}</div>`);
   $('dialogBody').querySelector('[data-do="switchCourse"]').onclick=async(e)=>{
      e.stopPropagation();
      if(live!==job)return;
      try{await leave(true);if(!live)await loadCourse(file)}catch(error){fail(error)}
   };
   return true;
 }
 if(ask){
   if(!live||busy||$('dialog').open)return false;
   const page=current(),entry=atEntry(),raw=String(page?.text||'').trim();
   if(!raw){flash('本页还没有可用文字，可以先核对原图或补写。',true);return false}
   const note=entry?.needs?'本页有待核对内容，若有识别错误请指出，不要猜测。':'';
   const prompt=['请结合下面这一页，先讲清关键概念，再出一道自测题。引用原文时标明页码。',note,
     '课件第 '+live.at+' 页'+(raw.length>6000?'（仅摘录前 6000 字）':''),raw.slice(0,6000)].filter(Boolean).join('\n\n');
   return previewQuestion('引用第 '+live.at+' 页',prompt,'只带入这一页的文字。请先核对数字、公式，删去个人信息。');
 }
 if(topic){
   history.replaceState(null,'','#'+topic);goalCards(topic==='cards');
   if(topic==='cards'&&live?.book?.read&&!busy&&!dialogMode)lessonCards(live,modal);
   return true;
 }
 return false;
});
