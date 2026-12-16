import {esc,icon,button} from './base.js';
export const jobs={
 rate:['我有不同时间的浓度','比较零级、一级和二级，找哪条曲线更接近实验点。'],
 vapor:['我测了温度和饱和蒸气压','把摄氏温度换成绝对温度，拟合后读出汽化焓。'],
 pipe:['我记录了流量和压降','求流速、雷诺数和阻力系数，看清达西与范宁的区别。'],
 heat:['我有冷热两边的进出口温度','对照并流、逆流图，检查换热量、温差和传热系数。'],
 plot:['我只有两列数，想画张图','写两个轴名，粘贴表格。可选散点、拟合或连线，图片能直接放进报告。'],
 peak:['我有一张谱图的数据表','用两条边界选一座峰，扣除基线后看面积。需要原始数值。'],
 mol:['我看不懂分子在空间里的样子','直接拖动水或甲烷模型，按顺序点三个原子量角度。'],
 curve:['我有时间和药物浓度','找观测峰值、达峰时间，看看每一个梯形如何加成 AUC。'],
 standard:['我有标准液和一个未知样品','用标准液作图，未知吸光度单独填，检查稀释倍数。'],
 effect:['我总弄混效价和最大效应','移动半高点，再改变曲线高度，比较两种变化。'],
 cards:['我想考前背几张药理卡','先想再翻，没记住的题可以单独再练。'],
 syslab:['作业指定 MWORKS.Syslab','调阻尼和频率，下载二阶阶跃 Julia 脚本，回读结果对照。'],
 logic:['老师给了真值表，要用 Quartus','点格子改逻辑，下载 Verilog、仿真文件和参考真值表。'],
 counter:['我想看计数器何时回零','按拍切换复位与使能，检查波形和自测代码。'],
 filter:['我想在 Multisim 验证滤波器','切换低通、高通或带通，看响应并带走 SPICE 网表。'],
 scope:['我导出了示波器的三列数据','填写时间和两路电压，估计频率和相位差。'],
 sound:['我想听吸声板的效果','听改造前后，调净尺寸和覆盖面积，下载教室模型或生成展板。'],
 board:['我有主图、平面和剖面','选三张图片，改标题和说明，生成指定尺寸的 PDF 展板。'],
 consult:['我想练一次课堂问诊','选择虚构病例，通过文字提问。需要时用五分钟计时，结束查看漏问项。'],
 slide:['我有一张去掉个人信息的教学图','在图上标出要记的地方，再遮住名字逐个练习。']
};
export function pickTool({def,track,modal}){
 const n=['chem','pharm'].includes(track.id);
 const options=track.list.map(d=>{
   const [q,a]=jobs[d.id];
   return `<a class="pickTool" href="#${track.id}/${d.id}" ${def===d?'data-act="selectCurrent"':''}><div><b>${esc(q)}</b><p>${esc(a)}</p></div><small>${def===d?'当前 · ':''}${esc(d.short)}</small>${icon('right')}</a>`
 }).join('');
 modal('pickTool',track.title+' · 你手边有什么？',`<p class="hint">${n?'不用先装软件。没有数据也可以选一项，直接用例题跟着做。':'选一件现在想做的事，打开就有可用的示例。'}</p>
 <div class="pickList">${options}
 <a class="pickTool" href="../study/index.html" target="_blank" rel="noopener"><div><b>我只有一份课件或扫描 PDF</b><p>先用研读页按章查找、对照原页，整理复习材料。</p></div><small>课件研读</small>${icon('right')}</a>
 ${track.id==='space'?'<a class="pickTool" href="../model/index.html" target="_blank" rel="noopener"><div><b>我有一份 Rhino 模型</b><p>打开 3DM，检查构件、图层和尺寸。</p></div><small>模型台</small>'+icon('right')+'</a>':''}</div>
 <div class="dlgFoot">${button('subjects','换专业','quiet','swap')+button('close','回到本题','primary')}</div>`);
}
