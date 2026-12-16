import {build,key,corners,limits,edges,faces as rectangles,shift,envelope} from './design.js';
const zero='00000000-0000-0000-0000-000000000000';
export const maxSize=48*1024*1024;
const nameRx=/[\u0000-\u001f\u007f<>:"/\\|?*\u202a-\u202e]/;
const triplet=p=>p&&p.length===3&&Array.from(p).every(x=>Number.isFinite(x)&&Math.abs(x)<1e13);
const validBounds=b=>b&&b.isValid&&triplet(b.min)&&triplet(b.max)&&b.min.every((v,k)=>v<=b.max[k]);
const rgb=s=>({r:parseInt(s.slice(1,3),16),g:parseInt(s.slice(3,5),16),b:parseInt(s.slice(5,7),16),a:255});
const hex=c=>'#'+[c.r,c.g,c.b].map(n=>Math.max(0,Math.min(255,n)).toString(16).padStart(2,'0')).join('');
const codeName=(enumType,v)=>Object.keys(enumType).find(k=>enumType[k]?.value===v)||'Other';
const vector=i=>[0,1,2].map(k=>Number(k===i));
function open(r,b){
 if(!b||b.length>maxSize||b.length<128||!new TextDecoder().decode(b.slice(0,32)).startsWith('3D Geometry File Format'))throw Error('没有找到完整的 3DM 文件头。请用 Rhino 保存的 .3dm 文件。');
 let doc;
 try{doc=r.File3dm.fromByteArray(b)}catch{}
 if(!doc)throw Error('文件损坏或版本不兼容。请尝试由 Rhino 另存为 7 或 8 版。');
 if(doc.objects().count>8500||doc.layers().count>500)throw Error('对象或图层较多。请选中需要的部分后另存，建议每次不超过 8,500 个对象及 500 层。');
 return doc;
}
function bytes(r,doc,ver){
 const opt=new r.File3dmWriteOptions();opt.version=ver;opt.saveUserData=true;
 const bin=doc.toByteArrayOptions(opt);
 if(!bin?.length)throw Error('写入失败。未改动源文件。');
 return new Uint8Array(bin);
}
function layersOf(doc){
 const lt=doc.layers(),layers=[];
 for(let i=0;i<lt.count;i++){
    const l=lt.get(i);if(!l)throw Error('图层表缺失。');
    layers.push({index:i,id:l.index,uuid:l.id,name:l.name||'图层 '+(i+1),parent:l.parentLayerId,color:hex(l.color),shown:l.visible,locked:l.locked,count:0});
 }
 return layers;
}
function header(r,doc){
 return {archive:doc.archiveVersion,unit:codeName(r.UnitSystem,doc.settings().modelUnitSystem.value),layers:layersOf(doc),count:doc.objects().count};
}
function samePoints(actual,plan,tol=.0001){
 if(actual.length!==plan.length)return false;
 return plan.every(p=>actual.some(q=>p.every((v,i)=>Math.abs(q[i]-v)<tol)));
}
function checkTemplate(r,doc,info){
 const s=doc.strings().getvalue(key);
 if(!s||s.length>1400||info.unit!=='Millimeters')return;
 let plan;
 try{plan=build(JSON.parse(s))}catch{return}
 if(info.count!==plan.items.length||info.layers.length!==plan.layers.length)return;
 for(const x of info.layers){
    const y=plan.layers[x.id];if(!y||y.name!==x.name||y.color!==x.color||!x.shown||x.locked||x.parent!==zero)return;
 }
 const objects=doc.objects(),expected=new Map(plan.items.map(p=>[p.uid,p]));
 for(let i=0;i<objects.count;i++){
    const o=objects.get(i),a=o.attributes(),g=o.geometry(),id=a.getUserString('campus.part'),part=expected.get(id);
    if(!part||a.name!==part.name||!a.visible||a.layerIndex!==part.id||g.objectType.value!==r.ObjectType.Brep.value||!g.isValid||!g.isSolid||g.faces().count!==6)return;
    const v=g.vertices();if(v.count!==8)return;
    const pts=Array.from({length:8},(_,j)=>v.get(j).location);
    if(!samePoints(pts,corners(part)))return;
    const e=g.edges();if(e.count!==12)return;
    for(let j=0;j<12;j++)if(!e.get(j).isLinear())return;
    expected.delete(id);
 }
 if(expected.size)return;
 return {kind:'design',d:plan.d,solids:plan.items.length,checkedVertices:8*plan.items.length,bbox:plan.bbox};
}
export function make(r,params){
 const plan=build(params),doc=new r.File3dm(),s=doc.settings();
 s.modelUnitSystem=r.UnitSystem.Millimeters;s.modelAbsoluteTolerance=.01;s.modelAngleToleranceDegrees=1;
 doc.applicationName='廊下 · 3DM 模型台';doc.applicationDetails='Parametric pavilion study. Concept geometry only.';
 doc.strings().set(key,JSON.stringify(plan.d));
 const lt=doc.layers(),objects=doc.objects();
 for(const desc of plan.layers){
    const l=new r.Layer();l.name=desc.name;l.color=rgb(desc.color);
    if(lt.add(l)!==desc.id)throw Error('建立图层失败。');
    l.delete();
 }
 for(const item of plan.items){
    const a=new r.ObjectAttributes();a.layerIndex=item.id;a.name=item.name;a.setUserString('campus.part',item.uid);
    const b=new r.BoundingBox(item.size.map(v=>-v*.5),item.size.map(v=>v*.5));
    const g=r.Brep.createFromBoundingBox(b);
    if(item.angle)g.rotate(item.angle,vector(item.axis),[0,0,0]);g.translate(item.at);
    if(!g.isValid||!g.isSolid)throw Error('实体生成校验失败。请调整参数。');
    const id=objects.addBrep(g,a);
    if(!id||id===zero)throw Error('无法添加实体。');
    b.delete();g.delete();a.delete();
 }
 const bin=bytes(r,doc,7),again=open(r,bin),info=header(r,again),ok=checkTemplate(r,again,info);
 if(!ok||info.archive!==70)throw Error('回读时实体、单位或尺寸不符，已停止导出。');
 return {bin,info:{...info,...ok}};
}
function reason(doc,h){
 if(![50,60,70,80].includes(h.archive))return '仅对 Rhino 5 至 8 的简单模型开放图层另存。';
 if(h.count===0||h.count>2600)return '可另存的范围是 1 至 2,600 个对象。';
 if(doc.instanceDefinitions().count||doc.embeddedFiles().count||doc.materials().count||doc.groups().count||doc.namedViews().count||doc.bitmaps().count)return '含块、材质、群组、命名视图或嵌入文件，保留为只读。';
 if(h.layers.some(l=>l.locked||l.parent!==zero||!l.shown))return '分层、锁定或隐藏的图层在这里保持只读。';
 const plug=doc.plugInData();
 for(let i=0;i<plug.count;i++)if(plug.get(i)?.constructor?.name!=='File3dmRdkDocumentData')return '含专用插件数据，保留为只读。';
 return '';
}
const simple=['Point','Curve','Brep','Mesh','Extrusion'];
function geometryLimit(r,o,g){
 const a=o.attributes(),type=codeName(r.ObjectType,g.objectType.value);
 if(!simple.includes(type)||!a.visible||a.isInstanceDefinitionObject||a.groupCount||a.url||a.mode.value!==0||!g.isValid)return '部分对象需用桌面 Rhino 处理，保持只读。';
 return '';
}
// Read only a bounded preview. The outbound file always uses the complete original bytes.
function prism(brep,grp){
 const list=brep.vertices(),fs=brep.faces(),e=brep.edges();
 if(list.count!==8||e.count!==12||fs.count!==6||!brep.isSolid)return false;
 const a=list.get(0),p=a.location;
 if(!a.edgeIndices||a.edgeIndices.length!==3)return false;
 const origin=[];for(let i=0;i<8;i++)origin.push(list.get(i).location);
 for(let i=0;i<12;i++)if(!e.get(i).isLinear())return false;
 for(let i=0;i<6;i++)if(!fs.get(i).isPlanar())return false;
 const near=(a,b)=>Math.hypot(...shift(a,b,-1))<1e-7;
 const basis=a.edgeIndices.map(id=>{const l=e.get(id);return shift(near(l.pointAtStart,p)?l.pointAtEnd:l.pointAtStart,p,-1)});
 const lens=basis.map(v=>Math.hypot(...v));if(lens.some(v=>v<1e-7))return false;
 const dot=(a,b)=>a.reduce((n,v,j)=>n+v*b[j],0);
 for(let i=0;i<3;i++)for(let j=i+1;j<3;j++)if(Math.abs(dot(basis[i],basis[j]))>lens[i]*lens[j]*1e-7)return false;
 const [u,v,w]=basis;
 const footprint=[p,shift(p,u),shift(shift(p,u),v),shift(p,v)];
 const pts=footprint.concat(footprint.map(a=>shift(a,w)));
 if(!samePoints(pts,origin,1e-7))return false;
 for(const [a,b,c,d] of rectangles)grp.mesh.push(...pts[a],...pts[b],...pts[c],...pts[a],...pts[c],...pts[d]);
 return true;
}
function preview(r,doc,h){
 const groups=new Map(h.layers.map(l=>[l.id,{id:l.id,lines:[],points:[],mesh:[]}]));
 const boxes=[],byId=new Map(h.layers.map(k=>[k.id,k]));
 let limit=145000,approx=0,lost=0,wire=0,solid=0;
 let why=reason(doc,h),types={};
 const line=(set,a,b)=>{if(!triplet(a)||!triplet(b))return false;set.lines.push(...a,...b);return true};
 function putCurve(c,set){
    const straight=c.isLinear(),n=straight?1:Math.min(88,Math.max(18,c.spanCount*4)),[a,b]=c.domain;
    if(limit<n)return false;
    let t=c.pointAtStart,ok=false;
    for(let j=1;j<=n;j++){const v=j===n?c.pointAtEnd:c.pointAt(a+(b-a)*j/n);if(line(set,t,v))ok=true;t=v}
    limit-=n;return ok;
 }
 function mesh(m,set){
   if(!m)return false;
   const vertices=m.vertices(),faces=m.faces(),n=faces.count;
   if(n<1||n*2>limit)return false;
   const arr=[];
   for(let j=0;j<n;j++){
      const ids=faces.get(j),a=vertices.get(ids[0]),b=vertices.get(ids[1]),c=vertices.get(ids[2]),d=vertices.get(ids[3]);
      if(![a,b,c,d].every(triplet))return false;
      arr.push(...a,...b,...c);if(ids[2]!==ids[3])arr.push(...a,...c,...d);
   }
   limit-=2*n;for(const a of arr)set.mesh.push(a);return true;
 }
 const objects=doc.objects();
 for(let i=0;i<objects.count;i++){
   const o=objects.get(i);let g,attr,type='Other',b,grp,layer;
   try{
     g=o.geometry();attr=o.attributes();type=codeName(r.ObjectType,g.objectType.value);
     why=why||geometryLimit(r,o,g);const j=attr.layerIndex;grp=groups.get(j);layer=byId.get(j);
     if(layer)layer.count++;
     b=g.getBoundingBox();
   }catch{why='存在无法读取的对象。'}
   types[type]=(types[type]||0)+1;
   if(!layer||!validBounds(b)){lost++;why=why||'存在无法定位的对象。';continue}
   if(!attr.visible||attr.isInstanceDefinitionObject){lost++;continue}
   boxes.push(b.min,b.max);let ok=false;
   try{
     if(type==='Point'&&triplet(g.location)){grp.points.push(...g.location);ok=true}
     else if(type==='Curve')ok=putCurve(g,grp);
     else if(type==='Mesh')ok=mesh(g,grp);
     else if(type==='Extrusion')ok=mesh(g.getMesh(r.MeshType.Render),grp);
     else if(type==='Brep'){
        if(g.isSolid)solid++;
        const faces=g.faces(),edge=g.edges();
        if(faces.count&&faces.count<=400&&limit>0){
           const before=grp.mesh.length;ok=true;
           for(let j=0;j<faces.count;j++)if(!mesh(faces.get(j).getMesh(r.MeshType.Render),grp)){ok=false;break}
           if(!ok)grp.mesh.length=before;
        }
        if(!ok&&limit>12&&prism(g,grp)){limit-=12;ok=true}
        if(!ok&&edge.count&&edge.count<1500&&limit>0){
            const before=grp.lines.length;
            ok=true;
            for(let j=0;j<edge.count;j++)if(!putCurve(edge.get(j),grp)){ok=false;break}
            if(ok)wire++;else grp.lines.length=before;
        }
     }
   }catch{}
   if(!ok){
     approx++;
     const p=envelope(b.min,b.max);
     for(const [i,j] of edges)line(grp,p[i],p[j]);
   }
 }
 if(!boxes.length)throw Error('没有可预览的几何对象。请选中有内容的可见图层后另存 .3dm。');
 const bbox=limits(boxes);
 const buffers=Array.from(groups.values(),s=>({id:s.id,points:new Float64Array(s.points),mesh:new Float64Array(s.mesh),lines:new Float64Array(s.lines)}));
 return {kind:'external',bbox,wire,approx,lost,solid,why,types,buffers};
}
export function inspect(r,bin){
 const doc=open(r,bin),h=header(r,doc);
 let preset;
 try{preset=checkTemplate(r,doc,h)}catch{}
 if(preset)return {...h,...preset};
 const ext=preview(r,doc,h);
 if(bin.length>18*1024*1024)ext.why='文件大于 18 MB，保留为只读。';
 return {...h,...ext};
}
function strict(r,doc,info){
 const msg=reason(doc,info);if(msg)throw Error(msg);
 const objects=doc.objects();const map=new Map();let used=0;
 for(let i=0;i<objects.count;i++){
    const o=objects.get(i),g=o.geometry(),a=o.attributes(),issue=geometryLimit(r,o,g);
    if(issue||!a.id||a.id===zero||map.has(a.id))throw Error(issue||'对象编号不完整或重复，无法安全地生成副本。');
    const code=JSON.stringify(g.encode());used+=code.length;
    if(used>41000000)throw Error('几何较复杂。为避免丢失信息，这份文件仅供预览。');
    const body=JSON.stringify([g.objectType.value,a.layerIndex,a.name,a.getUserStrings(),a.colorSource.value,a.objectColor,a.materialIndex,a.visible]);
    map.set(a.id,body+'|'+code);
 }
 return map;
}
const texts=d=>{const t=d.strings(),a=[];for(let i=0;i<t.count;i++)a.push(JSON.stringify(t.get(i)));return JSON.stringify(a.sort())};
export function revise(r,bin,choices){
 if(bin.length>18*1024*1024)throw Error('大文件仅支持查看。');
 const doc=open(r,bin),h=header(r,doc),prior=strict(r,doc,h),table=doc.layers();
 const labels=new Set(),beforeText=texts(doc);
 if(!Array.isArray(choices)||choices.length!==h.layers.length)throw Error('图层数量不符。');
 for(const l of h.layers){
    const next=choices[l.index];
    if(next.id!==l.id||!next.name||typeof next.name!=='string'||next.name.trim()!==next.name||next.name.length>72||nameRx.test(next.name)||labels.has(next.name.toLowerCase())||!/^#[0-9a-f]{6}$/i.test(next.color))throw Error('请检查图层名称是否为空、重复、超过 72 字或含有特殊符号。');
    labels.add(next.name.toLowerCase());
    const dest=table.get(l.index);
    if(next.name!==l.name)dest.name=next.name;
    if(next.color!==l.color)dest.color=rgb(next.color);
 }
 const data=bytes(r,doc,h.archive/10),read=open(r,data),info=header(r,read),after=strict(r,read,info);
 const same=info.archive===h.archive&&info.unit===h.unit&&beforeText===texts(read)&&info.layers.length===choices.length&&after.size===prior.size&&
    info.layers.every(l=>l.uuid===h.layers[l.index].uuid&&l.name===choices[l.index].name&&l.color===choices[l.index].color.toLowerCase())&&[...prior].every(([id,s])=>after.get(id)===s);
 if(!same)throw Error('回读时图层、原几何、编号、单位或属性不一致。未输出副本，请用桌面 Rhino 修改。');
 return {bin:data,info:{...info,kind:'external',verified:prior.size}};
}
