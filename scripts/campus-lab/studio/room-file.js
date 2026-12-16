import {ungzip} from 'pako';
import {asset,deadline} from '../engine/box.js';
import {save} from './base.js';
let engine;
async function readResource(name){
 if(document.getElementById('file-'+name))return asset(name);
 const address=__ROOM_LINKS__[name];
 if(!/^\.\.\/model\/assets\/(module|rhino)\.[a-f0-9]{12}\.bin$/.test(address||''))throw Error('缺少模型资源。');
 const r=await fetch(address,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
 if(!r.ok)throw Error('未能加载模型工具。联网后可再试，或使用离线包。');
 return ungzip(new Uint8Array(await r.arrayBuffer()));
}
export async function downloadModel(plan,ctx){
 ctx.notice('正在准备教室模型，首次使用需要加载 3DM 工具…');
 const [lib,wasm]=await (engine??=Promise.all(['module','rhino'].map(readResource)).catch(e=>{engine=null;throw e}));
 const uri=URL.createObjectURL(new Blob([lib,'\n;\n',__ROOM_WORKER__],{type:'text/javascript'}));
 let worker;
 try{
   worker=new Worker(uri);
   const bin=await deadline(new Promise((resolve,reject)=>{
      worker.onerror=e=>{e.preventDefault();reject(Error('3DM 生成未完成，请用新版浏览器重试。'))};
      worker.onmessage=e=>e.data?.error?reject(Error(e.data.error)):resolve(e.data.bin);
      worker.postMessage({wasm,plan});
   }),45000,'模型生成超时，请使用电脑浏览器重试。');
   if(!ctx.current(ctx.session))return;
   save('声学教室-'+plan.L+'x'+plan.W+'x'+plan.H+'m.3dm',bin);
   ctx.notice('已校验 '+plan.boxes.length+' 个实体。请在 Rhino 中隐藏 03_Ceiling 图层查看室内。');
 }finally{worker?.terminate();URL.revokeObjectURL(uri)}
}
