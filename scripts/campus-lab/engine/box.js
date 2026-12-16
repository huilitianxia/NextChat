import {ungzip} from 'pako';
import {downloadStatic} from './download.js';
const memo=new Map();
export function bytes(b64){
  const t=atob(b64.trim()),a=new Uint8Array(t.length);
  for(let i=0;i<t.length;i++)a[i]=t.charCodeAt(i);
  return a;
}
export async function getPacked(path,notify){
  const key=path?.match(/^(?:\.|\.\.\/(?:model|study|studio))\/assets\/[a-z0-9_-]+\.([a-f0-9]{12})\.bin$/)?.[1];
  if(!key)throw Error("这个版本缺少工具资源，请刷新或使用离线包。");
  for(let attempt=0;attempt<2;attempt++){
    let invalid=false;
    try{
      const data=await downloadStatic(path,{reload:!!attempt,progress:typeof notify==="function"?notify:null});
      invalid=true;
      const actual=await digest(data);
      if(actual&&actual.slice(0,12)!==key)throw Error("mismatch");
      return ungzip(data);
    }catch(e){
      if(attempt)throw Error(invalid||e?.message==="mismatch"?
        "组件下载不完整。请刷新后再试，或在校园工作台首页准备电脑离线包。":
        "暂时连不上工具站。请检查网络后再试，或在校园工作台首页准备电脑离线包。");
    }
    await pauseFor(500);
  }
}
export async function asset(key,notify){
  if(!/^[a-z0-9_-]+$/.test(key))throw Error('资源名无效');
  const b=document.getElementById('file-'+key);
  if(b)return ungzip(bytes(b.textContent));
  const link=document.querySelector('meta[name="file-'+key+'"]');
  if(!link||!/^\.\/assets\/[a-z0-9.-]+\.bin$/.test(link.content))throw Error('缺少本机资源 '+key);
  return getPacked(link.content,notify);
}
export async function moduleFile(k){
  if(memo.has(k))return memo.get(k);
  const load=(async()=>{
    const uri=URL.createObjectURL(new Blob([await asset(k)],{type:'text/javascript'}));
    try{return await import(uri)}finally{URL.revokeObjectURL(uri)}
  })();
  memo.set(k,load);try{return await load}catch(e){memo.delete(k);throw e}
}
export function save(name,data,type='application/octet-stream'){
  const filename=name.replace(/[\\/:*?"<>|\u0000-\u001f\u202a-\u202e]/g,'_');
  const a=document.createElement('a'),u=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type}));
  a.href=u;a.download=filename;a.rel='noopener';document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(u),30000);
}
export async function sendToClipboard(text){
  try{await navigator.clipboard.writeText(text);return true}catch{}
  const el=document.createElement('textarea');el.value=text;el.style.cssText='position:fixed;opacity:0;left:0;top:0;width:1px;height:1px';
  const root=document.querySelector('dialog[open]')||document.body;root.appendChild(el);el.focus();el.select();el.setSelectionRange(0,text.length);
  let ok=false;try{ok=document.execCommand('copy')}catch{}el.remove();return ok;
}
export const pauseFor=(ms=12)=>new Promise(r=>setTimeout(r,ms));
export async function digest(buf){
  if(!globalThis.crypto?.subtle)return '';
  const sum=await globalThis.crypto.subtle.digest('SHA-256',buf);
  return [...new Uint8Array(sum)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
export const el=id=>document.getElementById(id);
export const esc=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
export const safeBase=s=>s.replace(/\.[^.]+$/,'').slice(0,75).trim()||'课件';
export function deadline(job,ms,reason){
  let timer;
  return Promise.race([job,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(reason)),ms)})]).finally(()=>clearTimeout(timer));
}
export function trimHan(text){
  return text.replace(/([\u3400-\u9fff])[\t ]+(?=[\u3400-\u9fff，。：、？！；）])/g,'$1').replace(/([（，、。？！：；]) +(?=[\u3400-\u9fff])/g,'$1').trim();
}
