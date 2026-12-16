// A deterministic source-based reading guide. No answer is invented and no
// course-specific vocabulary is required for topic selection.
import {plain,slice,protect,range} from './notes.js';
const aim=/(学习目标|教学目标|学习要求|要求掌握|重点|难点|小结|总结|应掌握|注意|归纳|结论|关键|易错|考点|review|important|summary|learning objectives?)/i;
const term=/(称为|定义|是指|用来|指的是|表示|特点|原理|分为|分类|原因|差异|区别|条件|主要|关系|相同|计算|影响|法则|适用|等于|导致|目的|方法|结论|假定|意味着|定理|关键|指令|公式|性质|\bis a\b|\bmeans\b|\bdefined\b|\btheorem\b)/i;
const reject=/^(封面|目录|谢谢|感谢|课程安排|参考文献|版权声明|致谢|课前签到|references|contents|thank you|appendix)/i;
function ranked(e){
 const t=e.title,s=e.brief;
 let r=(e.p.star?75:0)+(e.p.grade===-1?70:0)+(aim.test(t+' '+s)?19:0);
 if(term.test(s))r+=7;
 if(e.flags.includes('公式'))r+=3;
 if(s.length>12&&s.length<107)r+=4;
 if(s.includes(t))r+=2;
 if(reject.test(t)||s.includes('可用正文较少'))r-=24;
 if(e.needs&&(e.p.uncertain||e.p.score<70&&e.p.from==='ocr'))r-=3;
 return r;
}
const clean=s=>protect(plain(s||''));
const key=s=>clean(s).toLowerCase().replace(/[\p{P}\s0-9]/gu,'');
function listForSection(c){
 const used=new Set(),chosen=[];
 const all=c.list.filter(e=>e.usable),important=all.filter(e=>e.p.star||e.p.grade===-1);
 const count=Math.max(Math.min(4,important.length),Math.min(3,Math.ceil(all.length*.34)));
 const rest=all.map(e=>({e,r:ranked(e)}));
 // Diversify across the chapter and avoid repeating a boilerplate sentence.
 while(chosen.length<count&&rest.length){
   let best=0,val=-Infinity;
   for(const [i,v] of rest.entries()){
     const id=key(v.e.brief);if(id.length>=6&&used.has(id)&&!v.e.p.star)continue;
     const proximity=chosen.length?Math.min(...chosen.map(p=>Math.abs(p.p.n-v.e.p.n))):0;
     const score=v.r+Math.min(4,proximity)*1.2;
     if(score>val){best=i;val=score}
   }
   if(!Number.isFinite(val))break;
   const {e}=rest.splice(best,1)[0];used.add(key(e.brief));chosen.push(e);
 }
 chosen.sort((a,b)=>a.p.n-b.p.n);
 const marks=all.filter(e=>e.flags.includes('公式')||e.formula);
 const exercises=all.filter(e=>e.prompt);
 const weight=e=>ranked(e)+(/[?？]|(如何|说明|解释|比较|举例|例子|为什么|试着|画出|哪些|能否|判断|分析|列举|计算|写出)/.test(e.prompt)?35:0)+(chosen.includes(e)?0:10);
 const test=exercises.sort((a,b)=>weight(b)-weight(a))[0];
 return {name:clean(c.label),span:range(c.start,c.end),picks:chosen,question:test,formulas:marks};
}
export function reviewGuide(book){
 const entries=book.entries;
 const flagged=entries.filter(e=>e.p.star||e.p.grade===-1);
 const goals=entries.filter(e=>e.usable&&aim.test(e.title+' '+e.brief));
 const chapters=book.chapters.map(listForSection);
 const formula=entries.filter(e=>e.usable&&(e.formula||e.flags.includes('公式')));
 const fig=entries.filter(e=>e.flags.includes('图表'));
 return {chapters,flagged,goals,formula,fig};
}
export const shortTitle=e=>slice(clean(e.title),44);
export const tagline=e=>[e.p.star?'重点':'',e.p.grade===-1?'再学':'',e.needs?'待核':''].filter(Boolean).join(' · ');
export function safeBrief(e){
 if(!e.usable)return '请打开原件检查这一页。';
 const f=e.formula||e.flags.includes('公式'),note=slice(clean(e.brief),120);
 if(e.p.from==='ocr'&&!e.p.ack&&f&&/[=＝≠≤≥∑√∫±×÷]/.test(note))return '扫描页含计算式，先对照原图核对符号。';
 return note;
}
export function formulaBrief(e){
 if(e.p.from==='ocr'&&!e.p.ack)return '扫描页，符号请看原图。';
 if(e.formula)return slice(clean(e.formula),96);
 if(/[=＝≈∑≤≥±∫]/.test(e.brief))return safeBrief(e);
 return '可能涉及计算，请看原页。';
}
