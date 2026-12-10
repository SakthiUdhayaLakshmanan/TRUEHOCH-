// Copies each column header's text onto its cells as data-label so CSS can
// render tables as stacked cards on small screens (see styles.css).
function label(table) {
  const heads = [...table.querySelectorAll('thead th')].map(th => th.textContent.trim());
  if (!heads.length) return;
  table.querySelectorAll('tbody tr').forEach(tr => {
    let col = 0;
    for (const td of tr.children) {
      const span = td.colSpan || 1;
      const text = span === 1 ? heads[col] || '' : '';
      if (td.dataset.label !== text) { if (text) td.dataset.label = text; else delete td.dataset.label; }
      col += span;
    }
  });
}

export function initResponsiveTables() {
  let queued = false;
  const run = () => { queued = false; document.querySelectorAll('table').forEach(label); };
  new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(run); } })
    .observe(document.body, { childList: true, subtree: true, characterData: true });
  run();
}
