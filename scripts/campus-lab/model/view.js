import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {corners,edges,faces,envelope,met} from './design.js';

const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z),from=p=>V(...p);
const up=V(0,0,1);
const axis=[V(1),V(0,1),up];
const dirs={iso:[.67,-1,.53],front:[0,-1,.0001],top:[0,-.0001,1],end:[1,0,.0001]};
const woodgrain=()=>{
 const c=document.createElement('canvas');c.width=768;c.height=80;
 const ctx=c.getContext('2d');ctx.fillStyle='#f7efe5';ctx.fillRect(0,0,768,80);
 let seed=663;const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 for(let i=0;i<176;i++){
   ctx.strokeStyle=rand()>.5?'rgba(109,56,11,.086)':'rgba(255,249,235,.3)';ctx.lineWidth=.2+rand()*1.25;ctx.beginPath();
   const x=rand()*1200-580,y=rand()*80;
   ctx.moveTo(x,y);ctx.bezierCurveTo(x+125,y+rand()*4-2,x+303,y-1.7,x+700,y+rand()*3-1.5);ctx.stroke()
 }
 const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;return t;
};
function projected(c,x,y,z,w,h){
 const p=V(x,y,z).project(c);return [(p.x+1)*w*.5,(1-p.y)*h*.5,p.z];
}
function axes(el,cam){
 const r=cam.matrixWorldInverse.elements,vecs=[[r[0],-r[1],'#be6850','X'],[r[4],-r[5],'#337b66','Y'],[r[8],-r[9],'#46729a','Z']];
 el.innerHTML=vecs.map(([x,y,col,name])=>Math.hypot(x,y)>.08?`<path d="M36 36l${x*21} ${y*21}" stroke="${col}" stroke-width="1.6"/><text fill="${col}" x="${36+x*30}" y="${40+y*30}" font-size="10.5" font-weight="650" text-anchor="middle">${name}</text>`:'').join('')+'<circle cx="36" cy="36" r="2.1" fill="#53584a"/>';
}
const strip='en-US';
function dims(svg,cam,w,h,scene,pt){
 const draw=[];
 const f=(a,b,label,color='#50695f')=>{
   const q=projected(cam,...pt(a),w,h),v=projected(cam,...pt(b),w,h);
   const dx=v[0]-q[0],dy=v[1]-q[1],r=Math.hypot(dx,dy);
   if(r<64||![...q,...v].every(Number.isFinite))return;
   const cx=(q[0]+v[0])*.5,cy=(q[1]+v[1])*.5;
   if(cx<37||cx>w-37||cy<39||cy>h-24)return;
   const tx=dy/r*4,ty=-dx/r*4,sz=Math.max(48,label.length*6.7+13);
   const tick=([x,y])=>`M${x+tx} ${y+ty}l${-2*tx} ${-2*ty}`;
   draw.push(`<g stroke="${color}" stroke-width="1" fill="none"><path d="M${q[0]} ${q[1]} L${v[0]} ${v[1]}" opacity=".65"/><path d="${tick(q)}${tick(v)}"/></g><g transform="translate(${cx} ${cy})"><rect x="${-sz*.5}" y="-10" width="${sz}" height="20" rx="3.5" fill="#fcfbf7" fill-opacity=".95"/><text fill="${color}" x="0" y="4" font-size="11" text-anchor="middle">${label}</text></g>`);
 };
 const [a,b,z]=scene.bbox.min,[x,y,h1]=scene.bbox.max,L=scene.kind==='design'?scene.d.length:x-a,W=scene.kind==='design'?scene.d.width:y-b;
 const size=Math.max(x-a,y-b,h1-z),pad=size*.07,ux=cam.position.x>=0?x+pad:a-pad,uy=cam.position.y<=0?b-pad:y+pad;
 const title=v=>scene.unit==='Millimeters'||scene.kind==='design'?met(v)+' m':v.toLocaleString(strip,{maximumFractionDigits:3});
 const mx=(x+a)/2,my=(y+b)/2,e=scene.kind==='design'?0:z,baseZ=Math.abs(cam.position.z)<.02?z-pad*.67:e;
 f([mx-L/2,uy,baseZ],[mx+L/2,uy,baseZ],title(L));
 f([ux,my-W/2,baseZ],[ux,my+W/2,baseZ],title(W));
 if(h1-e>size*.06){const cx=ux>x?a-pad*.5:x+pad*.5,cy=uy< b?b-pad*.52:y+pad*.52;f([cx,cy,e],[cx,cy,h1],title(h1-e),'#955734')}
 svg.innerHTML=draw.join('');
}
function makeRenderer(canvas){
 try{
   const gl=canvas.getContext('webgl2',{antialias:true,alpha:true,powerPreference:'low-power',premultipliedAlpha:true});
   if(!gl)return null;
   const renderer=new THREE.WebGLRenderer({canvas,context:gl,antialias:true,alpha:true,powerPreference:'low-power'});
   renderer.setClearColor(0x000000,0);
   renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
   renderer.shadowMap.autoUpdate=false;
   return renderer;
 }catch{return null}
}
function boxWithGrain(axisIndex){
 const geo=new THREE.BoxGeometry(),p=geo.attributes.position,uv=geo.attributes.uv,n=geo.attributes.normal;
 for(let i=0;i<p.count;i++){
    const vals=[p.getX(i),p.getY(i),p.getZ(i)],normal=[n.getX(i),n.getY(i),n.getZ(i)];
    if(Math.abs(normal[axisIndex])>.5)continue;
    const end=[0,1,2].find(k=>k!==axisIndex&&Math.abs(normal[k])<.5);
    uv.setXY(i,vals[axisIndex]+.5,vals[end]+.5);
 }
 return geo;
}
export function viewer({container,canvas,labels,compass,notify,onMove}){
 const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-8,8,6,-6,.1,300);
 const renderer=makeRenderer(canvas),ctx=!renderer?canvas.getContext('2d'):null;
 if(!ctx&&!renderer)throw Error('当前浏览器无法创建绘图区。');
 let data,w=1,h=1,plane=1,origin=[0,0,0],sc=1,wire=false,dimension=true,showBase=true,spinning=false,frame=0,needs=true,view='iso',tween=null;
 let zoomRef=1,lastH=0,lastW=0,init=true;
 let parts=[],outside=[],tints={},hidden=new Set(),background=null,displayed=null;
 const box=new THREE.BoxGeometry(),wood=[boxWithGrain(0),boxWithGrain(1)],grain=renderer?woodgrain():null;
 const point=p=>p.map((value,j)=>(value-origin[j])*sc);
 const shared=new Set([box,...wood]);
 camera.up.copy(up);camera.position.set(18,-27,13);camera.lookAt(0,0,0);
 const controls=new OrbitControls(camera,canvas);
 controls.enableDamping=true;controls.dampingFactor=.16;controls.enablePan=true;controls.screenSpacePanning=true;
 controls.rotateSpeed=.69;controls.zoomSpeed=1.05;controls.panSpeed=.9;controls.minPolarAngle=.00005;controls.maxPolarAngle=Math.PI-.03;
 controls.autoRotateSpeed=.88;controls.target.set(0,0,0);controls.minZoom=.16;controls.maxZoom=9;
 const sun=new THREE.DirectionalLight(0xffedd3,2.82);
 if(renderer){
   const ambient=new THREE.HemisphereLight(0xfffcf1,0xdfd7c9,1.66);ambient.position.set(0,0,10);
   const sky=new THREE.DirectionalLight(0xcadfee,.86);sky.position.set(7,12,8);
   sun.position.set(-9,-10,17);sun.castShadow=true;
   sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-16,right:16,bottom:-16,top:16,near:.2,far:65});sun.shadow.camera.updateProjectionMatrix();
   sun.shadow.bias=-.00016;sun.shadow.normalBias=.012;sun.shadow.radius=2.1;
   scene.add(sun,ambient,sky);
 }
 function dirty(){
    needs=true;if(!frame)frame=requestAnimationFrame(paint);
 }
 function manual(){
    if(spinning)setSpin(false);tween=null;view='custom';onMove?.(view,spinning)
 }
 controls.addEventListener('start',manual);controls.addEventListener('change',dirty);
 function clipZoom(z){return THREE.MathUtils.clamp(z,controls.minZoom,controls.maxZoom)}
 function shadow(){
   if(renderer)renderer.shadowMap.needsUpdate=true;dirty()
 }
 function dispose(node){
   if(!node)return;
   const m=new Set(),g=new Set();node.traverse(k=>{if(k.geometry&&!shared.has(k.geometry))g.add(k.geometry);if(k.material)m.add(k.material)});
   node.removeFromParent();g.forEach(a=>a.dispose());m.forEach(a=>a.dispose());
 }
 function ground(){
   dispose(background);background=new THREE.Group();scene.add(background);
   const z=point(data.bbox.min)[2]-.012;
   background.position.z=z;
   if(!renderer)return;
   if(data.kind==='design'){
      const floor=new THREE.Mesh(new THREE.PlaneGeometry(110,110),new THREE.ShadowMaterial({color:0x302f2e,opacity:.235,depthWrite:false}));
      floor.receiveShadow=true;floor.renderOrder=1;background.add(floor);
      // A graded contact band under the stone plinth.
      for(let i=0;i<7;i++){
        const pad=i*.045,shade=new THREE.Mesh(new THREE.PlaneGeometry(sc*(data.d.length+405)+pad,sc*(data.d.width+96)+pad),new THREE.MeshBasicMaterial({color:0x39342c,transparent:true,opacity:.038,depthWrite:false}));
        shade.position.z=.004;shade.renderOrder=2;background.add(shade)
      }
   }
   const unit=data.kind==='design'?1000*sc:1;
   const n=Math.min(145,Math.ceil(46/unit)),vertices=[];
   for(let i=-n;i<=n;i++)vertices.push(-n*unit,i*unit,0,n*unit,i*unit,0,i*unit,-n*unit,0,i*unit,n*unit,0);
   const geom=new THREE.BufferGeometry();
   geom.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
   const grid=new THREE.LineSegments(geom,new THREE.LineBasicMaterial({color:0x596a61,transparent:true,opacity:.097,depthWrite:false}));
   grid.renderOrder=0;background.add(grid);background.visible=showBase;
 }
 function rebuild(){
   dispose(displayed);displayed=new THREE.Group();scene.add(displayed);
   const lmap=new Map(data.layers.map(l=>[l.id,l])),palette=new Map();
   parts=[];outside=[];
   const material=(id,index)=>{
      const layer=lmap.get(id),oak=layer.family==='oak',tone=oak?index%7:0;
      const key=id+'|'+tone;
      if(palette.has(key))return palette.get(key);
      const col=new THREE.Color(tints[id]||layer.color);
      const m=new THREE.MeshStandardMaterial({color:col.multiplyScalar(oak?(1.16+.046*((tone*5)%7-2)):1),map:oak?grain:null,metalness:layer.family==='steel'?.23:.015,roughness:oak?.67:.83,flatShading:true,side:THREE.DoubleSide});
      palette.set(key,m);return m;
   };
   const fg=[];
   if(data.kind==='design'){
      for(const [idx,b] of data.items.entries()){
         const l=lmap.get(b.id);
         if(hidden.has(b.id))continue;
         const points=corners(b).map(point);
         parts.push({points,id:b.id,color:l.color});
         if(!renderer)continue;
         if(!wire){
             const g=l.family==='oak'?wood[b.size[0]>b.size[1]?0:1]:box;
             const mesh=new THREE.Mesh(g,material(b.id,idx));
             mesh.position.set(...point(b.at));mesh.scale.set(...b.size.map(v=>v*sc));
             if(b.angle)mesh.quaternion.setFromAxisAngle(axis[b.axis],b.angle);
             mesh.castShadow=true;mesh.receiveShadow=true;displayed.add(mesh);
         }
         for(const [a,b] of edges)fg.push(...points[a],...points[b]);
      }
      if(renderer&&fg.length){
         const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(fg,3));
         const edge=new THREE.LineSegments(geo,new THREE.LineBasicMaterial({color:0x253d38,transparent:true,opacity:wire?.78:.145,depthWrite:false}));
         edge.renderOrder=3;displayed.add(edge);
      }
   }else{
      for(const x of data.buffers){
         if(hidden.has(x.id))continue;
         const raw=tints[x.id]||lmap.get(x.id).color||'#446c64';
         const col=new THREE.Color(raw);
         if(col.r+col.g+col.b>2.12)col.multiplyScalar(.32);
         for(const kind of ['points','lines','mesh']){
            const src=x[kind];if(!src.length)continue;
            const v=Float32Array.from(src,(n,i)=>(n-origin[i%3])*sc);
            outside.push({kind,v,color:'#'+col.getHexString()});
            if(!renderer)continue;
            const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(v,3));
            if(kind==='points')displayed.add(new THREE.Points(geo,new THREE.PointsMaterial({color:col,size:6,sizeAttenuation:false})));
            if(kind==='lines')displayed.add(new THREE.LineSegments(geo,new THREE.LineBasicMaterial({color:col})));
            if(kind==='mesh'){
               geo.computeVertexNormals();
               displayed.add(new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color:col,side:THREE.DoubleSide,flatShading:true,roughness:.77,wireframe:wire})));
            }
         }
      }
   }
   shadow()
 }
 function drawFlat(){
   if(!ctx)return;
   ctx.clearRect(0,0,w,h);
   const proj=p=>projected(camera,...p,w,h),line=(a,b,col,l=.8)=>{ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.lineWidth=l;ctx.strokeStyle=col;ctx.stroke()};
   const z=point(data.bbox.min)[2];
   if(showBase){
      for(let i=-35;i<=35;i++){
        line(proj([-38,i,z]),proj([38,i,z]),'#71887d26');line(proj([i,-38,z]),proj([i,38,z]),'#71887d26');
      }
   }
   const polys=[];
   for(const item of parts){
      const p=item.points.map(proj);
      for(const side of faces){
         const poly=side.map(k=>p[k]),a=from(item.points[side[0]]),b=from(item.points[side[1]]),c=from(item.points[side[2]]);
         const normal=b.sub(a).cross(c.sub(a)).normalize();
         if(!wire&&normal.dot(camera.position)<0)continue;
         const diffuse=.61+Math.max(0,normal.dot(sun.position.clone().normalize()))*.71;
         const col=new THREE.Color(item.color).multiplyScalar(diffuse);
         polys.push({poly,t:poly.reduce((s,p)=>s+p[2],0)/4,color:'#'+col.getHexString()});
      }
   }
   for(const list of outside){
     const {kind,v,color}=list,n=kind==='mesh'?9:kind==='lines'?6:3;
     for(let j=0;j<v.length&&j<380000;j+=n){
       const a=proj([v[j],v[j+1],v[j+2]]);
       if(n===3){ctx.fillStyle=color;ctx.fillRect(a[0]-2,a[1]-2,5,5);continue}
       const b=proj([v[j+3],v[j+4],v[j+5]]);
       if(n===6){line(a,b,color,1.2);continue}
       const c=proj([v[j+6],v[j+7],v[j+8]]);
       polys.push({poly:[a,b,c],color,t:(a[2]+b[2]+c[2])/3});
     }
   }
   for(const {poly,color} of polys.sort((a,b)=>b.t-a.t)){
     ctx.beginPath();ctx.moveTo(poly[0][0],poly[0][1]);
     for(let k=1;k<poly.length;k++)ctx.lineTo(poly[k][0],poly[k][1]);ctx.closePath();
     if(!wire){ctx.fillStyle=color;ctx.fill()}
     ctx.lineWidth=wire?.8:.38;ctx.strokeStyle=wire?'#24493c93':'#30251069';ctx.stroke();
   }
 }
 function fit(){
   if(!data||w<2||h<2)return;
   const b=envelope(data.bbox.min,data.bbox.max).map(point);
   camera.updateMatrixWorld();const v=b.map(p=>from(p).applyMatrix4(camera.matrixWorldInverse));
   const dx=Math.max(...v.map(p=>p.x))-Math.min(...v.map(p=>p.x));
   const dy=Math.max(...v.map(p=>p.y))-Math.min(...v.map(p=>p.y));
   const roomH=w<650?Math.max(.45,1-112/h):Math.max(.54,1-124/h),roomW=w<520?.79:.82;
   zoomRef=clipZoom(Math.min(w/h*plane*roomW/(dx||.001),plane*roomH/(dy||.001)));
   camera.zoom=zoomRef;camera.updateProjectionMatrix();dirty();
 }
 function resize(){
    const ww=container.clientWidth,hh=container.clientHeight;if(ww<1||hh<1||ww===lastW&&hh===lastH)return;
    lastW=w=ww;lastH=h=hh;
    const pr=Math.min(2,window.devicePixelRatio||1);
    if(renderer){renderer.setPixelRatio(pr);renderer.setSize(w,h,false)}
    else{canvas.width=w*pr;canvas.height=h*pr;ctx.setTransform(pr,0,0,pr,0,0)}
    plane=24;Object.assign(camera,{left:-plane*.5*w/h,right:plane*.5*w/h,top:plane*.5,bottom:-plane*.5});
    camera.updateProjectionMatrix();labels.setAttribute('viewBox','0 0 '+w+' '+h);fit();dirty()
 }
 const observer=new ResizeObserver(resize);observer.observe(container);
 function move(kind,animated=true){
    const dir=from(dirs[kind]||dirs.iso).normalize().multiplyScalar(38);
    view=kind;setSpin(false);
    if(!animated||matchMedia('(prefers-reduced-motion: reduce)').matches){
       tween=null;const damp=controls.enableDamping;controls.enableDamping=false;controls.update();controls.enableDamping=damp;
       controls.target.set(0,0,0);camera.position.copy(dir);camera.lookAt(controls.target);controls.update();fit();
    }else{
       const a=camera.position.clone().sub(controls.target).normalize(),b=dir.clone().normalize();
       const rot=new THREE.Quaternion().setFromUnitVectors(a,b);
       tween={a,rot,target:controls.target.clone(),start:performance.now()};dirty()
    }
    onMove?.(view,spinning);
 }
 function setSpin(v){
    spinning=!!v;controls.autoRotate=spinning;
    if(spinning){tween=null;view='custom';if(camera.position.z>37.5)camera.position.set(4,-12,34)}
    onMove?.(view,spinning);dirty();
 }
 let last=0;
 function paint(stamp){
    frame=0;if(!data||!w||!h)return;
    const dt=Math.min(.1,Math.max(0,(stamp-last)*.001));last=stamp;
    if(tween){
       const t=Math.min(1,(stamp-tween.start)/445),k=t*t*(3-2*t),q=new THREE.Quaternion().slerp(tween.rot,k);
       controls.target.copy(tween.target).multiplyScalar(1-k);
       camera.position.copy(tween.a).applyQuaternion(q).multiplyScalar(38).add(controls.target);
       camera.lookAt(controls.target);fit();if(t>=1)tween=null;
    }
    const changed=controls.update(dt);
    camera.updateMatrixWorld();
    if(needs||changed||spinning||tween){
       if(renderer)renderer.render(scene,camera);else drawFlat();
       axes(compass,camera);
       if(dimension)dims(labels,camera,w,h,data,point);else labels.innerHTML='';
    }
    needs=false;
    if(tween||spinning||changed)dirty();
 }
 function update(doc,options={}){
    const fresh=init||options.fresh;init=false;data=doc;
    const b=doc.bbox;origin=b.min.map((a,k)=>(a+b.max[k])/2);
    const dist=Math.max(...b.max.map((n,k)=>n-b.min[k]));
    sc=18/(dist>1e-12?dist:1);
    if(options.hidden)hidden=options.hidden;
    if(options.tints)tints=options.tints;
    resize();ground();rebuild();
    if(fresh)move('iso',false);else if(view!=='custom'&&!options.layers)fit();
    dirty()
 }
 const perform=command=>{
    if(command in dirs)return move(command);
    if(command==='reset')return move('iso');
    if(command==='spin')setSpin(!spinning);
    if(command==='wire'){wire=!wire;rebuild()}
    if(command==='dim'){dimension=!dimension;dirty()}
    if(command==='base'){showBase=!showBase;background.visible=showBase;dirty()}
    if(command==='closer'||command==='away'){camera.zoom=clipZoom(camera.zoom*(command==='closer'?1.20:1/1.20));camera.updateProjectionMatrix();dirty()}
    return {wire,dim:dimension,base:showBase,spin:spinning};
 };
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();setSpin(false);notify?.('图形设备暂时不可用，可先保存模型。')});
 canvas.addEventListener('webglcontextrestored',()=>{shadow()});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)setSpin(false);else dirty()});
 resize();
 return {perform,update,flat:!renderer,fit,resize};
}
