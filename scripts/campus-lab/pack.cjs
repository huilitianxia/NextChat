const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),crypto=require('node:crypto'),es=require('esbuild');
const base=__dirname,out=process.env.LAB_OUT?path.resolve(process.env.LAB_OUT):path.join(base,'release'),modules=path.join(base,'node_modules');
const file=p=>fs.readFileSync(path.resolve(base,p));
const get=p=>file(path.join(modules,p));
const b64=b=>b.toString('base64');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const gzip=b=>z.gzipSync(b,{level:8});
const sources={};
function vendors(name){
 if(name==='model')return {modelworker:Buffer.from(es.buildSync({absWorkingDir:base,tsconfigRaw:{compilerOptions:{}},entryPoints:['model/worker.js'],format:'iife',bundle:true,charset:'utf8',minify:true,target:'es2021',write:false}).outputFiles[0].contents),module:require('./bindings.cjs')(get('rhino3dm/rhino3dm.module.js')),rhino:get('rhino3dm/rhino3dm.wasm')};
 const cmaps={};
 for(const dir of ['cmaps','standard_fonts']){
   for(const n of fs.readdirSync(path.join(modules,'pdfjs-dist',dir)))if(!n.toLowerCase().startsWith('license'))cmaps[n]=b64(get('pdfjs-dist/'+dir+'/'+n));
 }
 return {
  pdf:get('pdfjs-dist/legacy/build/pdf.min.mjs'),pdfworker:Buffer.from(es.transformSync(get('pdfjs-dist/legacy/build/pdf.worker.min.mjs'),{format:'iife',minify:true,legalComments:'inline',target:'es2021'}).code),
  cmaps:Buffer.from(JSON.stringify(cmaps)),
  ocr:get('tesseract.js/dist/tesseract.esm.min.js'),ocrworker:get('tesseract.js/dist/worker.min.js'),
  simd:get('tesseract.js-core/tesseract-core-simd.wasm.js'),scalar:get('tesseract.js-core/tesseract-core.wasm.js'),
  cn:get('@tesseract.js-data/chi_sim/4.0.0_best_int/chi_sim.traineddata.gz'),
  en:get('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'),
  slidesdemo:file('portal/fixtures/curve-report.pptx'),
  demo:file('build/sample.pdf')
 };
}
function wrap(name,offline,folder,inputs){
 const src=path.resolve(base,name);
 const js=es.buildSync({absWorkingDir:base,tsconfigRaw:{compilerOptions:{}},entryPoints:[path.join(src,'main.js')],format:'iife',bundle:true,
    define:name==='study'?{__POCKET_ASSETS__:JSON.stringify(require('./studio/pocket-build.cjs'))}:{},
    target:['chrome101','safari16.4','firefox113'],minify:true,charset:'utf8',legalComments:'inline',write:false}).outputFiles[0].text;
 const template=fs.readFileSync(path.join(src,'index.html'),'utf8');
 const html=name==='probe'?template:require('./portal/navigation.cjs')(template,name,!offline);
 const css=fs.readFileSync(path.join(src,'styles.css'),'utf8');
 let files='',meta='';
 const csp="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:; child-src blob:; img-src data: blob:; style-src 'unsafe-inline'; font-src data: blob:; base-uri 'none'; object-src 'none'; form-action 'none'; connect-src "+(offline?"blob: data:":"'self' blob: data:");
 for(const [key,item] of Object.entries(inputs)){
   const b=gzip(item);
   if(offline)files+=`<script type="application/octet-stream" id="file-${key}">${b64(b)}</script>\n`;
   else{
      const rel=`assets/${key}.${sha(b).slice(0,12)}.bin`;
      fs.mkdirSync(path.join(folder,'assets'),{recursive:true});
      fs.writeFileSync(path.join(folder,rel),b);
      meta+=`<meta name="file-${key}" content="./${rel}">\n`;
   }
 }
 const packed=html.replace('<!--policy-->',()=>`<meta http-equiv="Content-Security-Policy" content="${csp}">${meta}`)
  .replace('/*style*/',()=>css).replace('<!--files-->',()=>files).replace('/*script*/',()=>js.replace(/<\/script/gi,'<\\/script'));
 if(/%%ASSET%|<!--files-->|\/\*script\*\//.test(packed))throw Error('slots');
 if(offline)return packed;
 // The network can pause after the controls arrive but before the inline
 // application script. Keep layout measurable (including WebGL) without
 // advertising a file picker or other controls until handlers are attached.
 const bootCss=[
   '#lab-start{position:fixed;inset:0;display:grid;place-content:center;text-align:center;gap:10px;color:#185f55;background:#f6f7f1;font-size:15px;z-index:9999}',
   '#lab-start~*{visibility:hidden!important;pointer-events:none!important}',
   '#lab-start strong:before{content:"";display:inline-block;vertical-align:1px;width:9px;height:9px;background:#bb603b;border-radius:50%;margin-right:10px}',
   '#lab-start a{font-size:13px;color:inherit;text-underline-offset:3px}'
 ].join('\n');
 const label=name==='study'?'课件研读':'犀牛模型台';
 const boot='<div id="lab-start" role="status"><strong>正在打开'+label+'…</strong><noscript>请启用 JavaScript 后刷新。</noscript><a href="">重新加载</a></div>';
 const entry=packed.replace('</style>',()=>bootCss+'</style>').replace('<body>',()=>'<body>'+boot);
 const end=entry.lastIndexOf('</script>');
 if(end<0||!entry.includes(boot))throw Error('Missing startup boundary');
 return entry.slice(0,end)+'\n;document.getElementById("lab-start").remove();\n'+entry.slice(end);
}
function run(name,filename){
 const quick=process.argv.includes('--quick'),experiment=name==='probe';
 const folder=experiment?path.join(base,'build'):out,web=path.join(base,'build/site',name);
 fs.mkdirSync(folder,{recursive:true});
 const a=vendors(name);
 if(!experiment)a.notices=Buffer.from(require('./notices.cjs')(name));
 if(!experiment&&!quick){
   fs.mkdirSync(web,{recursive:true});const code=wrap(name,false,web,a);
   fs.writeFileSync(path.join(web,'index.html'),code);
   console.log(name,'first page',Buffer.byteLength(code),'bytes');
 }
 const packed=wrap(name,true,folder,a);
 const dest=path.join(folder,filename);fs.writeFileSync(dest,packed);
 console.log(filename,Buffer.byteLength(packed),sha(packed));
}
if(process.argv.includes('--probe'))run('probe','test.html');
else{
 if(!process.argv.includes('--model'))run('study','课件研读.html');
 if(!process.argv.includes('--study'))run('model','犀牛模型台.html');
}
