export function moveCell(e, root, n) {
  if (e.isComposing || e.key !== "Enter") return;
  e.preventDefault();
  const cell = e.currentTarget;
  const j = +cell.dataset.r * n + Number(cell.dataset.c) + (e.shiftKey ? -1 : 1);
  if (j < 0) return;
  const target = root.querySelector(
    'input[data-r="' + Math.floor(j / n) + '"][data-c="' + (j % n) + '"]',
  );
  if (target && !target.readOnly) {
    target.focus();
    target.select();
  } else cell.blur();
}
