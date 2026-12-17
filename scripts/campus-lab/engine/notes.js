// Extractive only. A source page has one immutable physical number even if it is blank.
import {clean} from './pdf.js';
export const range=(a,b)=>a===b?String(a):a+'–'+b;
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const slice=(s,n)=>Array.from(s).length<=n?s:Array.from(s).slice(0,n-1).join('')+'…';
export const plain=s=>clean(s||'').replace(/\s+/g,' ').trim();
const norm=s=>s.toLowerCase().replace(/[\s。；：·、，？！\.,!?/\\（）()｜|_\-–—“”"']/g,'');
export const formulaRe=/[=＝≈∑√≤≥±→⇒∫∂^×÷α-ωλΔΩπ]|(?:^|\s)\d+(?:\.\d+)?\s*[+\-*/]\s*\d|(?:公式|推导|计算题|方程|矩阵|代入|定律)/i;
const picRe=/(如图|图示|下图|上图|见图|图中|图例|图表|表格|下表|读表|曲线|坐标轴|测点表|剖面|平面图|示意图|示意|对照表|流程图|参见表|figure\s*\d|table\s*\d)/i;
const secretRe=/(?:sk-[A-Za-z0-9_\-]{18,}|gh[pousr]_[A-Za-z0-9]{25,}|-----BEGIN [^-\n]*PRIVATE KEY-----|(?:api[_ -]?key|secret|access_token|password)\s*[=:]\s*[^\s]{8,})/gi;
export function protect(text){return text.replace(secretRe,'[已遮挡疑似密钥]')}
export function publicText(page){return protect(page.text||'')}
const chapterPattern=/^(?:[I1|l■•· ]{0,3}|[\u3400-\u9fff]\s*)?(第\s*[零〇一二三四五六七八九十百0-9]{1,5}\s*[章节讲篇单元课部]|(?:chapter|unit|lesson|module|part)\s*(?:\d{1,3}|[ivx]{1,6})\b)[\s.·、:：—-]*(.*)$/i;
const refHeader=/^(?:p(?:age)?\.?\s*)?\d{1,4}(?:\s*[\/／|]\s*\d{1,4}|\s*of\s*\d{1,4})?\s*$/i;
const sentence=s=>s.replace(/^(?:\d{1,2}[.、]\s+|[•●▶■☐◆★➊*·]\s*|[-–—]\s+)/,'').replace(/([一-龥])\s+([?;!,])/g,'$1$2').trim();
const lineOk=s=>/[\p{L}\d]/u.test(s)&&!refHeader.test(s)&&!/^[-—=•\s一]+$/.test(s);
const chapter=s=>{
  if(!s||s.length>95)return null;
  const m=s.match(chapterPattern);if(!m)return null;
  return {id:m[1].replace(/\s+/g,' ').trim(),title:m[2].trim()};
};
function suppress(lines){
 const c=new Map(),tails=new Map();
 for(const x of lines){
   const head=x.slice(0,2).map(chapter).find(Boolean);
   if(head){
     const t=head.title;
     for(let i=5;i<=Math.min(36,t.length-2);i++){
        const piece=t.slice(-i);if(!tails.has(piece))tails.set(piece,new Set());tails.get(piece).add(head.id);
     }
   }
   if(x.length<3)continue;
   for(const row of new Set([x[0],x[1],...x.slice(-2)])){
      const s=norm(row.replace(/[\s\d|Iil\/／.-]{2,}$/,''));
      if(s.length>2&&s.length<=65)c.set(s,(c.get(s)||0)+1);
   }
 }
 return {
   repeated:s=>(c.get(norm(s.replace(/[\s\d|Iil\/／.-]{2,}$/,'')))||0)>=Math.max(4,lines.length*.28),
   trim:t=>{
     let match='';
     for(let n=5;n<=Math.min(36,t.length-2);n++){
        const tail=t.slice(-n);if((tails.get(tail)?.size||0)>=3)match=tail;
     }
     return (match?t.slice(0,-match.length):t).trim();
   }
 };
}
// Numbers from an OCR table and an axis unit are not chapter headings.
const axisLabel=/^.{1,16}[（(]\s*(?:ms|s|min|h|d|hr|°c|k|m[lL]?|mm|nm|mV|V|[mk]?Hz|[km]?Pa|[μu]?g|mg|kg|%|(?:[μum]?g|m?mol)\s*\/\s*[ml]?L)\s*[）)]$/i;
const titleOkay=s=>s&&lineOk(s)&&/\p{L}/u.test(s)&&!axisLabel.test(s)&&!chapter(s)&&s.length<=84&&!/^(?:思考|练习)[题\s：:]/.test(s)&&!/[。、；]$/.test(s);
const rank=(s,i,title)=>{
 const len=s.replace(/\s/g,'').length;
 let q=5/(1+i*.46);
 if(len<6)q-=6;else if(len>13&&len<120)q+=4;
 if(/定义|称为|原因|结论|叫作|表示|常用|分类|区别|指的是|主要|需要|用于|影响|导致|特征|例如|相同|可得|可以|要求|注意|条件|关系|包括|特点|(?:\bis\b|\bare\b|\bmeans\b)/i.test(s))q+=3;
 if(/[？?]$|^(思考|讨论|作业|练习|提问|例题|问题)\s*/.test(s))q-=5;
 if(title.length>=2&&s.includes(title))q+=2.5;
 if(formulaRe.test(s)&&len<=22)q-=2;
 if(len<40&&(s.match(/[一-龥A-Za-z]/g)?.length||0)<4)q-=3;
 return q;
};
function headingVotes(labels){
 const votes=new Map();
 for(const t of labels.filter(Boolean)){const k=norm(t);const row=votes.get(k)||{name:t,n:0};row.n++;votes.set(k,row)}
 return [...votes.values()].sort((a,b)=>b.n-a.n||a.name.length-b.name.length)[0]?.name||'';
}
export function outline(pages,bookmarks={}){
 const finished=pages.filter(p=>p?.method);
 const lines=finished.map(p=>p.text?.split(/\n+/).map(sentence).filter(lineOk)||[]);
 const remove=suppress(lines.filter(l=>l.length));
 let cursor=-1,chapters=[],entries=[],section=null,boundaries=0;
 const rankedHeadings=lines.map((rows,i)=>{
    const h=rows.slice(0,2).map(chapter).find(Boolean);
    if(h)h.title=remove.trim(h.title);
    return h;
 });
 const titles={};
 for(let i=0;i<lines.length;i++){
    const head=rankedHeadings[i];
    if(head)(titles[head.id]??=[]).push(head.title);
 }
 for(const label of Object.keys(titles))titles[label]=headingVotes(titles[label]);
 const known=Object.keys(bookmarks).length>=2||Object.keys(titles).length>1;
 for(const p of pages){
   if(!p?.method)continue;
   cursor++;
   const raw=lines[cursor],head=rankedHeadings[cursor];
   const heading=bookmarks[p.n];
   const tag=heading?'b'+p.n:head&&!Object.keys(bookmarks).length?head.id:'';
   const label=heading||(head?titles[head.id]||head.id:'');
   const ll=raw.filter((line,j)=>!chapter(line)&&!(j<2||j>=raw.length-2?remove.repeated(line):false));
   const lead=p.lead||'';
   let title=p.custom||((titleOkay(lead)&&(!remove.repeated(lead)||[...ll].includes(lead)))?lead:ll.slice(0,3).find(titleOkay))||label;
   if(!title){
     const readable=ll.find(t=>/\p{L}/u.test(t)&&!axisLabel.test(t));
     title=readable?slice(readable,32):p.method==='error'?'本页未读出':p.method==='blank'?'空页或图页':'请核对原页';
   }
   title=slice(title,64);
   // Keep report provenance in the source and skip it when selecting a takeaway.
   const body=ll.filter(x=>norm(x)!==norm(title)&&x.length>1&&!/^(?:两列数据作图|标准曲线|药时曲线)\s*\/.*校园工作台$/.test(x));
   let parts=[];
   for(const line of body){
     const bits=line.length>132?line.split(/(?<=[。！？；])|\s+(?=[A-Z][a-z]{2,}\s)/):[line];
     for(const v of bits)if(v.trim())parts.push(v.trim());
   }
   const score=parts.map((s,i)=>({s,i,r:rank(s,i,title)})).sort((a,b)=>b.r-a.r);
   const high=score[0]?.s||'';
   let brief=high?slice(high,156):p.method==='error'?'该页解析失败，可以单独重试。':p.method==='blank'?'没有提取到可读的文字，查看原页确认内容。':'本页可用正文较少，建议对照原页。';
   if(!high&&raw.length===1&&p.text&&p.text.length>35)brief=slice(p.text.replace(/\n/g,' '),150);
   const formula=parts.find(t=>/[=＝≈∑√≤≥±∫]/.test(t)&&t.length<96&&t!==high&&!/^-/.test(t))||'';
   const prompt=parts.find(t=>/[?？]$|^(思考|自测|练习|请回答)\s*/.test(t)&&t!==high&&t.length<150);
   const flags=[];
   if(p.method==='error')flags.push('读取失败');
   else if(p.method==='blank'||!p.text)flags.push('未读出正文');
   else{
     if(p.damaged)flags.push('文字层异常');
     if(p.uncertain&&!p.custom)flags.push('标题待核');
     if(p.method==='ocr'&&p.score<79)flags.push('识别不稳');
     if(p.text.replace(/\s/g,'').length<18||!high)flags.push('文字很少');
     const meaningful=ll.join('\n');
     if(formulaRe.test(meaningful))flags.push('公式');
     if(picRe.test(meaningful)||p.visual&&p.method!=='ocr')flags.push('图表');
     if(protect(p.text)!==p.text)flags.push('疑似密钥');
   }
   const entry={p,title,brief,formula,prompt:prompt?.replace(/^(?:思考|练习|自测)(?:[：: ”“]+|(?=[\u3400-\u9fff]{5,}))/,'')||'',flags,needs:flags.length>0&&!p.ack,usable:!!p.text&&p.method!=='error'&&p.method!=='blank'};
   entries.push(entry);
   if(!section||section.end+1!==p.n||tag&&tag!==section.tag||section.list.length>=(known?12:7)){
      if(tag&&tag!==section?.tag)boundaries++;
      const carry=(!tag||tag===section?.tag)&&section&&known&&section.end+1===p.n;
      section={tag:tag||(carry?section.tag:''),label:carry?(section.base+'（续）'):label||title,base:carry?section.base:label||title,start:p.n,end:p.n,list:[]};
      chapters.push(section);
   }
   section.end=p.n;entry.section=chapters.length-1;section.list.push(entry);
 }
 const need=entries.filter(t=>t.needs);
 const missing=entries.filter(t=>!t.usable);
 return {entries,chapters,need,missing,boundaries,total:pages.length,done:finished.length,read:entries.length-missing.length,
          ocr:finished.filter(p=>p.from==='ocr').length,native:finished.filter(p=>p.from==='text').length,
          checked:finished.filter(p=>p.ack).length,pending:pages.filter(p=>!p.method).map(p=>p.n)};
}
export function listRanges(values){
 const a=[...new Set(values)].sort((a,b)=>a-b),out=[];
 for(let j=0;j<a.length;j++){const left=a[j];while(a[j+1]===a[j]+1)j++;out.push(range(left,a[j]))}
 return out.join('、')||'无';
}
export function metaSummary(book){
 return '共 '+book.total+' 页，已处理 '+book.done+' 页，可读 '+book.read+' 页，待核对 '+book.need.length+' 页';
}
export const places=sections=>listRanges(sections.map(e=>e.p.n));
export function stateLabel(p){
 if(!p.method)return '未处理';
 return {error:'读取失败',blank:'无可用文字',edit:'已校订',ocr:'扫描识别',text:'文字层'}[p.method]||'未处理';
}
export const citation=e=>'第 '+e.p.n+' 页';
export function quiz(e){
 const base=e.brief,title=e.title.replace(/[《》]/g,'');
 if(e.usable&&title.length>=2&&title.length<23&&base.includes(title)&&!base.includes('可用正文较少')){
    return {question:base.split(title).join('＿＿＿'),answer:title+'。'+base};
 }
 return {question:'关于「'+title+'」，原页的主要观点是什么？',answer:base};
}
export function safeName(t){return protect(t||'').replace(/[\r\n\t]/g,' ').trim()}
