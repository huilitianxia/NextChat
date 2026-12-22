// These are existing workbench destinations, not prompts. Matching a course
// or software name should open the actual exercise rather than the gallery.
export const STUDY_TOOLS = [
  [
    "power/filter",
    "滤波电路",
    "电气 电路实验 模拟电子 Multisim SPICE RC 低通 高通 带通",
  ],
  [
    "power/syslab",
    "阶跃响应对照",
    "电气 MWORKS Syslab 国产 MATLAB 系统仿真 控制 阻尼 JL",
  ],
  [
    "power/logic",
    "数字逻辑与波形",
    "电气 数电 逻辑门 真值表 Quartus Verilog VCD",
  ],
  ["power/trace", "数字逻辑仿真回读", "电气 数电 Quartus 测试向量 VCD时序"],
  ["power/scope", "示波器", "电气 电压 频率 双通道 波形"],
  ["power/counter", "计数器时序实验", "电气 数电 Quartus 复位 使能 模数"],
  ["power/spectrum", "信号频谱", "电气 傅里叶 FFT 信号频域"],
  [
    "chem/plot",
    "实验数据作图",
    "化学 化工 Origin 拟合 散点图 曲线 两列数据 表格 CSV Excel",
  ],
  ["chem/mol", "分子结构与键角", "化学 药学 Avogadro 分子模型 XYZ MOL SDF"],
  ["chem/rate", "反应级数", "化学 物理化学 化学动力学 浓度 速率常数"],
  ["chem/vle", "气液相图", "化学 物理化学 平衡 相律"],
  ["chem/heat", "换热实验", "化工原理 换热器 并流 逆流 传热 温差"],
  ["chem/trays", "精馏图解", "化工原理 二元体系 理论级"],
  ["chem/overlay", "两组数据叠图", "化学 药学 作图 对照 两组叠图"],
  ["chem/repeat", "平行测量与误差棒", "化学 重复性 平均值 作图"],
  ["chem/standard", "化学标准曲线", "化学 浓度 吸光度 反算 未知浓度"],
  ["chem/pipe", "管道阻力", "化工原理 流体力学 传输压降 沿程"],
  ["chem/vapor", "汽化焓", "物理化学 热力学 饱和蒸气压"],
  ["chem/peak", "峰面积", "药学 化学 色谱 积分"],
  ["pharm/curve", "药时曲线复算", "药学 AUC 药代动力学 血药浓度 数据表"],
  ["pharm/release", "溶出练习", "药学 溶出度 释放曲线"],
  ["pharm/effect", "药效曲线", "药学 药理学 课堂练习 效价"],
  ["pharm/standard", "药学标准曲线", "药学 浓度 吸光度 反算"],
  ["clinic/slide", "识图自测课件", "医学 临床 看图识图 遮挡 标注 PPTX 幻灯片"],
  ["clinic/consult", "模拟问诊", "医学 临床 课堂对话 病史"],
  ["clinic/present", "口头汇报", "医学 临床 教学病例 陈述 练习"],
  ["clinic/partner", "双人问诊练习", "临床 医学 同学互练 问诊"],
  ["space/board", "建筑展板", "建筑设计 排版 版面 画布"],
  ["space/sound", "教室声学", "建筑声学 建筑物理 混响时间 吸声"],
  ["space/shade", "建筑日影", "建筑设计 日照 遮阳 阴影"],
  ["space/views", "三维模型出图", "建筑设计 Rhino 犀牛 3DM 剖面 三视图"],
] as const;

export const TOOL_TERMS = {
  photo: "拍照 拍题 照片 拍照识题 摄像头 相机 扫题",
  files: "文件 上传附件 文档 PDF Word PPT Excel 传图 读取资料",
  slides: "幻灯片 演示文稿 制作PPT 演示稿 PPTX 答辩汇报",
  image: "生图 图片 绘图 画图 改图 图片编辑 修图 配图",
};
