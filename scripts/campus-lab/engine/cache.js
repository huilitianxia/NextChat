// Explicit opt-in checkpoints. No PDF bytes and no raster pages leave memory.
const scope=typeof window !== 'undefined' && window.frameElement?.dataset?.partition;
const project='campus-course-local-v2'+(scope?':'+scope:'');
let conn=null;
async function db(){
 if(!indexedDB)throw Error('这个浏览器不支持本机存储');
 if(conn)return conn;
 const request=indexedDB.open(project,1);
 conn=await new Promise((ok,fail)=>{
    request.onupgradeneeded=()=>request.result.createObjectStore('jobs');
    request.onsuccess=()=>ok(request.result);
    request.onerror=()=>fail(request.error);request.onblocked=()=>fail(Error('本地存储暂时不可用'));
 });
 conn.onversionchange=()=>{conn.close();conn=null};
 return conn;
}
function tx(conn,mode,callback){
 const t=conn.transaction('jobs',mode),job=callback(t.objectStore('jobs'));
 return new Promise((ok,fail)=>{
    t.oncomplete=()=>ok(job?.result);
    t.onabort=t.onerror=()=>fail(t.error||Error('保存失败'));
 });
}
export const readMemo=async hash=>tx(await db(),'readonly',s=>s.get(hash));
export const eraseMemo=async hash=>tx(await db(),'readwrite',s=>s.delete(hash));
export const clearAll=async()=>tx(await db(),'readwrite',s=>s.clear());
export const saveMemo=async doc=>tx(await db(),'readwrite',s=>s.put(doc,doc.id));
export const memoKey=(hash)=>hash&&'v2-'+hash;
export function encodeMemo(doc,pages,at){return {kind:'campus.study',version:2,id:memoKey(doc.hash),time:Date.now(),total:doc.count,pages,at}}
export function validateMemo(doc,m){
 if(!doc.hash||m?.kind!=='campus.study'||m.version!==2||m.id!==memoKey(doc.hash)||!Array.isArray(m.pages)||m.pages.length!==doc.count||m.total!==doc.count)throw Error('该进度不属于这份 PDF，请重新选择原文件。');
 const safe=(s,n=160)=>typeof s==='string'?s.slice(0,n):'';
 const pages=m.pages.map((p,i)=>{
   if(p?.n!==i+1||p.method&&!['text','ocr','error','blank','edit'].includes(p.method))throw Error('保存的页码有误，请重新识别。');
   const item={n:i+1,rot:[0,90,180,270].includes(p.rot)?p.rot:0,star:p.star===true,pick:p.pick===true,grade:[0,1,-1].includes(p.grade)?p.grade:0};
   if(!p.method)return item;
   return {...item,method:p.method,from:['text','ocr','edit'].includes(p.from)?p.from:p.method,text:safe(p.text,250000),
   lead:safe(p.lead),custom:safe(p.custom),ack:p.ack===true&&p.method!=='error',score:Number.isFinite(p.score)?Math.round(Math.max(0,Math.min(100,p.score))):0,
   visual:!!p.visual,uncertain:!!p.uncertain,damaged:!!p.damaged};
 });
 if(pages.filter(o=>o.pick).length>60)pages.forEach(o=>o.pick=false);
 return {pages,at:Number.isInteger(m.at)&&m.at>=1&&m.at<=doc.count?m.at:1};
}
