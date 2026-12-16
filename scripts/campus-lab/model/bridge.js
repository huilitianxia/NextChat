import {asset,deadline} from '../engine/box.js';
let resources;
export async function call(op,fields={}){
 const [code,lib,wasm]=await (resources??=Promise.all(['modelworker','module','rhino'].map(asset)).catch(e=>{resources=null;throw e}));
 const uri=URL.createObjectURL(new Blob([lib,'\n;\n',code],{type:'text/javascript'}));let w;
 try{
   w=new Worker(uri);
   return await deadline(new Promise((resolve,reject)=>{
     w.onmessage=e=>e.data?.error?reject(Error(e.data.error)):resolve(e.data);
     w.onerror=e=>{e.preventDefault();reject(Error('本机 3DM 引擎未能正常工作。请检查文件，或换用新版浏览器。'))};
     w.postMessage({op,wasm,...fields});
   }),35000,'这份模型处理超时。请先选出要用的对象，再另存为较小的 3DM。');
 }finally{w?.terminate();URL.revokeObjectURL(uri)}
}
