import {asset,deadline,moduleFile} from './box.js';
import {clean} from './pdf.js';
import {proofreader} from './headings.js';
let serial=0;
function supportsSIMD(){
 try{return WebAssembly.validate(Uint8Array.of(0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,10,1,8,0,65,0,253,15,253,98,11))}catch{return false}
}
const resource=data=>URL.createObjectURL(new Blob([data],{type:'text/javascript'}));
export function reader(progress=()=>{}){
 let worker=null,creating=null,dropped=false,urls=[],rejectNow=null,lastFault='';
 const ticket=++serial;
 const checkHeading=proofreader(()=>dropped);
 function cleanup(){for(const uri of urls)URL.revokeObjectURL(uri);urls=[]}
 async function init(){
    if(worker)return worker;if(creating)return creating;
    creating=(async()=>{
       progress('加载本地文字识别',0);
       const seen=new Map();
       const load=key=>asset(key,n=>{
         if(dropped)return;
         seen.set(key,n);
         const size=Array.from(seen.values()).reduce((a,b)=>a+b,0);
         progress('加载识别组件 '+(size/1e6).toFixed(1)+' MB',0);
       });
       const [mod,core,w,cn,en]=await Promise.all([moduleFile('ocr'),load(supportsSIMD()?'simd':'scalar'),load('ocrworker'),load('cn'),load('en')]);
       if(dropped)throw Error('识别已取消');
       // Tesseract 6 accepts language objects in loadLanguage, but initialize joins
       // their data buffers as names. Pass only the language codes for that job.
       const wiring=`
       self.TesseractCore=TesseractCore;
       self.addEventListener('message',({data:m})=>{
          if(m?.action==='initialize'&&Array.isArray(m.payload?.langs)){
            m.payload.langs=m.payload.langs.map(v=>typeof v==='string'?v:v.code)
          }
       });
       `;
       const path=resource(new Blob([core,'\n;',wiring,'\n',w]));urls.push(path);
       const trigger=new Promise((_,reject)=>{rejectNow=reject});
       const go=mod.default.createWorker([{code:'chi_sim',data:cn},{code:'eng',data:en}],1,{
           workerBlobURL:false,cacheMethod:'none',workerPath:path,corePath:path+'#local.js',
           logger:m=>{if(!dropped&&m.status==='recognizing text')progress('本机识别',m.progress)},
           errorHandler:e=>{lastFault=String(e).slice(0,140);if(rejectNow)rejectNow(Error('文字识别引擎初始化失败'))}
       });
       go.then(w=>{if(dropped)w.terminate()}).catch(()=>{});
       try{worker=await deadline(Promise.race([go,trigger]),45000,'本地识别未能启动，请换用近期的 Chrome 或 Edge。')}
       finally{rejectNow=null;cleanup()}
       if(dropped){await worker.terminate();throw Error('识别已取消')}
       await worker.setParameters({user_defined_dpi:'200',preserve_interword_spaces:'0',tessedit_pageseg_mode:'3'});
       return worker;
    })();
    return creating;
 }
 return {
   id:ticket,
   async read(c,mode='3'){
     const w=await init();if(dropped)throw Error('已取消');
     const trigger=new Promise((_,reject)=>{rejectNow=reject});
     try{
       const {data}=await deadline(Promise.race([w.recognize(c,{tessedit_pageseg_mode:mode},{text:true,blocks:true}),trigger]),60000,'本页识别超时');
       const lines=(data.blocks||[]).flatMap(b=>b.paragraphs||[]).flatMap(v=>v.lines||[]).map(l=>({s:clean(l.text),h:l.bbox.y1-l.bbox.y0,y:l.bbox.y0,box:l.bbox,score:l.confidence})).filter(l=>l.s.length>=2&&l.y<c.height*.52&&l.s.length<80);
       lines.sort((a,b)=>b.h-a.h||a.y-b.y);
       let text=clean(data.text||''),lead=lines[0]?.s||'',uncertain=false;
       // Re-read prominent headings at a scale closer to the body text.
       if(lines.length&&lines[0].h>=30&&lead.length<=45&&/[\u3400-\u9fff]/.test(text)&&lines[0].y<c.height*.43){
          const v=lines[0],pad=Math.round(v.h*.17),{x0,y0,x1,y1}=v.box;
          const fix=document.createElement('canvas'),k=31/(y1-y0);
          fix.width=Math.min(2250,Math.ceil((x1-x0+2*pad)*k)+24);fix.height=57;
          const ctx=fix.getContext('2d',{alpha:false});
          ctx.fillStyle='#fff';ctx.fillRect(0,0,fix.width,fix.height);ctx.imageSmoothingQuality='high';
          ctx.drawImage(c,x0-pad,y0-pad,x1-x0+2*pad,y1-y0+2*pad,12,7,fix.width-24,43);
          try{
             const t=await deadline(w.recognize(fix,{tessedit_pageseg_mode:'7'},{text:true}),15000,'标题校对超时');
             const alt=clean(t.data.text||'').replace(/\n/g,' ');
             if(alt&&alt!==lead){
                uncertain=true;
                const match=await checkHeading(c,v.box,lead,alt,Math.max(v.score,t.data.confidence));
                const quality=s=>/[一-龥]/.test(s)?0:-8;
                if(match){text=text.replace(lead,()=>match);lead=match}
                else if((t.data.confidence+quality(alt)>v.score+quality(lead)+.1||(/^[A-Z]{3,}$/.test(lead)&&/[一-龥]/.test(alt)))&&alt.length<=1.65*lead.length+3&&alt.length>=lead.length*.52){
                    text=text.replace(lead,()=>alt);lead=alt;
                }
             }
             if(typeof window!=='undefined'&&window.__OCR_TRIAL)console.log('line',v.s,v.score,alt,t.data.confidence,lead);
          }finally{fix.width=fix.height=0}
       }
       progress('本机识别',1);
       return {text,uncertain,score:Math.max(0,Math.round(data.confidence||0)),lead};
     }finally{rejectNow=null}
   },
   get fault(){return lastFault},
   async close(){
     dropped=true;if(rejectNow)rejectNow(Error('已停止识别'));cleanup();
     if(worker){const w=worker;worker=null;await w.terminate().catch(()=>{})}
   }
 };
}
