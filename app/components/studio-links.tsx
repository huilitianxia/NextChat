"use client";
import type { Major } from "../config/user-profiles";
import { openStudio } from "../utils/studio-bridge";
import { StudyIcon } from "./study-icon";
import styles from "./studio-links.module.scss";

const topics: Record<string, readonly (readonly [string, string, string])[]> = {
  chem: [
    ["chem/table", "从一张表开始", "先选文件或粘贴，按表头找合适的练习"],
    ["chem/rate", "物理化学", "判断反应级数，拟合蒸气压数据"],
    ["chem/pipe", "化工原理", "流动阻力、换热与温差"],
    ["chem/plot", "两列数据作图", "读表格截图或手填，导出 Word 和 Excel"],
    ["chem/vle", "气液相图", "移动总压，区分泡点与露点"],
    ["chem/trays", "精馏图解", "逐级核对横步和竖步坐标"],
    ["chem/standard", "标准曲线", "分开填标准液和未知样，核对浓度范围"],
    ["chem/mol", "分子与谱图", "选原子量键角，选谱峰看面积"],
  ],
  ee: [
    ["power/table", "从波形表开始", "用时间与电压数据找示波器或频谱练习"],
    ["power/syslab", "MWORKS", "调阶跃响应，下载 Syslab 脚本"],
    ["power/logic", "Quartus", "填真值表，导出 Verilog 和仿真文件"],
    ["power/filter", "Multisim", "打开示例工程，改参数后下载 SPICE 网表"],
    ["power/scope", "示波器读数", "用三列数据对照相位和频率"],
    ["power/trace", "仿真回读", "打开 VCD 找到第一处差异"],
    ["power/spectrum", "信号频谱", "识别主峰，下载 Julia 复算脚本"],
  ],
  medical: [
    ["clinic/consult", "模拟问诊", "用虚构病例练习沟通，结束后复盘"],
    ["clinic/partner", "双人对练", "同学轮流问答，结束后互评，也能打印角色卡"],
    ["clinic/present", "病史归纳", "归类虚拟线索，练一分钟口头汇报"],
    ["clinic/slide", "标图自测", "用无隐私的教学图，遮住答案再练一次"],
  ],
  pharm: [
    [
      "pharm/table",
      "从一张表开始",
      "粘贴实验数据，看懂药时、溶出和标准曲线的区别",
    ],
    ["pharm/curve", "药时曲线", "找出峰值，用小梯形算面积"],
    ["pharm/standard", "标准曲线", "已知点画线，未知样品单独输入"],
    ["pharm/release", "溶出曲线", "按行核对取样前后的累计量"],
    ["pharm/effect", "药效比较", "分清半数效应浓度与最大效应"],
    ["pharm/cards", "药理自测", "翻卡背概念，再练没记住的题"],
    ["pharm/plot", "两列数据作图", "手填、粘贴或打开表格"],
  ],
  arch: [
    ["space/sound", "教室声学", "听改造前后，导出教室 3DM"],
    ["space/views", "3DM 分析图", "轴测、立面、剖线与一页展板"],
    ["space/shade", "日影对照", "看三时刻日影，比较两个位置的遮挡"],
    ["space/board", "建筑展板", "放入三张图，拼成一页 PDF"],
  ],
};

const quick: Partial<Record<Major, [string, string][]>> = {
  chemistry: [
    ["chem/rate", "物理化学"],
    ["chem/pipe", "化工原理"],
    ["chem/plot", "两列数作图"],
  ],
  medicine: [
    ["clinic/consult", "临床问诊练习"],
    ["pharm/curve", "药学工作室"],
  ],
  ee: [
    ["power/syslab", "MWORKS"],
    ["power/logic", "Quartus"],
    ["power/filter", "Multisim"],
  ],
  architecture: [
    ["space/sound", "教室声学"],
    ["space/views", "3DM 出图"],
    ["space/board", "建筑展板"],
  ],
};

export function StudioShortcuts({ major }: { major?: Major }) {
  const list = major && quick[major];
  if (!list) return null;
  return (
    <div className={styles.shortcuts} role="group" aria-label="专业工作室">
      {list.map(([id, label]) => (
        <button
          type="button"
          key={id}
          data-studio={id}
          onClick={() => openStudio(id)}
          title="在当前对话旁边打开练习"
        >
          {label}
          <span aria-hidden>→</span>
        </button>
      ))}
    </div>
  );
}

export function StudioCards({ tab }: { tab: string }) {
  const list = topics[tab];
  if (!list) return null;
  return (
    <section className={styles.cards} aria-label="专业工作室">
      <h3>
        <StudyIcon name="notebook" />
        跟着示例做一次
      </h3>
      <p>
        {tab === "pharm" || tab === "medical"
          ? "只使用教学数据。请勿输入真实病历或据此决定治疗。"
          : "点一个任务就能试，数据在本机处理。可以在对话旁边跟着做。"}
      </p>
      <div>
        {list.map(([id, label, note]) => (
          <button
            key={id}
            type="button"
            data-studio={id}
            onClick={() => openStudio(id)}
          >
            <b>
              {label}
              <span aria-hidden> →</span>
            </b>
            <span>{note}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
