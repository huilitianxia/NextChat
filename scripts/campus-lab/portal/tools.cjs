// The five original tools run inside the signed-in website. Offline bundles
// omit these links so every action in the downloaded portal remains local.
const entries = [
  ["toolbox", "专业百宝箱", "百宝箱", "M4 5h16v14H4zM4 10h16M10 10v9M14 14h3m-1.5-1.5v3"],
  ["citations", "参考文献格式化器", "参考文献", "M4 4v16M8 4v16M12 5l1 15M16 5l5 14"],
  ["vault", "知识手账", "知识手账", "M5 3h14v18H5zm-2 5h4m-4 4h4m-4 4h4m3-8h5m-5 4h3"],
  ["macros", "个人快捷指令库", "快捷指令", "M4 5h16v12h-9l-5 4v-4H4zm10 3-3 6"],
  ["encoder", "本地编码工具", "本地编码", "M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16"],
];
module.exports =
  '<nav class="utilityList" aria-label="常用工具">' +
  entries
    .map(
      ([id, name, small, shape]) =>
        `<a href="/#/chat?tool=${id}" title="${name}" aria-label="${name}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${shape}"/></svg><span>${name}</span><small>${small}</small></a>`,
    )
    .join("") +
  "</nav>";
