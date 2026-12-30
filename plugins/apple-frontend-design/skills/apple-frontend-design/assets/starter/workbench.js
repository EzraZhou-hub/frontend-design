/*
 * 表格与工作台 · 无依赖 · 普通 script，排在 interactions.js 之后（窄屏的明细弹层用它的 FD.sheet）
 *
 *   排序     <table data-fd-table>，表头写 <th data-key="amount"><button class="fd-table__sort">金额</button></th>
 *            单元格用 data-value 提供排序用的原始值（数字、ISO 时间），没写就按文字排
 *            先发可取消的 fd:sort {key, direction, table}；preventDefault() 后不动行，也不改 aria-sort，全部交给你
 *   勾选     .fd-table__check 里的复选框，表头那个是全选。变化后发 fd:select {rows, table}
 *            隐藏的行会自动取消勾选，批量操作不会碰到看不见的行；自己改了 hidden 或增删了行之后调用 FD.table.sync(表格)
 *   打开行   主列放 <button class="fd-table__open">，点整行等于点它；↑ ↓ Home End 在行之间移动
 *            先发可取消的 fd:row-open {row, id}：在这里填明细，preventDefault() 则不打开检查器
 *   检查器   [data-fd-workbench] 里的 [data-fd-detail]：宽屏并排在右侧，窄屏搬进 dialog[data-fd-inspector]
 *            FD.inspector.open(行) / close(工作台)，关闭后发 fd:inspector-close
 *   侧栏     窄屏是 popover 抽屉，点里面的链接自动收起
 *
 * 全部是事件委托，行可以随时增删。事件都会冒泡。
 */
(() => {
  'use strict';
  const FD = (window.FD = window.FD || {});
  if (FD.table) return;

  const doc = document;
  const wideMQ = matchMedia('(min-width: 60rem)'); // 侧栏常驻
  const inlineMQ = matchMedia('(min-width: 70rem)'); // 检查器并排；两个宽度和 workbench.css 里的一致
  const isEl = (t) => t instanceof Element;
  const emit = (target, name, detail, cancelable = false) => {
    const ev = new CustomEvent(name, { bubbles: true, cancelable, detail });
    target.dispatchEvent(ev);
    return ev;
  };
  const tableOf = (el) => el.closest('table[data-fd-table]');
  const rowsOf = (table) => [...table.tBodies].flatMap((body) => [...body.rows]);
  const boxOf = (row) => row.querySelector('.fd-table__check input');

  /* ---------- 排序 ---------- */
  const collator = new Intl.Collator(doc.documentElement.lang || undefined, { numeric: true });
  const valueOf = (row, i) => {
    const cell = row.cells[i];
    return cell ? (cell.dataset.value ?? cell.textContent.trim()) : '';
  };
  const isNumber = (v) => v !== '' && Number.isFinite(Number(v));

  function sortBy(th) {
    const table = tableOf(th);
    const direction = th.getAttribute('aria-sort') === 'ascending' ? 'descending' : 'ascending';
    if (emit(table, 'fd:sort', { key: th.dataset.key, direction, table }, true).defaultPrevented) return;
    for (const other of th.parentElement.cells) if (other !== th) other.removeAttribute('aria-sort');
    th.setAttribute('aria-sort', direction);
    const i = th.cellIndex;
    const sign = direction === 'ascending' ? 1 : -1;
    for (const body of table.tBodies) {
      const rows = [...body.rows].map((row) => [row, valueOf(row, i)]);
      rows.sort(([, a], [, b]) => {
        if (a === '' || b === '') return (a === '') - (b === ''); // 空值总在最后
        return sign * (isNumber(a) && isNumber(b) ? a - b : collator.compare(a, b));
      });
      body.append(...rows.map(([row]) => row));
    }
  }

  /* ---------- 勾选 ---------- */
  const selected = (table) => rowsOf(table).filter((row) => boxOf(row)?.checked);

  function sync(table) {
    const boxes = [];
    for (const row of rowsOf(table)) {
      const box = boxOf(row);
      if (!box) continue;
      if (row.hidden) box.checked = false;
      else if (!box.disabled) boxes.push(box);
    }
    const on = boxes.filter((box) => box.checked).length;
    const all = table.tHead?.querySelector('.fd-table__check input');
    if (all) {
      all.checked = on > 0 && on === boxes.length;
      all.indeterminate = on > 0 && on < boxes.length;
      all.disabled = boxes.length === 0;
    }
    emit(table, 'fd:select', { rows: selected(table), table });
  }

  function setAll(table, on) {
    for (const row of rowsOf(table)) {
      const box = boxOf(row);
      if (box && !box.disabled) box.checked = on && !row.hidden;
    }
    sync(table);
  }

  FD.table = { sync, selected, clear: (table) => setAll(table, false) };

  doc.addEventListener('change', (e) => {
    if (!isEl(e.target) || !e.target.matches('.fd-table__check input')) return;
    const table = tableOf(e.target);
    if (!table) return;
    if (e.target.closest('thead')) setAll(table, e.target.checked);
    else sync(table);
  });

  /* ---------- 检查器 ---------- */
  const partsOf = (bench) => ({
    detail: bench.querySelector('[data-fd-detail]') || doc.querySelector('dialog[data-fd-inspector] [data-fd-detail]'),
    aside: bench.querySelector('.fd-workbench__inspector'),
    sheet: doc.querySelector('dialog[data-fd-inspector]'),
  });
  const currentRow = (bench) => bench.querySelector('table[data-fd-table] tr[aria-current="true"]');

  /** 处理完的那一行被筛掉或删掉后，焦点落到第一条看得见的行，不会丢到 body */
  const focusFirst = (bench) => bench.querySelector('tbody tr:not([hidden]) .fd-table__open')?.focus();

  function mark(bench, row) {
    for (const old of bench.querySelectorAll('table[data-fd-table] tr[aria-current]')) {
      old.removeAttribute('aria-current');
      old.querySelector('.fd-table__open')?.setAttribute('aria-expanded', 'false');
    }
    if (!row) return;
    row.setAttribute('aria-current', 'true');
    row.querySelector('.fd-table__open')?.setAttribute('aria-expanded', 'true');
  }

  function place(bench, trigger) {
    const { detail, aside, sheet } = partsOf(bench);
    if (!detail) return;
    if (inlineMQ.matches && aside) {
      aside.append(detail);
      bench.setAttribute('data-inspector', '');
      if (sheet?.open) FD.sheet.close(sheet);
    } else if (sheet && FD.sheet) {
      bench.removeAttribute('data-inspector');
      sheet.querySelector('.fd-sheet__body').append(detail);
      if (!sheet.open) FD.sheet.open(sheet, trigger);
    }
  }

  function openInspector(row) {
    const bench = row.closest('[data-fd-workbench]');
    if (!bench) return;
    mark(bench, row);
    place(bench, row.querySelector('.fd-table__open'));
  }

  function closeInspector(bench) {
    const { aside, sheet } = partsOf(bench);
    if (sheet?.open) { FD.sheet.close(sheet); return; } // 收尾在 fd:sheet-close 里
    if (!bench.hasAttribute('data-inspector')) return;
    const row = currentRow(bench);
    const hadFocus = aside.contains(doc.activeElement) || doc.activeElement === doc.body; // body：焦点所在的内容刚被删掉
    bench.removeAttribute('data-inspector');
    mark(bench, null);
    if (hadFocus) {
      if (row && row.isConnected && !row.hidden) row.querySelector('.fd-table__open').focus();
      else focusFirst(bench);
    }
    emit(bench, 'fd:inspector-close', {});
  }

  FD.inspector = { open: openInspector, close: closeInspector };

  doc.addEventListener('fd:sheet-close', (e) => {
    if (!isEl(e.target) || !e.target.matches('dialog[data-fd-inspector]')) return;
    const bench = doc.querySelector('[data-fd-workbench]');
    if (!bench || bench.hasAttribute('data-inspector')) return; // 窗口变宽，明细已经搬到右侧
    const row = currentRow(bench);
    mark(bench, null);
    if (!row || row.hidden) focusFirst(bench); // 原来那行已经不在列表里
    emit(bench, 'fd:inspector-close', {});
  });
  // 窗口跨过断点时，打开着的明细跟着换位置
  inlineMQ.addEventListener('change', () => {
    for (const bench of doc.querySelectorAll('[data-fd-workbench]')) {
      const row = currentRow(bench);
      if (row) place(bench, row.querySelector('.fd-table__open'));
    }
  });

  function openRow(row) {
    if (emit(row, 'fd:row-open', { row, id: row.dataset.id }, true).defaultPrevented) return;
    openInspector(row);
  }

  /* ---------- 点击与键盘 ---------- */
  const CONTROL = 'button, a[href], input, select, textarea, label';
  doc.addEventListener('click', (e) => {
    if (!isEl(e.target) || e.defaultPrevented) return;
    const sort = e.target.closest('.fd-table__sort');
    if (sort && tableOf(sort)) { sortBy(sort.closest('th')); return; }

    const row = e.target.closest('table[data-fd-table] tbody tr');
    if (row) {
      const button = row.querySelector('.fd-table__open');
      if (!button) return;
      // 点到行里别的控件、或者正在选中文字时，不算打开
      if (!button.contains(e.target) && (e.target.closest(CONTROL) || String(getSelection()))) return;
      openRow(row);
      return;
    }
    if (e.target.closest('[data-fd-inspector-close]')) {
      const bench = e.target.closest('[data-fd-workbench]') || doc.querySelector('[data-fd-workbench]');
      if (bench) closeInspector(bench);
      return;
    }
    const drawer = e.target.closest('a[href]') && e.target.closest('.fd-workbench__sidebar[popover]');
    if (drawer && !wideMQ.matches && drawer.matches(':popover-open')) drawer.hidePopover();
  });
  wideMQ.addEventListener('change', () => {
    for (const drawer of doc.querySelectorAll('.fd-workbench__sidebar[popover]:popover-open')) drawer.hidePopover();
  });

  doc.addEventListener('keydown', (e) => {
    if (!isEl(e.target) || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target.matches('.fd-table__open') && tableOf(e.target)) {
      const buttons = rowsOf(tableOf(e.target)).filter((row) => !row.hidden).map((row) => row.querySelector('.fd-table__open')).filter(Boolean);
      const i = buttons.indexOf(e.target);
      const next = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: buttons.length - 1 }[e.key];
      if (next !== undefined) {
        e.preventDefault();
        buttons[Math.min(buttons.length - 1, Math.max(0, next))].focus();
        return;
      }
    }
    if (e.key === 'Escape' && !e.target.closest('dialog, [popover]:popover-open, input, textarea, select')) {
      const bench = e.target.closest('[data-fd-workbench]');
      if (bench) closeInspector(bench);
    }
  });
})();
