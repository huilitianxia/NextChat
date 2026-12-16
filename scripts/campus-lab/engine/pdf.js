import {asset,bytes,digest,deadline,moduleFile,pauseFor,trimHan} from './box.js';
let fontData=null,lib=null,pending=null;
async function font(key){
  const table=await (fontData??=asset('cmaps').then(b=>JSON.parse(new TextDecoder().decode(b))).catch(e=>{fontData=null;throw e}));
  if(!Object.hasOwn(table,key))throw Error('没有可用的字体映射');
  return bytes(table[key]);
}
class Maps{async fetch({name}){return {isCompressed:true,cMapData:await font(name+'.bcmap')}}}
class Fonts{async fetch({filename}){return font(filename)}}
async function pdfjs(){
 if(lib)return lib;
 if(pending)return pending;
 pending=Promise.all([moduleFile('pdf'),asset('pdfworker')]).then(([api,bin])=>{
    api.GlobalWorkerOptions.workerSrc=URL.createObjectURL(new Blob([bin],{type:'text/javascript'}));
    lib=api;return api;
 }).finally(()=>pending=null);
 return pending;
}
const lineChars=t=>t.replace(/[^\u3400-\u9fffA-Za-z0-9]/g,'').length;
export function clean(t){
  return t.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\uFFFD\uE000-\uF8FF\u202a-\u202e\u2066-\u2069]/g,'').split(/\r?\n/).map(s=>trimHan(s.replace(/[ \t]+/g,' '))).filter(Boolean).join('\n');
}
export function readable(t){
  const n=t.replace(/\s/g,'');
  const bad=n.match(/[\x00-\x1F\x7F-\x9F\uFFFD\uE000-\uF8FF]/g)?.length||0;
  return !bad||bad/n.length<.03;
}
function extract(items,view){
 const rows=[];let cur=null;let lead='';
 const H=view.height,W=view.width;
 for(const t of items){
    if(typeof t.str!=='string'||!t.str.trim())continue;
    const m=t.transform;
    let x=m[4],y=m[5];const h=Math.abs(t.height||m[3]||m[0]||10);
    if(view.convertToViewportPoint)[x,y]=view.convertToViewportPoint(x,y);
    if(!cur||Math.abs(cur.y-y)>Math.max(2,h*.46)||x<cur.x-h*.38||x-cur.end>W*.09){
       cur={x,y,h,s:'',end:x};rows.push(cur);
    }
    const gap=x-cur.end;
    const needSpace=cur.s&&(gap>h*.27||/[a-zA-Z0-9]$/.test(cur.s)&&/^[a-zA-Z0-9]/.test(t.str)&&gap>h*.11);
    cur.s+=(needSpace?' ':'')+t.str;cur.h=Math.max(cur.h,h);cur.end=x+t.width;
 }
 const raw=rows.map(r=>r.s).join('\n'),damaged=!readable(raw);
 const lines=rows.map(r=>({...r,s:clean(r.s)})).filter(r=>r.s);
 const sizes=lines.filter(t=>t.s.length>=2).map(t=>t.h).sort((a,b)=>a-b);
 const typical=sizes[Math.floor(sizes.length/2)]||10;
 const headlines=lines.filter(t=>t.y>=-.05*H&&t.y<H*.55&&t.s.length<=90&&lineChars(t.s)>=2&&!/^(?:[\d .\/-]|[pP])+$/.test(t.s)).sort((a,b)=>b.h-a.h||a.y-b.y);
 if(headlines.length&&(headlines[0].h>1.08*typical||headlines[0].y<H*.27))lead=headlines[0].s;
 const middle=lines.filter(t=>t.y>H*.1&&t.y<H*.9&&t.x<W*.97).map(t=>t.s).join(' ');
 return {text:damaged?'':clean(raw),lead:damaged?'':lead,damaged,body:lineChars(middle)};
}
async function inspect(page){
 const view=page.getViewport({scale:1}),ops=lib.OPS;
 let extracted;
 try{extracted=extract((await page.getTextContent()).items,view)}
 catch{extracted={text:'',damaged:true,body:0,lead:''}}
 let bitmap=false,drawing=0,painted=false,full=false,heavy=false,unknown=false;
 try{
    const items=await page.getOperatorList();
    const pics=new Set([ops.paintImageXObject,ops.paintInlineImageXObject,ops.paintImageXObjectRepeat,ops.paintImageMaskXObject,ops.paintInlineImageXObjectGroup,ops.paintImageMaskXObjectGroup].filter(Number.isInteger));
    const stack=[];let matrix=[1,0,0,1,0,0];
    for(let i=0;i<items.fnArray.length;i++){
       const id=items.fnArray[i],a=items.argsArray[i];
       if(id===ops.save){stack.push(matrix);continue}
       if(id===ops.restore){matrix=stack.pop()||[1,0,0,1,0,0];continue}
       if(id===ops.transform){matrix=lib.Util.transform(matrix,a);continue}
       if(id===ops.constructPath||id===ops.stroke||id===ops.shadingFill)drawing++;
       if(pics.has(id)){
         bitmap=true;painted=true;
         const area=Math.abs(matrix[0]*matrix[3]-matrix[1]*matrix[2])/(view.width*view.height);
         const w=a?.[1]||a?.[0]?.width||0,h=a?.[2]||a?.[0]?.height||0;
         if(area>.57)full=true;
         if(area>.19||w*h>460000)heavy=true;
       }
    }
 }catch{unknown=true}
 const letters=lineChars(extracted.text);
 const needs=extracted.damaged||!letters||((bitmap||drawing>12||unknown)&&(letters<24||extracted.body<10))||full&&letters<70||heavy&&extracted.body<25;
 return {...extracted,needs,bitmap,full,visual:heavy||drawing>=36,empty:!unknown&&!extracted.damaged&&!letters&&!painted&&drawing===0};
}
export const maxBytes=100*1024*1024;
export async function openPDF(file,onPhase=()=>{}){
 if(!file.size||file.size>maxBytes)throw Error(file.size?'文件超过 100 MB，请先分册导入。':'文件为空，请重新选择。');
 const buf=await file.arrayBuffer();
 if(!new TextDecoder().decode(buf.slice(0,1024)).includes('%PDF-'))throw Error('未找到有效的 PDF 文件头。请先把课件导出为 PDF。');
 onPhase('正在读取目录');
 const [pdf,hash]=await Promise.all([pdfjs(),digest(buf).catch(()=>'')]);
 const port=new Worker(pdf.GlobalWorkerOptions.workerSrc);
 const failure=new Promise((_,reject)=>{port.addEventListener('error',()=>reject(Error('没有成功加载本地 PDF 引擎。请使用新版浏览器重试。')),{once:true})});
 const worker=new pdf.PDFWorker({port});
 const task=pdf.getDocument({worker,data:new Uint8Array(buf),isEvalSupported:false,enableXfa:false,disableAutoFetch:true,useWorkerFetch:false,stopAtErrors:false,
    isOffscreenCanvasSupported:false,maxImageSize:60000000,CMapReaderFactory:Maps,StandardFontDataFactory:Fonts,cMapPacked:true});
 try{
    const doc=await deadline(Promise.race([task.promise,failure]),60000,'打开超时，请检查文件。');
    if(!doc.numPages||doc.numPages>1000)throw Error('请选择 1 至 1,000 页的 PDF。超长教材可以先按册导入。');
    let outline={};
    try{
       const entries=await doc.getOutline();
       for(const item of (entries||[]).slice(0,100)){
           try{
             const d=typeof item.dest==='string'?await doc.getDestination(item.dest):item.dest;
             const n=Number.isInteger(d?.[0])?d[0]+1:await doc.getPageIndex(d[0])+1;
             const name=clean(item.title||'').slice(0,80);
             if(n>=1&&n<=doc.numPages&&name)outline[n]=name;
           }catch{}
       }
    }catch{}
    const locks=new Map();
    let stopped=false;
    const use=(i,fn)=>{
      const job=(locks.get(i)||Promise.resolve()).catch(()=>{}).then(async()=>{
         if(stopped)throw Error('课件已关闭');
         const page=await doc.getPage(i);
         try{return await fn(page)}finally{page.cleanup()}
      });
      locks.set(i,job);return job.finally(()=>{if(locks.get(i)===job)locks.delete(i)});
    };
    const draw=(i,side=1640,rotate=0)=>use(i,async page=>{
       const rot=((rotate+page.rotate)%360+360)%360;
       const orig=page.getViewport({scale:1,rotation:rot}),edge=Math.max(orig.width,orig.height);
       if(!Number.isFinite(edge)||edge<.5||Math.min(orig.width,orig.height)<.5)throw Error('页面尺寸异常');
       const v=page.getViewport({scale:side/edge,rotation:rot}),c=document.createElement('canvas');
       c.width=Math.ceil(v.width);c.height=Math.ceil(v.height);
       const context=c.getContext('2d',{alpha:false,willReadFrequently:true});
       if(!context)throw Error('浏览器画布不可用');
       const render=page.render({canvasContext:context,viewport:v,background:'#ffffff',annotationMode:0});
       try{await deadline(render.promise,45000,'页面绘制超时');return c}
       catch(e){render.cancel();release(c);throw e}
    });
    return {count:doc.numPages,hash,outline,name:file.name,size:file.size,draw,inspect:i=>use(i,inspect),
      async close(){stopped=true;await Promise.allSettled([...locks.values()]);try{await task.destroy()}finally{worker.destroy();port.terminate()}}};
 }catch(e){
   await task.destroy().catch(()=>{});worker.destroy();port.terminate();
   if(e?.name==='PasswordException')throw Error('这个 PDF 已加密。请先使用原密码解锁后再打开。');
   if(e?.name==='InvalidPDFException')throw Error('PDF 内容损坏或不完整，请重新导出。');
   throw e;
 }
}
export function release(c){if(c){c.width=c.height=0}}
export function blank(c){
 const ctx=c.getContext('2d'),pix=ctx.getImageData(0,0,c.width,c.height).data;
 let dark=0,step=c.width*c.height>500000?12:4;
 for(let i=0;i<pix.length;i+=step){if(pix[i]+pix[i+1]+pix[i+2]<678)dark++;if(dark>70)return false}
 return true;
}
export async function compressPage(doc,p,rotation=0){
 let side=2040;
 for(let j=0;j<4;j++){
   const c=await doc.draw(p,side,rotation);
   try{
     for(const quality of [.88,.79,.69]){
         const b=await new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('图片编码失败')),'image/jpeg',quality));
         if(b.size<=342*1024)return new Uint8Array(await b.arrayBuffer());
     }
   }finally{release(c)}
   side=Math.floor(side*.78);await pauseFor();
 }
 throw Error('第 '+p+' 页图片较复杂，请单独导出后裁剪。');
}
