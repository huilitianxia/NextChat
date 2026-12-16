// All lengths in millimetres. The viewer and the native model use the same Z-up solids.
export const key='campus.canopy.v1';
export const specs=[
 ['length','廊架长度',6400,26000,100,'m'],
 ['width','屋面宽度',3600,9000,100,'m'],
 ['height','檐下基准',2600,5100,50,'m'],
 ['wave','起伏高度',0,3100,50,'m'],
 ['count','格栅数量',19,85,1,'片']
];
export const options=[
 {title:'潮汐',length:16400,width:6400,height:2950,wave:2100,count:51,seat:true,finish:0},
 {title:'庭院',length:8800,width:7700,height:3200,wave:800,count:31,seat:true,finish:1},
 {title:'长岸',length:23900,width:5100,height:3250,wave:2700,count:73,seat:false,finish:2}
];
export const finishes=[
 {title:'蜜色木',roof:'#bd7438',metal:'#35474a',seat:'#a85828'},
 {title:'浅榉木',roof:'#dea571',metal:'#6d7470',seat:'#bd8756'},
 {title:'烟熏木',roof:'#8e5639',metal:'#3c3d42',seat:'#a5653d'}
];
export function canonical(v){
 if(!v||typeof v!=='object')throw Error('无法解释这份模型的参数。');
 const q={};
 for(const [k,,lo,hi,step] of specs){
   if(!Number.isInteger(v[k])||v[k]<lo||v[k]>hi||(v[k]-lo)%step!==0)throw Error('参数超出本模型可用范围。');
   q[k]=v[k];
 }
 if(!Number.isInteger(v.finish)||!finishes[v.finish]||typeof v.seat!=='boolean')throw Error('未定义的材质或座椅参数。');
 q.seat=v.seat;q.finish=v.finish;return q;
}
export const met=v=>(v/1000).toFixed(2);
export const shift=(a,b,s=1)=>a.map((v,j)=>v+s*b[j]);
const signs=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
export const faces=[[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]];
export const edges=[[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
export const envelope=(min,max)=>signs.map(a=>a.map((s,i)=>s===1?max[i]:min[i]));
export function corners(b){
 const {at,size,angle=0,axis=0}=b,i=(axis+1)%3,j=(axis+2)%3,c=Math.cos(angle),s=Math.sin(angle);
 return signs.map(v=>{
    const p=v.map((sign,k)=>sign*.5*size[k]),x=p[i],y=p[j];
    p[i]=c*x-s*y;p[j]=s*x+c*y;
    return shift(at,p);
 });
}
export function limits(points){
 let min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(const p of points)for(let i=0;i<3;i++){min[i]=Math.min(min[i],p[i]);max[i]=Math.max(max[i],p[i])}
 return {min,max};
}
export function build(data){
 const d=canonical(data),L=d.length,W=d.width,n=d.count,H=d.height,A=d.wave,finish=finishes[d.finish];
 const layers=[
   {name:'01  石材台基',color:'#c6c2b8',family:'stone'},
   {name:'02  柱与底座',color:finish.metal,family:'steel'},
   {name:'03  纵向檐梁',color:finish.metal,family:'steel'},
   {name:'04  波形木格栅',color:finish.roof,family:'oak'},
   {name:'05  木座面',color:finish.seat,family:'oak'}
 ].slice(0,d.seat?5:4).map((l,i)=>({...l,id:i,count:0,shown:true}));
 const items=[];
 function add(id,name,size,at,axis=0,angle=0){
   const l=layers[id],no=String(++l.count).padStart(3,'0');
   items.push({id,name:name+' '+no,uid:(id+1)+'-'+no,size,at,axis,angle});
 }
 // A thin floating joint on a recessed plinth and two entrance steps.
 const ex=L+620,ey=W+280;
 add(0,'基座',[L+370,W+80,180],[0,0,-200]);
 const slabs=Math.max(5,Math.round(ex/1420));
 for(let i=0;i<slabs;i++)add(0,'铺面',[ex/slabs-5,ey,110],[-ex/2+(i+.5)*ex/slabs,0,-55]);
 for(const side of [-1,1])add(0,'踏步',[Math.min(L*.48,5700),360,145],[0,side*(W/2+220),-217.5]);
 const rafter=Math.min(118,Math.floor(.60*L/(n-1))),pitch=(L-rafter)/(n-1),rise=312,rail=204;
 const where=t=>(t-.5)*(L-rafter),sideY=W*.38;
 const bays=Math.max(3,Math.round((L-1000)/2970));
 const t0=Math.min(.085,600/L),m=[0,...Array.from({length:bays+1},(_,i)=>t0+i*(1-2*t0)/bays),1];
 const skin=(u,s)=>H+rail+A*(.5+.5*Math.cos(2*Math.PI*(1.07*u+s*.133+.015)));
 const heights=m.map(t=>[skin(t,-1),skin(t,1)]);
 function at(t){
    let i=0;while(i<m.length-2&&t>m[i+1])i++;
    const v=(t-m[i])/(m[i+1]-m[i]);
    const [front,back]=heights[i].map((k,j)=>k*(1-v)+v*heights[i+1][j]);
    return {front,back,dz:back-front,z:y=>.5*(front+back)+(back-front)*y/W};
 }
 // Each slat follows both eaves at its own station. The small overlap covers angled joints.
 for(let i=0;i<n;i++){
   const t=i/(n-1),v=at(t),a=Math.atan2(v.dz,W),cz=v.z(0)+.5*rise/Math.cos(a);
   add(3,'木格栅',[rafter,Math.hypot(W,v.dz),rise],[where(t),0,cz],0,a);
 }
 for(const s of [-1,1]){
    const y=s*sideY;
    for(let i=0;i<m.length-1;i++){
       const u=m[i],v=m[i+1],x=where(u),dx=where(v)-x,z=at(u).z(y),h=at(v).z(y)-z,a=-Math.atan2(h,dx);
       add(2,'折线檐梁',[Math.hypot(dx,h)+22,152,rail],[x+dx/2,y,z+h/2-rail*.5/Math.cos(a)+8],1,a);
    }
    for(const t of m.slice(1,-1)){
       const x=where(t),h=at(t).z(y)-rail+20;
       add(1,'立柱脚座',[220,250,76],[x,y,38]);
       add(1,'立柱',[116,158,h-76],[x,y,(h+76)/2]);
       add(1,'柱头板',[227,174,48],[x,y,h-35]);
    }
 }
 if(d.seat)for(const s of [-1,1]){
    const x=L*.237*s,y=W*.262*s,len=Math.min(3700,L*.34),wide=468;
    for(const m of [-1,1])add(0,'座椅石墩',[239,420,380],[x+m*len*.36,y,190]);
    for(let i=0;i<4;i++)add(4,'木长凳',[len,wide/4-8,70],[x,y+(i-1.5)*wide/4,415]);
 }
 const bbox=limits(items.flatMap(corners));
 return {kind:'design',d,layers,items,bbox,pitch,rafter,bays};
}
