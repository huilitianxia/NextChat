const fs=require('node:fs'),path=require('node:path');
const read=key=>fs.readFileSync(path.join(__dirname,key),'utf8').replace(/\r/g,'').trim();
const lic=key=>read('licenses/'+key+'.txt');
const mod=key=>read('node_modules/'+key);
const version=k=>JSON.parse(mod(k+'/package.json')).version;
const notices=name=>{
 const notes=[];
 const add=(h,s)=>notes.push('--- '+h+' ---\n\n'+s);
 add('校园工作台 · '+(name==='study'?'课件研读':name==='studio'?'专业工作室':'犀牛模型台'),'第三方组件与原许可如下。离线页包含已压缩的依赖和资源，网页包按需加载。');
 if(name==='study'){
   add('PDF.js '+version('pdfjs-dist')+' · Tesseract.js '+version('tesseract.js')+' · Tesseract.js-core '+version('tesseract.js-core')+' · Tesseract OCR · tessdata_fast · idb-keyval',
    'Apache-2.0\nhttps://github.com/mozilla/pdf.js\nhttps://github.com/naptha/tesseract.js\nhttps://github.com/naptha/tesseract.js-core\nhttps://github.com/tesseract-ocr/tessdata_fast\nhttps://github.com/jakearchibald/idb-keyval\nThe PDF worker is repackaged as a classic worker. The OCR wrapper accepts embedded language data and maps the initialization names to the packaged language codes.\n\n'+mod('pdfjs-dist/LICENSE'));
   for(const f of ['cmaps/LICENSE','standard_fonts/LICENSE_FOXIT','standard_fonts/LICENSE_LIBERATION'])add('PDF.js '+f,mod('pdfjs-dist/'+f));
   add('Noto Sans SC · NextChat Document SC · sample subset',lic('NextChatDocumentSC'));
   add('Tesseract.js bundles',mod('tesseract.js/dist/tesseract.min.js.LICENSE.txt')+'\n'+mod('tesseract.js/dist/worker.min.js.LICENSE.txt'));
   add('Leptonica',lic('lept'));
   add('JSZip '+version('jszip'),mod('jszip/LICENSE.markdown').split('GPL version 3')[0].trim());
   add('@tesseract.js-data/eng and chi_sim · 1.0.0 · package wrappers', 'https://github.com/naptha/tessdata\nMIT License\nCopyright (c) Balearica and contributors\n\n'+mod('buffer/LICENSE').split('Permission is hereby').map((v,i)=>i?'Permission is hereby'+v:'').join(''));
   for(const key of ['buffer','base64-js','ieee754','regenerator-runtime','bmp-js','zlibjs','wasm-feature-detect','immediate','lie','inherits','util-deprecate','readable-stream','string_decoder','safe-buffer','core-util-is','process-nextick-args','setimmediate']){
     const n=fs.readdirSync(path.join(__dirname,'node_modules',key)).find(f=>/^licen[cs]e/i.test(f));
     if(n)add(key,mod(key+'/'+n));
   }
   const a=mod('isarray/README.md'),i=a.search(/## License|^License$/im);if(i>=0)add('isarray',a.slice(i));
 }else{
   if(name==='studio'){
     add('PptxGenJS '+version('pptxgenjs'),mod('pptxgenjs/LICENSE'));
     add('Tesseract.js '+version('tesseract.js')+' · Tesseract Core '+version('tesseract.js-core')+' · eng tessdata','Apache-2.0\nhttps://github.com/naptha/tesseract.js\nhttps://github.com/tesseract-ocr/tessdata_fast\nThe English data is loaded from bundled bytes.\n'+mod('tesseract.js/LICENSE.md'));
     add('Tesseract.js bundles',mod('tesseract.js/dist/tesseract.min.js.LICENSE.txt')+'\n'+mod('tesseract.js/dist/worker.min.js.LICENSE.txt'));
     add('Leptonica',lic('lept'));
     add('JSZip '+version('jszip'),mod('jszip/LICENSE.markdown').split('GPL version 3')[0].trim());
     for(const key of ['lie','immediate','inherits','readable-stream','string_decoder','safe-buffer','core-util-is','setimmediate','util-deprecate','process-nextick-args']){
       const f=fs.readdirSync(path.join(__dirname,'node_modules',key)).find(n=>/^licen[cs]e/i.test(n));
       if(f)add(key,mod(key+'/'+f));
     }
     const a=mod('isarray/README.md'),i=a.search(/## License|^License$/im);if(i>=0)add('isarray',a.slice(i));
   }else add('Three.js '+version('three')+' · OrbitControls',mod('three/LICENSE'));
   add('rhino3dm.js '+version('rhino3dm')+' · WASM',lic('rhino')+'\n\nThe two generic invokers in the generated Emscripten wrapper are compiled as static closures to support CSP. See bindings.cjs. The rhino3dm.wasm binary is unmodified.');
   add('OpenNURBS',lic('opennurbs'));
 }
 add('Emscripten',lic('emscripten'));
 add('pako '+version('pako')+' · zlib',mod('pako/LICENSE')+'\n\n'+mod('pako/lib/zlib/inflate.js').split('\n').slice(2,20).join('\n'));
 return notes.join('\n\n')+'\n';
};
module.exports=notices;
