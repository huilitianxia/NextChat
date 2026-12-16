const data={
 lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
 help:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 0 1 6 0c0 2-3 2.2-3 4m0 3.2v.35',
 plus:'M5 12h14m-7-7v14',arrow:'M4 12h16m-6-6 6 6-6 6',
 replace:'M3 8h17m-4-4 4 4-4 4m5 4H4m4-4-4 4 4 4',
 down:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
 link:'M9 14l6-6M11 5l1-1a5.6 5.6 0 1 1 8 8l-3 3a5 5 0 0 1-6 1m2 3-1 1a5.6 5.6 0 1 1-8-8l3-3a5 5 0 0 1 6-1',
 layers:'m2 8 10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
 eye:'M1.5 12S5 5 12 5s10.5 7 10.5 7S19 19 12 19 1.5 12 1.5 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
 send:'m3 9 18-6-6 18-4-8zM11 13 21 3',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
 close:'m6 6 12 12M6 18 18 6',left:'m15 5-7 7 7 7',right:'m9 5 7 7-7 7',
 expand:'M9 3H3v6m18 0V3h-6M3 15v6h6m6 0h6v-6',
 rotate:'M5 4v6h6m-6 0a8 8 0 1 1-1 5',
 scan:'M8 3H3v5m18 0V3h-5M3 16v5h5m8 0h5v-5M2 12h20M8 8h8m-8 8h5',
 cards:'M5 19H3V5h13v2M7 9h14v12H7zM10 13h7m-7 4h4',
 star:'m12 2 3.1 6.35L22 9.42l-5 4.87L18.1 21 12 17.75 5.85 21 7 14.29 2 9.42l6.9-1.07z',
 check:'m4 12 5.5 6L20 6',pause:'M8 5v14m8-14v14',play:'m6 4 13 8-13 8z',
 edit:'m14 6 4 4M4 20l4-1L21 6l-4-4L4 15z',
 mark:'M5 3h14v18l-7-5-7 5z',copy:'M8 8h12v13H8zM4 16H3V3h12v2',
 doc:'M5 2h9l5 5v15H5zM14 2v6h5M9 12h6m-6 4h6',
 folder:'M3 5h7l2 2h9v12H3z',dot:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
 memory:'M3 6l3-3h13l2 2v16H3zM7 3v6h10V3M7 21v-8h10v8',
 warn:'M12 3 2 20h20zM12 9v4m0 3v.25',up:'M12 16V3m-6 6 6-6 6 6M4 16v5h16v-5'
};
export const icon=k=>`<svg class="ic i-${k}" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="${data[k]||data.doc}"/></svg>`;
export function paint(){
 document.querySelectorAll('i[data-ic]').forEach(i=>i.outerHTML=icon(i.dataset.ic));
 const tag=document.getElementById('illustration');
 let s='<g stroke="#acc5b4" stroke-width=".65" fill="none" opacity=".58">';
 for(let x=0;x<520;x+=23)s+=`<path d="M${x} 0V255"/>`;
 for(let y=0;y<255;y+=23)s+=`<path d="M0 ${y}H520"/>`;
 s+='</g><g stroke="#115c52" stroke-width="1.5" fill="none"><path d="M2 219H142L436 87V60M28 223V43L155 18 247 34 347 27 465 47V219H509" stroke-width="2.8"/>';
 for(let i=0;i<13;i++){
   const x=144+23*i,y=219-i*10.35;
   s+=`<path d="M${x} ${y}v-10.35h23v10.35zM${x+12} ${y-11}v-6l-7-1m8-5v9" fill="#dbeade"/><path d="M${x+23} ${y}V219" opacity=".5"/>`;
 }
 s+='<path d="M155 18v12l90 15m5-1 96-7 1-10M28 56l98-20M6 228h503M86 218v-28m-8 0h16M42 43V219M52 42V219M62 37V219"/></g>';
 s+='<g stroke="#cf5a37" fill="none">';
 for(let i=0;i<9;i++){
    let r=20+i*10;s+=`<path d="M${86+r*.13} ${177-r*.99} A${r} ${r} 0 0 1 ${86+r*.98} ${177+r*.19}" stroke-width="${1.6-i*.1}"/>`;
 }
 s+='<path d="M86 177 305 40 406 79M86 177 406 79" stroke-width="1.65" stroke-dasharray="5 4"/><circle cx="86" cy="177" r="5.2" fill="#cf5a37"/><circle cx="406" cy="79" r="3.5" fill="#cf5a37"/></g>';
 tag.innerHTML=s;
}
