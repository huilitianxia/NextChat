import {make,inspect,revise} from './io.js';
// This Worker processes one request. Emscripten's heap is discarded on termination.
self.onmessage=async ev=>{
 try{
   const {wasm,op,params,source,changes}=ev.data;
   const r=await self.CanopyRhino.default({wasmBinary:wasm,locateFile:()=>self.location.href,print:()=>{},printErr:()=>{}});
   let result;
   if(op==='make')result=make(r,params);
   else if(op==='inspect')result={info:inspect(r,source)};
   else if(op==='revise')result=revise(r,source,changes);
   else throw Error('操作无法识别。');
   const files=result.bin?[result.bin.buffer]:[];
   for(const grp of result.info.buffers||[])files.push(grp.points.buffer,grp.mesh.buffer,grp.lines.buffer);
   self.postMessage(result,files);
 }catch(e){
   const t=String(e?.message||'');self.postMessage({error:/[\u3400-\u9fff]/.test(t)?t.slice(0,200):'读取或写入失败。请使用完整的 3DM 文件并在近期的 Chrome 或 Edge 中重试。'});
 }
};
