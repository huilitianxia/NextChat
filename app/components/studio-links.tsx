"use client";
import type { Major } from "../config/user-profiles";
import { openStudio } from "../utils/studio-bridge";
import { StudyIcon } from "./study-icon";
import styles from "./studio-links.module.scss";

const topics: Record<string, readonly (readonly [string, string, string])[]> = {
  chem: [
    ["chem/rate", "物理化学", "判断反应级数，拟合蒸气压数据"],
    ["chem/pipe", "化工原理", "流动阻力、换热与温差"],
    ["chem/plot", "两列数据作图", "填数字就能出图，导出 Word 和 Excel"],
    ["chem/mol", "分子与谱图", "选原子量键角，选谱峰看面积"],
  ],
  ee: [
    ["power/syslab", "MWORKS", "调阶跃响应，下载 Syslab 脚本"],
    ["power/logic", "Quartus", "填真值表，导出 Verilog 和仿真文件"],
    ["power/filter", "Multisim", "改元件看波形，下载 SPICE 网表"],
    ["power/scope", "示波器读数", "用三列数据对照相位和频率"],
  ],
  medical: [
    ["clinic/consult", "模拟问诊", "用虚构病例练习沟通，结束后复盘"],
    ["clinic/slide", "标图自测", "用无隐私的教学图，遮住答案再练一次"],
  ],
  pharm: [
    ["pharm/curve", "药时曲线", "找出峰值，用小梯形算面积"],
    ["pharm/standard", "标准曲线", "已知点画线，未知样品单独输入"],
    ["pharm/effect", "药效比较", "分清半数效应浓度与最大效应"],
    ["pharm/cards", "药理自测", "翻卡背概念，再练没记住的题"],
    ["pharm/plot", "两列数据作图", "手填、粘贴或打开表格"],
  ],
  arch: [
    ["space/sound", "教室声学", "听改造前后，导出教室 3DM"],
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
          title="用例题练一次，在新标签页打开"
        >
          {label}
          <span aria-hidden>↗</span>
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
          : "点一个任务就能试，数据在本机处理。新页面里有分步提示。"}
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
              <span aria-hidden> ↗</span>
            </b>
            <span>{note}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
