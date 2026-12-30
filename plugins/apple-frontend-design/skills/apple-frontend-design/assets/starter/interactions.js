/*
 * 交互 · 无依赖 · 普通 script（双击打开 html 也能用）
 *
 * 依赖：tokens.css、components.css、patterns.css（widgets.css 用于小组件）。
 * 全部靠 data-fd-* 属性和委托事件接线，动态插入的内容不用重新初始化；
 * 需要初始化的少数组件（滚轮、滑块、圆环…）在新增内容后调用 FD.init(容器) 即可。
 * React / Vue 里的接法见 references/frameworks.md。
 *
 * 模块（每个模块出错互不影响）
 *   弹簧与动画   FD.spring()  FD.animate()           用 CSS linear() 生成弹簧曲线，支持带初速度，遵守「减少动态效果」
 *   底部弹层     data-fd-sheet  data-fd-sheet-open="id"  data-fd-sheet-close        停靠高度、拖动、下滑关闭、Esc、焦点回位
 *   菜单         data-fd-menu="id"（下拉）  data-fd-context="id"（长按/右键）      长按时目标被「抬起」到模糊遮罩之上
 *   滑动行       data-fd-swipe                                          左右滑出操作、滑过一半执行、键盘方向键等价操作
 *   页面栈       data-fd-stack  data-fd-push="id"  data-fd-pop          推入/返回动画、左缘滑动返回、焦点管理
 *   标签页       data-fd-tabs（放在 .fd-tabbar 上）                      切换面板、保留各自滚动位置、再点一次回到顶部
 *                手机上向下滚动时收成圆按钮（经典外观不收）；data-fd-minimize="off" 关闭
 *                按住或切换时选中块升起成透镜，可以左右拖（经典外观没有）；data-fd-lens="off" 关闭
 *   灵动岛       FD.island.set('compact' | 'expanded' | 'hidden')
 *   横幅         FD.banner({ title, text, icon, onClick })
 *   滚轮选择器   .fd-wheel[data-fd-wheel]
 *   滑块         .fd-slider input[type=range]、.fd-vslider                 搜索栏 [data-fd-search]、步进器 [data-fd-stepper]
 *   编辑模式     [data-fd-reorder] + FD.edit.enter/exit                   拖动或方向键排序、删除、新增（FLIP 动画）
 *   出场         .fd-ring、[data-fd-appear]、[data-fd-count]               滚动到可见时播放一次
 *   浏览器历史   自动                                    返回键一次退一层（菜单、弹层、页面）；<html data-fd-history="off"> 关闭
 *
 * 事件（都会冒泡）：fd:sheet-open/close、fd:menu-select、fd:swipe-action/commit、fd:push/pop、fd:tab、
 *                  fd:reorder、fd:remove、fd:search、fd:step
 * 节点归框架管时：fd:swipe-commit、fd:remove 调用 detail.animateOut() 后自己删数据；
 *                  fd:reorder 调用 preventDefault()，按 detail.order 更新数据。
 */
(() => {
  'use strict';
  if (window.FD && window.FD.__interactions) return;
  const FD = (window.FD = window.FD || {});
  FD.__interactions = true;

  const doc = document;
  const root = doc.documentElement;
  const mqReduce = matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = () => mqReduce.matches;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const isEl = (t) => t instanceof Element;
  const noop = () => {};
  const emit = (target, name, detail = {}, cancelable = false) => {
    const ev = new CustomEvent(name, { bubbles: true, cancelable, detail });
    target.dispatchEvent(ev);
    return ev;
  };
  const guard = (name, fn) => {
    try { fn(); } catch (err) { console.error(`[fd] ${name}:`, err); }
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (name, cls = '') => `<svg class="fd-icon ${cls}" aria-hidden="true"><use href="#fd-i-${name}"/></svg>`;

  /* ============================================================
   * 基础：弹簧、动画、速度、橡皮筋、指针会话
   * ============================================================ */
  const supportsLinear = !!(window.CSS && CSS.supports && CSS.supports('animation-timing-function', 'linear(0, 1)'));
  const springCache = new Map();

  /**
   * 弹簧曲线：response 是自然周期（秒，越小越快），damping 是阻尼比（1 不回弹，<1 回弹），
   * velocity 是初速度（每秒走过的「总距离」的倍数，朝目标为正）。返回 {duration, easing}。
   */
  function spring({ response = 0.45, damping = 0.82, velocity = 0 } = {}) {
    const v = Math.round(velocity * 4) / 4;
    const key = `${response}|${damping}|${v}`;
    const hit = springCache.get(key);
    if (hit) return hit;
    const z = Math.min(damping, 0.999);
    const w0 = (2 * Math.PI) / response;
    const wd = w0 * Math.sqrt(1 - z * z);
    const b = (z * w0 - v) / wd;
    const remain = (t) => Math.exp(-z * w0 * t) * (Math.cos(wd * t) + b * Math.sin(wd * t));
    let settle = 0;
    for (let t = 0; t < 4; t += 0.005) if (Math.abs(remain(t)) > 0.002) settle = t;
    settle = Math.max(settle, 0.12) + 0.01;
    const n = clamp(Math.round(settle * 60), 16, 64);
    const pts = [];
    for (let i = 0; i <= n; i += 1) pts.push(+(1 - remain((settle * i) / n)).toFixed(4));
    pts[n] = 1;
    const out = {
      duration: Math.round(settle * 1000),
      easing: `linear(${pts.join(', ')})`,
      fallback: 'cubic-bezier(.32, .72, 0, 1)',
    };
    springCache.set(key, out);
    return out;
  }

  /** 包一层 WAAPI：支持 spring 参数；开启「减少动态效果」时直接到终态。 */
  function animate(el, keyframes, opts = {}) {
    const { spring: sp, duration = 300, easing = 'cubic-bezier(.32, .72, 0, 1)', fill = 'both', delay = 0 } = opts;
    let d = duration;
    let e = easing;
    if (sp) {
      const s = spring(sp);
      d = s.duration;
      e = supportsLinear ? s.easing : s.fallback;
    }
    if (reduced()) return el.animate(keyframes, { duration: 1, fill });
    return el.animate(keyframes, { duration: d, easing: e, fill, delay });
  }
  /**
   * 动画结束后先写终态再取消动画，避免 fill 一直占着属性。
   * 浏览器暂停动画时（切到后台标签、省电模式）结束事件会迟到，所以加超时兜底，保证收尾一定执行；
   * 动画被主动取消（例如被新的手势接管）时静默，不执行收尾。
   */
  function settle(anim, fn, extra = 150) {
    let done = false;
    let timer = 0;
    const run = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { if (fn) fn(); } finally { anim.cancel(); }
    };
    const total = anim.effect ? anim.effect.getTiming().duration : 300;
    timer = setTimeout(run, total + extra);
    anim.finished.then(run, () => { done = true; clearTimeout(timer); });
  }
  const allSettled = (anims) => Promise.all(anims.map((a) => new Promise((resolve) => settle(a, resolve))));
  /** 播完（或超时）后兑现，停在终态不取消：节点留给调用方删除 */
  const played = (anim) => Promise.race([
    anim.finished.then(() => {}, () => {}),
    new Promise((resolve) => setTimeout(resolve, anim.effect.getTiming().duration + 150)),
  ]);

  FD.spring = spring;
  FD.animate = animate;
  FD.reduced = reduced;

  function tracker() {
    const pts = [];
    return {
      push(x, y) {
        const t = performance.now();
        pts.push({ x, y, t });
        while (pts.length > 2 && t - pts[0].t > 100) pts.shift();
      },
      velocity() {
        if (pts.length < 2) return { x: 0, y: 0 };
        const a = pts[0];
        const b = pts[pts.length - 1];
        if (performance.now() - b.t > 90) return { x: 0, y: 0 };
        const dt = Math.max(1, b.t - a.t);
        return { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt };
      },
    };
  }
  /** iOS 的橡皮筋：x 为越界距离，d 为参照尺寸 */
  const rubber = (x, d, c = 0.55) => (1 - 1 / ((x * c) / d + 1)) * d;

  /** 用 window 监听一次指针操作，避免依赖指针捕获；返回停止函数 */
  function pointerSession(e, { move, up, cancel }) {
    const id = e.pointerId;
    let stop = noop;
    const onMove = (ev) => { if (ev.pointerId === id && move) move(ev); };
    const finish = (fn) => (ev) => { if (ev.pointerId !== id) return; stop(); if (fn) fn(ev); };
    const onUp = finish(up);
    const onCancel = finish(cancel || up);
    stop = () => {
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onCancel);
    };
    addEventListener('pointermove', onMove, { passive: true });
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', onCancel);
    return stop;
  }

  const hasPopover = typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype;
  /** 把弹出层重新放到顶层栈的最上面（在模态弹层之上也能看到） */
  function raise(el) {
    if (!hasPopover || !el.hasAttribute('popover')) return;
    try {
      if (el.matches(':popover-open')) el.hidePopover();
      el.showPopover();
    } catch (err) { /* 已在顶层 */ }
  }
  const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
  const INTERACTIVE = 'button, a[href], input, select, textarea, label, [role="button"], [role="switch"], [role="slider"]';

  /** FLIP：改变 DOM 前后量位置，用弹簧把位移补回去。只取消自己创建的动画，不动 CSS 摆动。 */
  function flip(container, mutate, { skip } = {}) {
    const kids = [...container.children];
    const first = new Map();
    for (const k of kids) {
      first.set(k, k.getBoundingClientRect());
      for (const a of k.getAnimations()) if (a.id === 'fd-flip') a.cancel();
    }
    mutate();
    const last = new Map();
    for (const k of kids) {
      if (!k.isConnected) continue;
      const b = k.getBoundingClientRect();
      last.set(k, b);
      if (k === skip) continue;
      const a = first.get(k);
      const dx = a.left - b.left;
      const dy = a.top - b.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
      const anim = animate(k, [{ translate: `${dx}px ${dy}px` }, { translate: '0px 0px' }], { spring: { response: 0.45, damping: 0.86 }, fill: 'none' });
      anim.id = 'fd-flip';
    }
    return last; // 改动之后的「布局位置」（此刻还没有被位移动画影响）
  }
  FD.flip = flip;

  /* ============================================================
   * 浏览器历史：返回键一次退一层
   *
   * 能退的层数 = 打开的菜单 + 打开的模态对话框（弹层、操作列表、警告框）+ 当前标签页里推入的页面。
   * 历史记录的层数始终跟它对齐：打开一层补一条记录；用界面按钮关掉就退掉那条；
   * 按返回键（安卓返回键、浏览器后退、系统边缘返回）则从最上面一层开始关。网址不变。
   * 项目自带路由时关掉这项行为：<html data-fd-history="off">。
   * ============================================================ */
  let depth = 0; // 当前历史记录代表的层数
  let traveling = false; // 自己发起的后退还没落地
  let travelTimer = 0;
  let syncQueued = false;
  let holdUntil = 0; // 正在跳往别的页面时暂停，免得后退把跳转顶掉
  let historyBroken = false; // 沙盒等不允许改历史的环境
  const modals = []; // 打开中的模态对话框，按打开顺序

  const historyOn = () => !historyBroken && !doc.querySelector('[data-fd-history="off"]');
  const entryDepth = (state) => (state && typeof state.fd === 'number' ? state.fd : null);
  const writeEntry = (method, n) => {
    try { history[method]({ ...history.state, fd: n }, ''); depth = n; } catch (err) { historyBroken = true; }
  };
  const travel = (delta) => {
    traveling = true;
    travelTimer = setTimeout(() => { traveling = false; depth = entryDepth(history.state) ?? 0; }, 1500);
    history.go(delta);
  };

  const liveStacks = () => [...doc.querySelectorAll('.fd-stack')]
    .filter((el) => !el.closest('.fd-panel[inert]'))
    .map((el) => stacks.get(el))
    .filter(Boolean);
  const liveModals = () => modals.filter((d) => d.isConnected && d.open && !(sheetState.get(d) || {}).closing);
  const layerCount = () => (menuOpen ? 1 : 0) + liveModals().length + liveStacks().reduce((n, s) => n + s.depth, 0);

  /** 关掉最上面一层：菜单 → 对话框 → 页面 */
  function closeTopLayer(instant) {
    if (menuOpen) { menuClose(true, instant); return; }
    const dialog = liveModals().pop();
    if (dialog) {
      // 和按 Esc 一样先发 cancel：业务代码可以对警告框 preventDefault 拦住
      if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) { dialog.returnValue = ''; dialog.close(); }
      return;
    }
    const stack = liveStacks().filter((s) => s.depth > 0).pop();
    if (stack) stack.pop({ queued: true, instant });
  }

  function reconcileHistory() {
    if (traveling || !historyOn() || performance.now() < holdUntil) return;
    const want = layerCount();
    const have = entryDepth(history.state) ?? depth;
    if (want > have) for (let n = have + 1; n <= want; n += 1) writeEntry('pushState', n);
    else if (want < have) travel(want - have);
  }
  // 同一轮里的多次变化合并处理：关弹层又推页面时，记录原地复用
  function syncHistory() {
    if (syncQueued) return;
    syncQueued = true;
    setTimeout(() => { syncQueued = false; guard('history', reconcileHistory); }, 0);
  }

  addEventListener('popstate', (e) => {
    if (!historyOn()) return;
    const to = entryDepth(e.state);
    if (to === null) writeEntry('replaceState', depth); // 页内锚点等不是本库写的记录：补上当前层数
    else depth = to;
    if (traveling) { traveling = false; clearTimeout(travelTimer); syncHistory(); return; }
    if (to === null) return;
    for (let extra = layerCount() - to; extra > 0; extra -= 1) closeTopLayer(!!e.hasUAVisualTransition);
    syncHistory(); // 有层拒绝关闭就把记录补回来；按了「前进」则退回
  });

  // 点了通往别的页面的链接时先不动历史，否则关菜单、关弹层引发的后退会把跳转顶掉
  const holdHistory = () => { holdUntil = performance.now() + 3000; setTimeout(syncHistory, 3100); };
  addEventListener('click', (e) => {
    const a = isEl(e.target) && e.target.closest('a[href]');
    if (a && !e.defaultPrevented && !a.target && !a.hasAttribute('download') && a.href.split('#')[0] !== location.href.split('#')[0]) holdHistory();
  });
  addEventListener('pageshow', () => { holdUntil = 0; syncHistory(); });

  function initHistory() {
    if (root.__fdHistory) return;
    root.__fdHistory = true;
    new MutationObserver((records) => {
      let changed = false;
      for (const { type, target, removedNodes } of records) {
        if (type === 'childList') {
          if (removedNodes.length && stacks.has(target)) stacks.get(target).refresh(); // 框架移除了页面
          continue;
        }
        if (!(target instanceof HTMLDialogElement)) continue;
        const i = modals.indexOf(target);
        const isModal = target.open && target.matches(':modal');
        if (isModal && i < 0) { modals.push(target); changed = true; }
        else if (!isModal && i >= 0) { modals.splice(i, 1); changed = true; }
      }
      for (let i = modals.length - 1; i >= 0; i -= 1) if (!modals[i].isConnected) { modals.splice(i, 1); changed = true; }
      if (changed) syncHistory();
    }).observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
    if (!historyOn()) return;
    const left = entryDepth(history.state);
    if (left > 0) travel(-left); // 刷新后界面回到起点，记录也退回起点
    else writeEntry('replaceState', 0);
  }

  /** sync()：自己增删了页面后手动对齐；skip()：马上要用脚本跳去别的页面时调用 */
  FD.history = { sync: syncHistory, skip: holdHistory };

  /* ============================================================
   * 底部弹层
   * ============================================================ */
  const sheetState = new WeakMap();
  const openSheets = [];
  const wideMQ = matchMedia('(min-width: 40rem) and (min-height: 32rem)');

  function syncPresenter() {
    let level = '';
    const top = openSheets[openSheets.length - 1];
    const st = top && sheetState.get(top);
    if (st && !st.closing) {
      const plain = top.classList.contains('fd-sheet--auto') || top.classList.contains('fd-sheet--action');
      level = !st.wide && !plain && st.y <= 1 ? 'large' : 'medium';
    }
    if (level) root.dataset.fdSheet = level;
    else delete root.dataset.fdSheet;
  }

  function parseDetents(sheet, H) {
    const raw = (sheet.dataset.detents || 'large').trim().split(/\s+/);
    const vh = innerHeight;
    const hs = raw.map((t) => {
      if (t === 'large' || t === 'auto') return H;
      if (t === 'medium') return Math.min(H, Math.round(vh * 0.5));
      if (t.endsWith('px')) return Math.min(H, parseFloat(t));
      const f = parseFloat(t);
      if (!Number.isFinite(f)) return H;
      return Math.min(H, f <= 1 ? Math.round(vh * f) : f);
    });
    return [...new Set(hs)].sort((a, b) => a - b);
  }

  function sheetLayout(sheet, st) {
    st.wide = wideMQ.matches;
    st.H = sheet.offsetHeight;
    st.heights = st.wide || sheet.classList.contains('fd-sheet--auto') || sheet.classList.contains('fd-sheet--action') ? [st.H] : parseDetents(sheet, st.H);
    st.offsets = st.heights.map((h) => st.H - h);
  }

  function sheetOpen(sheet, trigger) {
    if (!(sheet instanceof HTMLDialogElement) || sheet.open) return;
    const st = {
      trigger: trigger || (doc.activeElement instanceof HTMLElement ? doc.activeElement : null),
      closing: false,
      y: 0,
      dragEnd: 0,
    };
    sheetState.set(sheet, st);
    sheet.removeAttribute('data-state');
    sheet.returnValue = ''; // 原生 dialog 不会自己清空，不清的话「取消」会读到上一次的「完成」
    sheet.showModal();
    sheetLayout(sheet, st);
    const want = sheet.dataset.detent;
    let idx = 0;
    if (want) {
      const k = st.heights.findIndex((h, i) => (want === 'large' && h === st.H) || (want === 'medium' && i === 0 && st.heights.length > 1) || String(i) === want);
      if (k >= 0) idx = k;
    }
    st.index = idx;
    st.y = st.offsets[idx];
    openSheets.push(sheet);
    if (st.wide) {
      settle(animate(sheet, [{ opacity: 0, scale: 0.96 }, { opacity: 1, scale: 1 }], { spring: { response: 0.42, damping: 0.9 } }));
    } else {
      sheet.style.transform = `translateY(${st.y}px)`;
      settle(animate(sheet, [{ transform: `translateY(${st.H}px)` }, { transform: `translateY(${st.y}px)` }], { spring: { response: 0.5, damping: 1 } }));
    }
    requestAnimationFrame(() => { if (sheet.open && !st.closing) sheet.dataset.state = 'open'; });
    syncPresenter();
    guard('sheet-open', () => FD.init(sheet));
    emit(sheet, 'fd:sheet-open', { sheet });
  }

  /** 收尾：native close 之后恢复所有内联状态并把焦点还给触发者 */
  function sheetCleanup(sheet) {
    const st = sheetState.get(sheet);
    sheet.style.transform = '';
    sheet.removeAttribute('data-state');
    sheet.removeAttribute('data-dragging');
    sheet.style.removeProperty('--fd-bd');
    const i = openSheets.indexOf(sheet);
    if (i >= 0) openSheets.splice(i, 1);
    sheetState.delete(sheet);
    syncPresenter();
    syncHistory();
    if (st && st.trigger && st.trigger.isConnected) st.trigger.focus({ preventScroll: true });
    emit(sheet, 'fd:sheet-close', { sheet, value: sheet.returnValue });
  }

  function sheetClose(sheet, value, velocity = 0) {
    const st = sheetState.get(sheet);
    if (!sheet.open || !st || st.closing) return;
    st.closing = true;
    if (value !== undefined) sheet.returnValue = value;
    sheet.dataset.state = 'closing';
    syncPresenter();
    syncHistory(); // 从这一刻起它不再算一层
    const done = () => {
      if (sheet.open) sheet.close();
      sheetCleanup(sheet);
    };
    let a;
    if (st.wide) {
      a = animate(sheet, [{ opacity: 1, scale: 1 }, { opacity: 0, scale: 0.97 }], { duration: 180, easing: 'ease-out' });
    } else {
      const dist = Math.max(1, st.H - st.y);
      a = animate(sheet, [{ transform: `translateY(${st.y}px)` }, { transform: `translateY(${st.H}px)` }], {
        spring: { response: 0.38, damping: 1, velocity: clamp((velocity * 1000) / dist, 0, 12) },
      });
    }
    settle(a, done);
  }

  function sheetSettle(sheet, st, target, v) {
    if (target >= st.H - 0.5) { sheetClose(sheet, undefined, v); return; }
    const from = st.y;
    st.index = Math.max(0, st.offsets.findIndex((o) => Math.abs(o - target) < 1));
    st.y = target;
    sheet.style.transform = `translateY(${target}px)`;
    sheet.style.setProperty('--fd-bd', '1');
    sheet.removeAttribute('data-dragging');
    const dist = target - from;
    const norm = Math.abs(dist) < 1 ? 0 : clamp((v * 1000) / dist, -12, 12);
    settle(animate(sheet, [{ transform: `translateY(${from}px)` }, { transform: `translateY(${target}px)` }], { spring: { response: 0.42, damping: 0.88, velocity: norm } }));
    syncPresenter();
  }

  /** 按住拖动：抓手、标题栏，以及内容不可滚动时的整个弹层 */
  doc.addEventListener('pointerdown', (e) => {
    if (!isEl(e.target)) return;
    const sheet = e.target.closest('dialog[data-fd-sheet]');
    if (!sheet || !sheet.open) return;
    const st = sheetState.get(sheet);
    if (!st || st.closing || st.wide) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const body = sheet.querySelector('.fd-sheet__body');
    const inBody = !!body && body.contains(e.target);
    const scrollable = !!body && body.scrollHeight > body.clientHeight + 1;
    const zone = e.target.closest('.fd-sheet__grabber, .fd-sheet__header');
    const plain = sheet.classList.contains('fd-sheet--action');
    if (!zone && !plain && !(inBody && !scrollable)) return;
    if (e.target.closest(INTERACTIVE)) return;

    const startY = e.clientY;
    const startOffset = st.y;
    const tr = tracker();
    tr.push(e.clientX, e.clientY);
    let dragging = false;
    const end = (ev) => {
      if (!dragging) return;
      st.dragEnd = performance.now();
      const v = tr.velocity().y;
      const proj = st.y + v * 220;
      const cands = [...st.offsets, st.H];
      const target = cands.reduce((best, c) => (Math.abs(c - proj) < Math.abs(best - proj) ? c : best), cands[0]);
      sheetSettle(sheet, st, target, v);
    };
    pointerSession(e, {
      move(ev) {
        const dy = ev.clientY - startY;
        if (!dragging) {
          if (Math.abs(dy) < 4) return;
          dragging = true;
          sheet.dataset.dragging = '';
        }
        tr.push(ev.clientX, ev.clientY);
        const top = st.offsets[st.offsets.length - 1];
        let y = startOffset + dy;
        if (y < top) y = top - rubber(top - y, st.H * 0.5);
        st.y = y;
        sheet.style.transform = `translateY(${y}px)`;
        const low = st.offsets[0];
        const f = y <= low ? 1 : clamp(1 - (y - low) / Math.max(1, st.H - low), 0, 1);
        sheet.style.setProperty('--fd-bd', f.toFixed(3));
      },
      up: end,
      cancel: end,
    });
  });

  doc.addEventListener('click', (e) => {
    if (!isEl(e.target)) return;
    const t = e.target;
    const opener = t.closest('[data-fd-sheet-open]');
    if (opener) {
      const sheet = doc.getElementById(opener.dataset.fdSheetOpen);
      if (sheet instanceof HTMLDialogElement) { e.preventDefault(); sheetOpen(sheet, opener); }
      return;
    }
    const closer = t.closest('[data-fd-sheet-close]');
    if (closer) {
      const sheet = closer.closest('dialog');
      if (sheet) { e.preventDefault(); sheetClose(sheet, closer.dataset.fdSheetClose || closer.value || undefined); }
      return;
    }
    // 点遮罩关闭：点击目标是 dialog 本身且落在它的矩形之外
    if (t instanceof HTMLDialogElement && t.matches('[data-fd-sheet]') && t.open) {
      const st = sheetState.get(t);
      const r = t.getBoundingClientRect();
      const outside = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      if (outside && st && performance.now() - st.dragEnd > 350) sheetClose(t);
    }
  });
  doc.addEventListener('cancel', (e) => {
    if (e.target instanceof HTMLDialogElement && e.target.matches('[data-fd-sheet]')) {
      e.preventDefault();
      sheetClose(e.target);
    }
  }, true);
  // 原生关闭（例如 form method=dialog）：补做收尾。这个事件会晚到，期间又被打开的弹层不能动
  doc.addEventListener('close', (e) => {
    const sheet = e.target;
    if (sheet instanceof HTMLDialogElement && !sheet.open && sheet.matches('[data-fd-sheet]') && sheetState.has(sheet) && !sheetState.get(sheet).closing) sheetCleanup(sheet);
  }, true);
  addEventListener('resize', () => {
    for (const sheet of openSheets) {
      const st = sheetState.get(sheet);
      if (!st || st.closing) continue;
      sheet.style.transform = '';
      sheetLayout(sheet, st);
      st.index = Math.min(st.index, st.offsets.length - 1);
      st.y = st.offsets[st.index];
      if (!st.wide) sheet.style.transform = `translateY(${st.y}px)`;
    }
    syncPresenter();
  });

  FD.sheet = {
    open: (target, trigger) => sheetOpen(typeof target === 'string' ? doc.getElementById(target) : target, trigger),
    close: (target, value) => sheetClose(typeof target === 'string' ? doc.getElementById(target) : target, value),
  };

  /* ============================================================
   * 菜单：下拉、长按、右键
   * ============================================================ */
  let menuOpen = null; // { menu, trigger, host, lift, kbd }

  const menuItems = (menu) => [...menu.querySelectorAll('[role^="menuitem"]:not([aria-disabled="true"])')];

  function liftHost(host) {
    if (!hasPopover) return null;
    const r = host.getBoundingClientRect();
    const clone = host.cloneNode(true);
    clone.removeAttribute('id');
    clone.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    clone.removeAttribute('data-fd-context');
    clone.removeAttribute('tabindex');
    clone.classList.add('fd-lift__item');
    clone.inert = true;
    clone.setAttribute('aria-hidden', 'true');
    Object.assign(clone.style, {
      left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, blockSize: `${r.height}px`, gridColumn: 'auto', gridRow: 'auto',
    });
    const layer = doc.createElement('div');
    layer.className = 'fd-lift';
    layer.setAttribute('popover', 'manual');
    layer.append(clone);
    doc.body.append(layer);
    layer.showPopover();
    host.style.visibility = 'hidden';
    const a = animate(clone, [{ scale: 1 }, { scale: 1.05 }], { spring: { response: 0.35, damping: 0.7 } });
    settle(a, () => { clone.style.scale = '1.05'; });
    return { layer, clone, host };
  }

  function placeMenu(menu, { rect, point, context }) {
    const m = 8;
    const vw = innerWidth;
    const vh = innerHeight;
    const mw = menu.offsetWidth;
    const mh = menu.offsetHeight;
    let x;
    let y;
    let above = false;
    if (context) {
      const cx = point ? point.x : rect.left + rect.width / 2;
      x = cx - mw / 2;
      y = rect.bottom + 12;
      if (y + mh > vh - m && rect.top - mh - 12 > m) { y = rect.top - mh - 12; above = true; }
    } else {
      x = rect.left + rect.width / 2 > vw / 2 ? rect.right - mw : rect.left;
      y = rect.bottom + 6;
      if (y + mh > vh - m && rect.top - mh - 6 > m) { y = rect.top - mh - 6; above = true; }
    }
    x = clamp(x, m, Math.max(m, vw - mw - m));
    y = clamp(y, m, Math.max(m, vh - mh - m));
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
    const ax = point ? point.x : rect.left + rect.width / 2;
    menu.style.transformOrigin = `${clamp(ax - x, 0, mw)}px ${above ? mh : 0}px`;
  }

  function menuShow(menu, ctx) {
    if (menuOpen) menuClose(false, true);
    if (!menu.hasAttribute('popover') && hasPopover) menu.setAttribute('popover', 'manual');
    menu.setAttribute('role', menu.getAttribute('role') || 'menu');
    menu.tabIndex = -1;
    const lift = ctx.host ? liftHost(ctx.host) : null;
    if (hasPopover) {
      try { menu.showPopover(); } catch (err) { /* 已打开 */ }
    } else {
      menu.hidden = false;
      menu.classList.add('is-open');
    }
    const rect = (ctx.host || ctx.trigger).getBoundingClientRect();
    placeMenu(menu, { rect, point: ctx.point, context: !!ctx.host });
    settle(animate(menu, [{ opacity: 0, scale: 0.55 }, { opacity: 1, scale: 1 }], { spring: { response: 0.36, damping: 0.78 } }));
    menuOpen = { menu, trigger: ctx.trigger, host: ctx.host, lift, kbd: !!ctx.kbd };
    if (ctx.trigger) ctx.trigger.setAttribute('aria-expanded', 'true');
    const items = menuItems(menu);
    if (ctx.kbd && items[0]) items[0].focus({ preventScroll: true });
    else menu.focus({ preventScroll: true });
    syncHistory();
    emit(menu, 'fd:menu-open', { menu, trigger: ctx.trigger });
  }

  function menuClose(restoreFocus = true, immediate = false) {
    if (!menuOpen) return;
    const { menu, trigger, host, lift, kbd } = menuOpen;
    menuOpen = null;
    syncHistory();
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
    const finish = () => {
      if (hasPopover) { try { menu.hidePopover(); } catch (err) { /* 已关闭 */ } }
      else { menu.hidden = true; menu.classList.remove('is-open'); }
      if (lift) { try { lift.layer.hidePopover(); } catch (err) { /* 已关闭 */ } lift.layer.remove(); }
      if (host) host.style.visibility = '';
      const back = trigger || host;
      if ((restoreFocus || kbd) && back && back.isConnected && typeof back.focus === 'function') back.focus({ preventScroll: true });
    };
    if (immediate || reduced()) { finish(); return; }
    const a = menu.animate([{ opacity: 1, scale: 1 }, { opacity: 0, scale: 0.92 }], { duration: 140, easing: 'ease-out', fill: 'both' });
    settle(a, finish);
  }

  function openContext(host, point, kbd = false) {
    const menu = doc.getElementById(host.dataset.fdContext);
    if (!menu || host.closest('[data-editing]')) return;
    menuShow(menu, { trigger: null, host, point, kbd });
  }
  FD.menu = { open: menuShow, close: menuClose };

  doc.addEventListener('click', (e) => {
    if (!isEl(e.target)) return;
    const t = e.target;
    const item = t.closest('.fd-menu [role^="menuitem"]');
    if (item) {
      if (item.getAttribute('aria-disabled') === 'true') return;
      const menu = item.closest('.fd-menu');
      if (item.getAttribute('role') === 'menuitemradio') {
        menu.querySelectorAll(`[role="menuitemradio"]${item.dataset.group ? `[data-group="${item.dataset.group}"]` : ''}`).forEach((n) => n.setAttribute('aria-checked', String(n === item)));
      } else if (item.getAttribute('role') === 'menuitemcheckbox') {
        item.setAttribute('aria-checked', String(item.getAttribute('aria-checked') !== 'true'));
      }
      const open = menuOpen;
      emit(menu, 'fd:menu-select', { item, menu, value: item.dataset.value ?? item.value ?? item.textContent.trim(), trigger: open && open.trigger, host: open && open.host });
      if (!item.hasAttribute('data-keep-open')) menuClose(true);
      return;
    }
    const trig = t.closest('[data-fd-menu]');
    if (trig) {
      const menu = doc.getElementById(trig.dataset.fdMenu);
      if (!menu) return;
      e.preventDefault();
      if (menuOpen && menuOpen.menu === menu) { menuClose(true); return; }
      menuShow(menu, { trigger: trig, kbd: e.detail === 0 });
    }
  });

  // 点菜单之外：关闭（不抢回焦点）
  doc.addEventListener('pointerdown', (e) => {
    if (!menuOpen || !isEl(e.target)) return;
    if (menuOpen.menu.contains(e.target)) return;
    if (menuOpen.trigger && menuOpen.trigger.contains(e.target)) return;
    menuClose(false);
  }, true);

  doc.addEventListener('keydown', (e) => {
    if (menuOpen) {
      const { menu } = menuOpen;
      if (e.key === 'Escape') { e.preventDefault(); menuClose(true); return; }
      if (e.key === 'Tab') { menuClose(true); return; }
      if (menu.contains(e.target) || e.target === doc.body) {
        const items = menuItems(menu);
        const i = items.indexOf(doc.activeElement);
        let n = -1;
        if (e.key === 'ArrowDown') n = i < 0 ? 0 : (i + 1) % items.length;
        else if (e.key === 'ArrowUp') n = i < 0 ? items.length - 1 : (i - 1 + items.length) % items.length;
        else if (e.key === 'Home') n = 0;
        else if (e.key === 'End') n = items.length - 1;
        else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
          const k = items.findIndex((it, j) => j > i && it.textContent.trim().toLowerCase().startsWith(e.key.toLowerCase()));
          n = k >= 0 ? k : items.findIndex((it) => it.textContent.trim().toLowerCase().startsWith(e.key.toLowerCase()));
        }
        if (n >= 0 && items[n]) { e.preventDefault(); items[n].focus({ preventScroll: true }); }
        return;
      }
    }
    // 键盘唤出长按菜单：ContextMenu 键或 Shift+F10
    if (isEl(e.target) && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) {
      const host = e.target.closest('[data-fd-context]');
      if (host) { e.preventDefault(); openContext(host, null, true); }
    }
  });
  doc.addEventListener('contextmenu', (e) => {
    if (!isEl(e.target)) return;
    const host = e.target.closest('[data-fd-context]');
    if (!host || host.closest('[data-editing]')) return;
    e.preventDefault();
    if (menuOpen && menuOpen.host === host) return;
    openContext(host, { x: e.clientX, y: e.clientY });
  });

  // 触屏长按：450ms，期间目标轻轻缩小；触发后吞掉紧随的 click
  doc.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || !isEl(e.target)) return;
    const host = e.target.closest('[data-fd-context]');
    if (!host || host.closest('[data-editing]')) return;
    const sx = e.clientX;
    const sy = e.clientY;
    host.classList.add('is-pressing');
    const stop = pointerSession(e, { move(ev) { if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 10) cancelPress(); }, up: cancelPress, cancel: cancelPress });
    const timer = setTimeout(() => {
      stop();
      host.classList.remove('is-pressing');
      // 长按结束时浏览器可能补发 click：只吞掉落在这个元素（或抬起层）上的，菜单项的点击不受影响
      let until = Infinity;
      const swallow = (ev) => {
        if (performance.now() > until) { removeEventListener('click', swallow, true); return; }
        if (isEl(ev.target) && (host.contains(ev.target) || ev.target.closest('.fd-lift'))) { ev.preventDefault(); ev.stopPropagation(); }
      };
      addEventListener('click', swallow, true);
      addEventListener('pointerup', () => {
        until = performance.now() + 450;
        setTimeout(() => removeEventListener('click', swallow, true), 500);
      }, { once: true, capture: true });
      openContext(host, { x: sx, y: sy });
    }, 450);
    function cancelPress() { clearTimeout(timer); stop(); host.classList.remove('is-pressing'); }
  }, { passive: true });

  /* ============================================================
   * 滑动行
   * ============================================================ */
  const rowState = new WeakMap();
  const openRows = new Set();
  const remPx = () => parseFloat(getComputedStyle(root).fontSize) || 16;

  function rowParts(row) {
    return {
      track: row.querySelector(':scope > .fd-swipe__track'),
      trailing: row.querySelector(':scope > .fd-swipe__track > .fd-swipe__actions--trailing'),
      leading: row.querySelector(':scope > .fd-swipe__track > .fd-swipe__actions--leading'),
    };
  }
  function rowDims(row, p) {
    const unit = (parseFloat(getComputedStyle(row).getPropertyValue('--fd-action-w')) || 5) * remPx();
    return {
      unit,
      trailingW: p.trailing ? p.trailing.children.length * unit : 0,
      leadingW: p.leading ? p.leading.children.length * unit : 0,
      rowW: row.clientWidth,
    };
  }
  function rowMove(row, p, st, target, v = 0, then) {
    const from = st.x;
    st.x = target;
    const dist = target - from;
    row.setAttribute('data-animating', '');
    p.track.style.transform = `translateX(${target}px)`;
    const norm = Math.abs(dist) < 1 ? 0 : clamp((v * 1000) / dist, -12, 12);
    const a = animate(p.track, [{ transform: `translateX(${from}px)` }, { transform: `translateX(${target}px)` }], { spring: { response: 0.42, damping: 0.86, velocity: norm } });
    settle(a, () => {
      row.removeAttribute('data-animating');
      const open = target !== 0;
      row.toggleAttribute('data-open', open);
      if (p.trailing) p.trailing.inert = !(open && target < 0);
      if (p.leading) p.leading.inert = !(open && target > 0);
      if (open) openRows.add(row); else openRows.delete(row);
      if (then) then();
    });
  }
  function rowClose(row) {
    const p = rowParts(row);
    const st = rowState.get(row);
    if (p.track && st && st.x !== 0) rowMove(row, p, st, 0);
  }
  function rowCollapse(row) {
    const h = row.offsetHeight;
    return animate(row, [{ height: `${h}px`, opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 280, easing: 'cubic-bezier(.32, .72, 0, 1)', fill: 'forwards' });
  }
  function rowCommit(row, p, st, side) {
    const actions = side === 'leading' ? p.leading : p.trailing;
    const action = side === 'leading' ? actions.firstElementChild : actions.lastElementChild;
    let taken = false;
    // 节点归框架管时调用 detail.animateOut()：只播收起动画，删数据由调用方做
    const animateOut = () => { taken = true; return played(rowCollapse(row)); };
    const ev = emit(row, 'fd:swipe-commit', { row, action, animateOut }, true);
    if (taken) return;
    if (ev.defaultPrevented) { rowMove(row, p, st, 0); return; }
    settle(rowCollapse(row), () => row.remove());
  }

  doc.addEventListener('pointerdown', (e) => {
    if (!isEl(e.target)) return;
    const row = e.target.closest('[data-fd-swipe]');
    if (!row || e.target.closest('.fd-swipe__actions')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const p = rowParts(row);
    if (!p.track || (!p.trailing && !p.leading)) return;
    // 左缘留给页面栈的返回手势
    const stackEl = row.closest('.fd-stack');
    const stack = stackEl && stacks.get(stackEl);
    if (stack && stack.path.length > 1 && e.clientX - stackEl.getBoundingClientRect().left <= 24) return;

    for (const r of openRows) if (r !== row) rowClose(r);
    const d = rowDims(row, p);
    const st = rowState.get(row) || { x: 0 };
    rowState.set(row, st);
    for (const a of p.track.getAnimations()) a.cancel();
    const startX = e.clientX;
    const startY = e.clientY;
    const startOffset = st.x;
    const tr = tracker();
    tr.push(startX, startY);
    let mode = null;
    const commitable = (side) => {
      const box = side === 'leading' ? p.leading : p.trailing;
      return !!box && (row.hasAttribute('data-commit') || box.querySelector('[data-fd-swipe-commit]'));
    };
    const end = () => {
      if (mode !== 'swipe') return;
      row.removeAttribute('data-swiping');
      const v = tr.velocity().x;
      const x = st.x;
      if (x < 0 && p.trailing) {
        if (commitable('trailing') && (-x > d.rowW * 0.55 || (v < -0.9 && -x > d.trailingW * 0.9))) {
          rowMove(row, p, st, -d.rowW, v, () => rowCommit(row, p, st, 'trailing'));
          return;
        }
        const target = v > 0.35 ? 0 : v < -0.35 ? -d.trailingW : -x > d.trailingW * 0.5 ? -d.trailingW : 0;
        rowMove(row, p, st, target, v);
      } else if (x > 0 && p.leading) {
        if (commitable('leading') && (x > d.rowW * 0.55 || (v > 0.9 && x > d.leadingW * 0.9))) {
          rowMove(row, p, st, d.rowW, v, () => rowCommit(row, p, st, 'leading'));
          return;
        }
        const target = v < -0.35 ? 0 : v > 0.35 ? d.leadingW : x > d.leadingW * 0.5 ? d.leadingW : 0;
        rowMove(row, p, st, target, v);
      } else {
        rowMove(row, p, st, 0, v);
      }
    };
    pointerSession(e, {
      move(ev) {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!mode) {
          if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
          mode = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'swipe' : 'scroll';
          if (mode === 'swipe') row.setAttribute('data-swiping', '');
        }
        if (mode !== 'swipe') return;
        tr.push(ev.clientX, ev.clientY);
        let x = startOffset + dx;
        if (x < 0 && !p.trailing) x = -rubber(-x, d.rowW * 0.5);
        if (x > 0 && !p.leading) x = rubber(x, d.rowW * 0.5);
        x = clamp(x, p.trailing ? -d.rowW : 0, p.leading ? d.rowW : 0);
        st.x = x;
        p.track.style.transform = `translateX(${x}px)`;
      },
      up: end,
      cancel: end,
    });
  });

  // 行打开时，点内容只负责关闭
  doc.addEventListener('click', (e) => {
    if (!isEl(e.target)) return;
    const row = e.target.closest('[data-fd-swipe][data-open]');
    if (row && e.target.closest('.fd-swipe__content')) { e.preventDefault(); e.stopPropagation(); rowClose(row); return; }
    const btn = e.target.closest('.fd-swipe__action');
    if (!btn) return;
    const rowEl = btn.closest('[data-fd-swipe]');
    const p = rowParts(rowEl);
    const st = rowState.get(rowEl) || { x: 0 };
    const ev = emit(rowEl, 'fd:swipe-action', { row: rowEl, action: btn }, true);
    if (btn.hasAttribute('data-fd-swipe-commit') && !ev.defaultPrevented) {
      rowMove(rowEl, p, st, st.x < 0 ? -rowEl.clientWidth : rowEl.clientWidth, 0, () => rowCommit(rowEl, p, st, st.x < 0 ? 'trailing' : 'leading'));
    } else if (!btn.hasAttribute('data-keep-open')) {
      rowClose(rowEl);
    }
  }, true);

  // 键盘等价操作：方向键展开，Esc 收起
  doc.addEventListener('keydown', (e) => {
    if (!isEl(e.target)) return;
    const row = e.target.closest('[data-fd-swipe]');
    // 文本输入、下拉里的方向键要留给它们自己；复选框和单选框不用方向键，可以放行
    if (!row || e.target.closest('textarea, select, input:not([type="checkbox"]):not([type="radio"])')) return;
    const p = rowParts(row);
    if (!p.track) return;
    const st = rowState.get(row) || { x: 0 };
    rowState.set(row, st);
    const d = rowDims(row, p);
    const rtl = getComputedStyle(row).direction === 'rtl';
    const toTrailing = (e.key === 'ArrowLeft') !== rtl;
    if (e.key === 'Escape' && st.x !== 0) { e.preventDefault(); rowClose(row); return; }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    if (e.target.closest('.fd-swipe__actions')) return;
    e.preventDefault();
    for (const r of openRows) if (r !== row) rowClose(r);
    if (toTrailing && p.trailing && st.x === 0) {
      rowMove(row, p, st, -d.trailingW, 0, () => p.trailing.querySelector('button')?.focus({ preventScroll: true }));
    } else if (!toTrailing && p.leading && st.x === 0) {
      rowMove(row, p, st, d.leadingW, 0, () => p.leading.querySelector('button')?.focus({ preventScroll: true }));
    } else if (st.x !== 0) {
      rowClose(row);
    }
  });

  /* ============================================================
   * 页面栈与标签页
   * ============================================================ */
  const stacks = new WeakMap();
  const PUSH_EASE = 'cubic-bezier(.32, .72, 0, 1)';
  const PUSH_MS = 500;

  function headingOf(screen) {
    const h = screen.querySelector('[data-fd-focus], h1, h2');
    if (h && !h.hasAttribute('tabindex')) h.tabIndex = -1;
    return h || screen;
  }

  class Stack {
    constructor(el) {
      this.el = el;
      this.dim = el.querySelector(':scope > .fd-stack__dim');
      if (!this.dim) {
        this.dim = doc.createElement('div');
        this.dim.className = 'fd-stack__dim';
        this.dim.setAttribute('aria-hidden', 'true');
        el.append(this.dim);
      }
      const screens = [...el.querySelectorAll(':scope > .fd-screen')];
      this.root = screens.find((s) => s.hasAttribute('data-root')) || screens[0];
      this.path = [this.root];
      for (const s of screens) this.state(s, s === this.root ? 'active' : 'hidden');
      this.busy = false;
      this.leaving = 0; // 正在退出或排队退出的页面数
      this.queue = Promise.resolve();
    }
    get top() { return this.path[this.path.length - 1]; }
    /** 还能返回几层（正在退出的不算） */
    get depth() { return Math.max(0, this.path.length - 1 - this.leaving); }
    /** 框架重渲染后：丢掉已经移除的页面，新出现的页面先藏起来 */
    refresh() {
      if (this.busy) return;
      const screens = [...this.el.querySelectorAll(':scope > .fd-screen')];
      if (!screens.length) return;
      if (!screens.includes(this.root)) {
        this.root = screens.find((s) => s.hasAttribute('data-root')) || screens[0];
        this.path = [this.root];
      } else this.path = this.path.filter((s) => screens.includes(s));
      this.leaving = 0;
      for (const s of screens) if (s !== this.top && s.dataset.state !== 'hidden') this.state(s, 'hidden');
      if (this.top.dataset.state !== 'active') this.state(this.top, 'active');
      this.chrome();
      syncHistory();
    }
    state(s, name) {
      s.dataset.state = name;
      s.inert = name !== 'active';
      if (name === 'active') s.removeAttribute('aria-hidden'); else s.setAttribute('aria-hidden', 'true');
    }
    backLabel(next, prev) {
      const label = next.querySelector('.fd-navbar__back-label');
      if (label) label.textContent = prev.dataset.title || (prev.querySelector('h1') && prev.querySelector('h1').textContent.trim()) || '返回';
    }
    async push(target, { trigger } = {}) {
      const next = typeof target === 'string' ? doc.getElementById(target) : target;
      if (!next || this.busy || this.top === next || next.parentElement !== this.el) return;
      const prev = this.top;
      this.busy = true;
      next.__fdTrigger = trigger || (doc.activeElement instanceof HTMLElement ? doc.activeElement : null);
      this.backLabel(next, prev);
      this.path.push(next);
      syncHistory();
      next.scrollTop = 0;
      this.state(prev, 'below');
      this.state(next, 'active');
      this.chrome();
      next.classList.add('is-moving');
      const w = this.el.clientWidth;
      const opt = { duration: PUSH_MS, easing: PUSH_EASE };
      const anims = [
        animate(next, [{ transform: `translateX(${w}px)` }, { transform: 'translateX(0)' }], opt),
        animate(prev, [{ transform: 'translateX(0)' }, { transform: `translateX(${-w * 0.3}px)` }], opt),
        animate(this.dim, [{ opacity: 0 }, { opacity: 1 }], opt),
      ];
      this.queue = allSettled(anims); // 期间按下的返回会排在它后面
      await this.queue;
      anims.forEach((a) => a.cancel());
      next.classList.remove('is-moving');
      this.state(prev, 'hidden');
      this.busy = false;
      headingOf(next).focus({ preventScroll: true });
      emit(next, 'fd:push', { screen: next, from: prev });
    }
    /** queued：转场中也记下这次返回；instant：浏览器自己已经做过返回动画时不再重放 */
    pop({ queued = false, instant = false } = {}) {
      if (this.depth < 1 || (this.busy && !queued)) return Promise.resolve();
      this.leaving += 1;
      syncHistory();
      const run = () => this.runPop(instant);
      this.queue = this.busy ? this.queue.then(run) : run();
      return this.queue;
    }
    async runPop(instant) {
      if (this.busy || this.path.length < 2) {
        this.leaving = Math.max(0, this.leaving - 1);
        syncHistory();
        return;
      }
      this.busy = true;
      const top = this.top;
      const below = this.path[this.path.length - 2];
      this.state(below, 'below');
      if (instant) { this.finishPop(top, below, []); return; }
      top.classList.add('is-moving');
      const w = this.el.clientWidth;
      const opt = { duration: PUSH_MS, easing: PUSH_EASE };
      const anims = [
        animate(top, [{ transform: 'translateX(0)' }, { transform: `translateX(${w}px)` }], opt),
        animate(below, [{ transform: `translateX(${-w * 0.3}px)` }, { transform: 'translateX(0)' }], opt),
        animate(this.dim, [{ opacity: 1 }, { opacity: 0 }], opt),
      ];
      await allSettled(anims);
      this.finishPop(top, below, anims);
    }
    finishPop(top, below, anims) {
      anims.forEach((a) => a.cancel());
      top.style.transform = '';
      below.style.transform = '';
      this.dim.style.opacity = '';
      this.path.pop();
      this.leaving = Math.max(0, this.leaving - 1);
      top.classList.remove('is-moving');
      this.state(top, 'hidden');
      this.state(below, 'active');
      this.chrome();
      this.busy = false;
      syncHistory();
      const back = top.__fdTrigger;
      if (back && back.isConnected && !back.closest('[inert]')) back.focus({ preventScroll: true });
      else headingOf(below).focus({ preventScroll: true });
      emit(below, 'fd:pop', { screen: below, from: top });
    }
    async popToRoot() {
      while (this.depth > 0 && !this.busy) await this.pop();
    }
    /** 左缘拖动返回：页面跟手，松手按速度和位置决定完成还是回弹 */
    beginSwipe(e) {
      const top = this.top;
      const below = this.path[this.path.length - 2];
      const w = this.el.clientWidth;
      const startX = e.clientX;
      const startY = e.clientY;
      const tr = tracker();
      tr.push(startX, startY);
      let active = false;
      let aborted = false;
      let dx = 0;
      const frame = () => {
        const p = dx / w;
        top.style.transform = `translateX(${dx}px)`;
        below.style.transform = `translateX(${-w * 0.3 * (1 - p)}px)`;
        this.dim.style.opacity = String(1 - p);
      };
      const finish = () => {
        if (!active) return;
        const v = tr.velocity().x;
        const complete = dx > w * 0.4 || v > 0.5;
        if (complete) { this.leaving += 1; syncHistory(); }
        const target = complete ? w : 0;
        const dist = Math.max(1, Math.abs(target - dx));
        const norm = clamp((v * 1000 * (complete ? 1 : -1)) / dist, -12, 12);
        const sp = { spring: { response: 0.38, damping: 1, velocity: norm } };
        const p0 = dx / w;
        const p1 = target / w;
        const anims = [
          animate(top, [{ transform: `translateX(${dx}px)` }, { transform: `translateX(${target}px)` }], sp),
          animate(below, [{ transform: `translateX(${-w * 0.3 * (1 - p0)}px)` }, { transform: `translateX(${-w * 0.3 * (1 - p1)}px)` }], sp),
          animate(this.dim, [{ opacity: 1 - p0 }, { opacity: 1 - p1 }], sp),
        ];
        allSettled(anims).then(() => {
          if (complete) {
            this.finishPop(top, below, anims);
          } else {
            anims.forEach((a) => a.cancel());
            top.style.transform = '';
            below.style.transform = '';
            this.dim.style.opacity = '';
            top.classList.remove('is-moving');
            this.state(below, 'hidden');
            this.busy = false;
          }
        });
      };
      pointerSession(e, {
        move: (ev) => {
          if (aborted) return;
          const mx = ev.clientX - startX;
          const my = ev.clientY - startY;
          if (!active) {
            if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
            if (Math.abs(my) > Math.abs(mx) || mx < 0) { aborted = true; return; }
            active = true;
            this.busy = true;
            this.state(below, 'below');
            top.classList.add('is-moving');
          }
          tr.push(ev.clientX, ev.clientY);
          dx = clamp(mx, 0, w);
          frame();
        },
        up: finish,
        cancel: finish,
      });
    }
    chrome() { refreshChrome(); }
  }

  const getStack = (el) => {
    let s = stacks.get(el);
    if (!s) { s = new Stack(el); stacks.set(el, s); }
    return s;
  };
  FD.stack = getStack;

  /* iOS 26 外观（默认）：手机上向下滚动，标签栏收成一个圆按钮；
   * 向上滚动、回到顶部、换页、点按它时恢复。不需要时在标签栏上写 data-fd-minimize="off"。
   * 当前是不是这个外观，看 ios26.css 有没有给出 --fd-float-h：经典外观或没引入它时为空，标签栏就不收，也没有透镜。 */
  const narrowMQ = matchMedia('(max-width: 47.99rem)');
  const scrollMemo = new WeakMap(); // 每个滚动容器：上次位置、本次方向的起点
  let expandCount = 0;
  const isFloating = (bar) => !bar.classList.contains('fd-tabbar--bar') && !!getComputedStyle(bar).getPropertyValue('--fd-float-h');
  const canMinimize = (bar) => narrowMQ.matches && bar.dataset.fdMinimize !== 'off' && isFloating(bar);
  function expandTabbars() {
    for (const bar of doc.querySelectorAll('.fd-tabbar[data-minimized]')) bar.removeAttribute('data-minimized');
    expandCount += 1; // 展开后要重新滚过一段才再收起
  }
  doc.addEventListener('scroll', (e) => {
    const page = e.target === doc;
    if (!page && !(isEl(e.target) && e.target.classList.contains('fd-screen'))) return;
    const el = page ? doc.scrollingElement : e.target;
    const y = el.scrollTop;
    if (y > el.scrollHeight - el.clientHeight + 1) return; // 底部回弹不算方向
    let memo = scrollMemo.get(el);
    if (!memo) scrollMemo.set(el, memo = { y: 0, from: 0, dir: 0, seen: expandCount }); // 页面从顶部开始
    if (memo.seen !== expandCount) Object.assign(memo, { from: memo.y, dir: 0, seen: expandCount });
    const dir = Math.sign(y - memo.y);
    if (dir && dir !== memo.dir) Object.assign(memo, { from: memo.y, dir });
    memo.y = y;
    const app = !page && el.closest('.fd-app');
    const bar = page ? doc.querySelector('.fd-tabbar') : app && app.querySelector(':scope > .fd-tabbar');
    if (!bar || !canMinimize(bar)) return;
    if (y <= 0) { expandTabbars(); return; }
    if (Math.abs(y - memo.from) < 24) return; // 手指的细微抖动不算
    if (memo.dir < 0) bar.removeAttribute('data-minimized');
    else if (y > 48 && !bar.hasAttribute('data-lifted') && !(bar.contains(doc.activeElement) && doc.activeElement.matches(':focus-visible'))) bar.setAttribute('data-minimized', '');
  }, { capture: true, passive: true });
  // 收起时点当前标签只做展开，不当成「再点一次回到顶部」
  doc.addEventListener('click', (e) => {
    const bar = isEl(e.target) && e.target.closest('.fd-tabbar[data-minimized]');
    if (!bar) return;
    const blocked = canMinimize(bar) && !e.target.closest('.fd-tabbar__item:not([aria-selected="true"], [aria-current="page"])');
    expandTabbars();
    if (blocked) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  doc.addEventListener('focusin', (e) => {
    if (isEl(e.target) && e.target.closest('.fd-tabbar[data-minimized]') && e.target.matches(':focus-visible')) expandTabbars();
  });
  narrowMQ.addEventListener('change', expandTabbars);

  /** 看得见的页面决定外框：data-hide-tabbar 收起标签栏；控制中心页（压暗的壁纸）让标签栏跟着变深 */
  function refreshChrome() {
    expandTabbars();
    const panel = doc.querySelector('.fd-panel.is-active');
    const stackEl = (panel || doc).querySelector('.fd-stack');
    const s = stackEl && stacks.get(stackEl);
    root.dataset.fdTabbar = s && s.top.hasAttribute('data-hide-tabbar') ? 'hidden' : 'shown';
    const screen = s ? s.top : (panel || doc).querySelector('.fd-screen');
    if (screen && screen.classList.contains('fd-wallpaper') && screen.querySelector('.fd-cc')) root.dataset.fdChrome = 'dim';
    else delete root.dataset.fdChrome;
  }

  doc.addEventListener('click', (e) => {
    if (!isEl(e.target)) return;
    const push = e.target.closest('[data-fd-push]');
    if (push) {
      const stackEl = push.closest('.fd-stack');
      if (stackEl) { e.preventDefault(); getStack(stackEl).push(push.dataset.fdPush, { trigger: push }); }
      return;
    }
    const pop = e.target.closest('[data-fd-pop]');
    if (pop) {
      const stackEl = pop.closest('.fd-stack');
      if (stackEl) { e.preventDefault(); getStack(stackEl).pop(); }
    }
  });
  doc.addEventListener('pointerdown', (e) => {
    if (!isEl(e.target) || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const el = e.target.closest('.fd-stack');
    if (!el) return;
    const stack = stacks.get(el);
    if (!stack || stack.busy || stack.path.length < 2) return;
    if (e.clientX - el.getBoundingClientRect().left > 24) return;
    stack.beginSwipe(e);
  });

  /* 透镜（iOS 26 外观）：按住或切换标签时，灰色选中块升起成一块玻璃，走得越快拉得越长、压得越扁，里面的图标放大，
   * 盖到哪半边，哪半边变色；按住可以左右拖，松手才切换。落定后全部拆掉，回到 CSS 画的灰块。
   * 变色靠两层临时复制的标签：底层是没选中的样子，透镜盖住的地方挖掉；顶层是选中的样子，只在透镜里露出来。
   * 不需要时在标签栏上写 data-fd-lens="off"。 */
  const plainMQ = matchMedia('(prefers-contrast: more), (forced-colors: active)');
  const canLens = (bar) => isFloating(bar) && bar.dataset.fdLens !== 'off' && !reduced() && !plainMQ.matches
    && !bar.hasAttribute('data-minimized')
    && !bar.getAnimations().some((a) => /width|size/.test(a.transitionProperty || '')); // 正从圆按钮展开，位置还没定
  /** 弹簧往前走一小步；response、damping 的含义同 FD.spring */
  const pull = (q, goal, response, damping, dt) => {
    const k = (2 * Math.PI) / response;
    q.d += (k * k * (goal - q.v) - 2 * damping * k * q.d) * dt;
    q.v += q.d * dt;
  };

  /** 给一条标签栏装上透镜，返回「去往某个标签」的函数；透镜用不了时它只记住位置，灰块照常由 CSS 滑过去 */
  function tabLens(bar, tabs, current) {
    const x = { v: 0, d: 0 }; // 中心的位置（px）和速度（px/s）
    const stretch = { v: 0, d: 0 }; // 拉长的比例
    const lift = { v: 0, d: 0 }; // 升起的程度，0 是平时的灰块
    let at = current(); // 平时停在哪个标签上
    let parts = null; // 升起期间的元素和尺寸
    let grip = null; // 正按着的手指
    let flying = false; // 还在路上
    let aim = 0;
    let raf = 0;
    let then = 0;

    const takeoff = () => {
      if (parts) return true;
      if (!at || !canLens(bar)) return false;
      const el = doc.createElement('span');
      el.className = 'fd-tabbar__lens';
      el.setAttribute('aria-hidden', 'true');
      el.innerHTML = '<span class="fd-tabbar__lens-glass"></span><span class="fd-tabbar__lens-off"></span><span class="fd-tabbar__lens-on"><span></span></span>';
      bar.append(el);
      const box = el.getBoundingClientRect(); // 铺满标签栏，下面的位置都相对它
      const spots = new Map(); // 每个标签的位置
      for (const t of tabs) {
        const r = t.getBoundingClientRect();
        if (r.width) spots.set(t, { left: r.left - box.left, top: r.top - box.top, width: r.width, height: r.height, mid: r.left - box.left + r.width / 2 });
      }
      const from = spots.get(at);
      // 标签栏没显示，或者整个应用正被缩放（弹层打开时），量出来的位置不能用
      if (!from || Math.abs(box.width - el.offsetWidth) > 1) { el.remove(); return false; }
      const [glass, off, on] = el.children;
      const zoom = on.firstElementChild;
      for (const layer of [off, zoom]) {
        for (const [t, spot] of spots) {
          const copy = doc.createElement('span');
          copy.className = t.className;
          if (layer === zoom) copy.setAttribute('aria-selected', 'true'); // 直接套用选中态的样式，项目改过也跟得上
          copy.append(...[...t.childNodes].map((n) => n.cloneNode(true)));
          for (const n of copy.querySelectorAll('[id]')) n.removeAttribute('id');
          for (const k of ['left', 'top', 'width', 'height']) copy.style[k] = `${spot[k]}px`;
          layer.append(copy);
        }
      }
      parts = { el, glass, off, on, zoom, spots, W: box.width, H: box.height, wide: from.width, high: from.height, y: from.top + from.height / 2 };
      x.v = from.mid;
      x.d = 0;
      draw();
      bar.setAttribute('data-lifted', '');
      return true;
    };

    const draw = () => {
      const { glass, off, on, zoom, W, H, wide, high, y } = parts;
      const up = clamp(lift.v, 0, 1);
      const k = 1 + stretch.v;
      const w = (wide + high * 0.15 * lift.v) * k;
      const h = (high * (1 + lift.v / 3)) / Math.sqrt(k);
      const l = x.v - w / 2;
      const t = y - h / 2;
      const r = Math.min(w, h) / 2;
      const arc = `A${r} ${r} 0 0 1`;
      // 玻璃先出现、灰底后退，两者重叠一段，选中块中途不会看不见
      glass.style.cssText = `left:${l}px;top:${t}px;width:${w}px;height:${h}px;--fd-lens-glass:${Math.sqrt(up)};--fd-lens-fill:${1 - up ** 3}`;
      off.style.clipPath = `path(evenodd, "M-20 -20H${W + 20}V${H + 20}H-20ZM${l + r} ${t}H${l + w - r}${arc} ${l + w} ${t + r}V${t + h - r}${arc} ${l + w - r} ${t + h}H${l + r}${arc} ${l} ${t + h - r}V${t + r}${arc} ${l + r} ${t}Z")`;
      on.style.clipPath = `inset(${t}px ${W - l - w}px ${H - t - h}px ${l}px round ${r}px)`;
      zoom.style.transformOrigin = `${x.v}px ${y}px`;
      zoom.style.transform = `scale(${1 + 0.18 * lift.v})`;
    };

    const land = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      if (!parts) return;
      parts.el.remove();
      parts = null;
      grip = null;
      flying = false;
      for (const q of [stretch, lift]) q.v = q.d = 0;
      // 真图标的「弹一下」已经在透镜底下播过，直接停在终态
      for (const a of bar.getAnimations({ subtree: true })) if (a.animationName === 'fd-tab-pop') a.finish();
      bar.removeAttribute('data-lifted');
    };

    const frame = (now) => {
      raf = 0;
      if (!parts) return;
      if (!parts.el.isConnected || Math.abs(parts.el.offsetWidth - parts.W) > 1) { land(); return; } // 被框架移除，或窗口变了宽度
      const dt = clamp(now - then, 0, 40) / 1000;
      then = now;
      const steps = Math.max(1, Math.ceil(dt / 0.004));
      for (let i = 0; i < steps; i += 1) {
        const h = dt / steps;
        const drag = grip && grip.moved;
        pull(x, aim, drag ? 0.18 : 0.42, drag ? 1 : 0.8, h);
        const speed = Math.abs(x.d);
        pull(stretch, 0.34 * (1 - Math.exp(-speed / 650)), 0.3, 0.5, h);
        if (flying && Math.abs(x.v - aim) < 9 && speed < 260) flying = false; // 快到位就落下，不等回弹走完
        const high = grip || flying;
        pull(lift, high ? 1 : 0, high ? 0.22 : 0.36, high ? 0.85 : 0.74, h);
      }
      const quiet = (q, goal, dv, dd) => Math.abs(q.v - goal) < dv && Math.abs(q.d) < dd;
      if (!grip && !flying && quiet(x, aim, 0.05, 1) && quiet(stretch, 0, 0.002, 0.02) && quiet(lift, 0, 0.002, 0.02)) { land(); return; }
      draw();
      raf = requestAnimationFrame(frame);
    };

    const head = (to) => {
      aim = to;
      flying = Math.abs(x.v - aim) > 9;
      if (!raf) { then = performance.now(); raf = requestAnimationFrame(frame); }
    };

    const go = (t) => {
      if (t === at && !parts) return;
      const ready = takeoff(); // 从原来那个标签上升起
      at = t;
      const spot = ready && parts.spots.get(t);
      if (spot) head(spot.mid);
      else land();
    };

    bar.addEventListener('pointerdown', (e) => {
      const t = isEl(e.target) && e.target.closest('[role="tab"]');
      if (!e.isPrimary || e.button !== 0 || !tabs.includes(t) || t.disabled || !takeoff()) return;
      const me = { moved: false };
      grip = me;
      const { el, spots } = parts;
      const box = el.getBoundingClientRect();
      const mids = [...spots.values()].map((s) => s.mid);
      const lo = Math.min(...mids);
      const hi = Math.max(...mids);
      head(spots.get(t).mid);
      pointerSession(e, {
        move(ev) {
          if (grip !== me || (!me.moved && Math.abs(ev.clientX - e.clientX) < 6)) return;
          me.moved = true;
          const px = ev.clientX - box.left;
          head(px < lo ? lo - rubber(lo - px, 12) : px > hi ? hi + rubber(px - hi, 12) : px);
        },
        up(ev) {
          if (grip !== me) return;
          grip = null;
          if (ev.clientY < box.top - 32 || ev.clientY > box.bottom + 32) { go(current()); return; } // 移开了再松手：放弃
          let to = t;
          if (me.moved) { // 拖过之后，选离手指最近的
            for (const [tab, s] of spots) if (!tab.disabled && Math.abs(s.mid - aim) < Math.abs(spots.get(to).mid - aim)) to = tab;
          }
          // 自己触发点击，长按后松手也算数；浏览器随后补发的那次吞掉，免得被当成「再点一次」
          const eat = (c) => {
            if (!c.isTrusted || !c.detail || !bar.contains(c.target)) return;
            c.preventDefault();
            c.stopPropagation();
            stop();
          };
          const stop = () => { removeEventListener('click', eat, true); removeEventListener('pointerdown', stop, true); };
          addEventListener('click', eat, true);
          addEventListener('pointerdown', stop, true);
          setTimeout(stop, 400);
          if (!me.moved || to !== current()) to.click();
          if (me.moved && bar.contains(doc.activeElement)) to.focus({ preventScroll: true });
          go(current()); // 点击被项目拦下时，回到原来的标签
        },
        cancel() {
          if (grip !== me) return;
          grip = null;
          go(current());
        },
      });
    });
    return go;
  }

  function initTabs(bar) {
    if (bar.__fdTabs) return;
    bar.__fdTabs = true;
    const tabs = [...bar.querySelectorAll('[role="tab"]')];
    if (!bar.hasAttribute('role')) bar.setAttribute('role', 'tablist');
    const panelOf = (t) => doc.getElementById(t.getAttribute('aria-controls'));
    const current = () => tabs.find((t) => t.getAttribute('aria-selected') === 'true') || tabs[0];
    const paint = () => {
      const i = tabs.indexOf(current());
      bar.style.setProperty('--fd-tab-n', String(tabs.length));
      bar.style.setProperty('--fd-tab-i', String(Math.max(0, i)));
    };
    const moveLens = tabLens(bar, tabs, current);
    const select = (t, focus) => {
      if (current() === t && t.getAttribute('aria-selected') === 'true') {
        const panel = panelOf(t);
        const stackEl = panel && panel.querySelector('.fd-stack');
        const s = stackEl && stacks.get(stackEl);
        if (s && s.path.length > 1) s.popToRoot();
        else if (panel) {
          const screen = (s && s.top) || panel.querySelector('.fd-screen') || panel;
          screen.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' });
        }
        return;
      }
      for (const x of tabs) {
        const on = x === t;
        x.setAttribute('aria-selected', String(on));
        x.tabIndex = on ? 0 : -1;
        const p = panelOf(x);
        if (p) { p.classList.toggle('is-active', on); p.inert = !on; }
      }
      paint();
      refreshChrome();
      moveLens(t);
      syncHistory(); // 返回键只作用于看得见的这一页
      if (focus) t.focus();
      const panel = panelOf(t);
      if (panel) replayAppear(panel);
      emit(bar, 'fd:tab', { tab: t, panel });
    };
    for (const t of tabs) {
      t.tabIndex = t === current() ? 0 : -1;
      const p = panelOf(t);
      if (p) { p.classList.toggle('is-active', t === current()); p.inert = t !== current(); }
      t.addEventListener('click', () => select(t, false));
      t.addEventListener('keydown', (e) => {
        const i = tabs.indexOf(t);
        let n = -1;
        if (e.key === 'ArrowRight') n = (i + 1) % tabs.length;
        else if (e.key === 'ArrowLeft') n = (i - 1 + tabs.length) % tabs.length;
        else if (e.key === 'Home') n = 0;
        else if (e.key === 'End') n = tabs.length - 1;
        if (n >= 0) { e.preventDefault(); select(tabs[n], true); }
      });
    }
    paint();
    refreshChrome();
    bar.select = (key) => {
      const t = typeof key === 'number' ? tabs[key] : tabs.find((x) => x.id === key || x.getAttribute('aria-controls') === key);
      if (t) select(t, false);
    };
  }

  /* ============================================================
   * 灵动岛与横幅
   * ============================================================ */
  FD.island = {
    get el() { return doc.querySelector('.fd-island'); },
    set(state) {
      const el = this.el;
      if (!el) return;
      const compact = el.querySelector('.fd-island__compact');
      const full = el.querySelector('.fd-island__expanded');
      /* 先记下键盘焦点在哪一半：raise() 会让弹出层重新入栈，之后再读就不准了 */
      const focused = doc.activeElement;
      const inCompact = !!compact && compact.contains(focused);
      const inFull = !!full && full.contains(focused);
      if (state !== 'hidden') raise(el);
      el.dataset.state = state;
      if (compact) compact.setAttribute('aria-expanded', String(state === 'expanded'));
      /* 看不见的那一半会离开键盘顺序（见 patterns.css）；焦点所在的一半消失时，交给留下的那一半 */
      if (state === 'expanded' && inCompact && full) {
        const to = full.querySelector('[data-fd-island-collapse]') || full.querySelector(FOCUSABLE);
        if (to) to.focus({ preventScroll: true });
      } else if (state === 'compact' && inFull && compact) {
        compact.focus({ preventScroll: true });
      } else if (state === 'hidden' && (inCompact || inFull)) {
        focused.blur();
      }
      emit(el, 'fd:island', { state });
    },
    show() { this.set('compact'); },
    hide() { this.set('hidden'); },
    expand() { this.set('expanded'); },
    collapse() { this.set('compact'); },
  };
  doc.addEventListener('click', (e) => {
    if (!isEl(e.target)) return;
    if (e.target.closest('.fd-island__compact')) { FD.island.expand(); return; }
    if (e.target.closest('[data-fd-island-collapse]')) FD.island.collapse();
  });
  doc.addEventListener('pointerdown', (e) => {
    const el = FD.island.el;
    if (el && el.dataset.state === 'expanded' && isEl(e.target) && !el.contains(e.target)) FD.island.collapse();
  }, true);
  doc.addEventListener('keydown', (e) => {
    const el = FD.island.el;
    if (e.key === 'Escape' && el && el.dataset.state === 'expanded' && !menuOpen) FD.island.collapse();
  });

  FD.banner = function banner({ title = '', text = '', time = '刚刚', icon: glyph = 'bell-fill', color, duration = 4500, onClick } = {}) {
    let host = doc.querySelector('.fd-banner-host');
    if (!host) {
      host = doc.createElement('div');
      host.className = 'fd-banner-host';
      host.setAttribute('popover', 'manual');
      host.setAttribute('role', 'region');
      host.setAttribute('aria-live', 'polite');
      host.setAttribute('aria-label', '通知');
      doc.body.append(host);
      if (hasPopover) host.showPopover();
    }
    const item = doc.createElement('div');
    item.className = 'fd-banner';
    item.innerHTML =
      `<span class="fd-appicon" style="${color ? `--bg:${esc(color)}` : ''}">${icon(glyph)}</span>` +
      `<div class="fd-banner__body"><p class="fd-banner__head"><strong>${esc(title)}</strong><span class="fd-banner__time">${esc(time)}</span></p>` +
      `<p class="fd-banner__text">${esc(text)}</p></div>`;
    host.append(item);
    if (doc.querySelector('dialog[open]')) raise(host);
    settle(animate(item, [{ translate: '0 -140%', scale: 0.92, opacity: 0 }, { translate: '0 0', scale: 1, opacity: 1 }], { spring: { response: 0.5, damping: 0.8 } }));

    let timer = 0;
    let gone = false;
    const dismiss = () => {
      if (gone) return;
      gone = true;
      clearTimeout(timer);
      const a = animate(item, [{ translate: item.style.translate || '0 0', opacity: 1 }, { translate: '0 -140%', opacity: 0 }], { duration: 260, easing: 'cubic-bezier(.32, .72, 0, 1)' });
      settle(a, () => item.remove());
    };
    const arm = () => { clearTimeout(timer); if (duration > 0) timer = setTimeout(dismiss, duration); };
    arm();
    item.addEventListener('pointerenter', () => clearTimeout(timer));
    item.addEventListener('pointerleave', arm);
    let dragged = false;
    item.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const sy = e.clientY;
      const tr = tracker();
      tr.push(e.clientX, e.clientY);
      dragged = false;
      let y = 0;
      const end = () => {
        if (!dragged) return;
        const v = tr.velocity().y;
        if (y < -24 || v < -0.3) dismiss();
        else {
          item.style.translate = '0 0';
          settle(animate(item, [{ translate: `0 ${y}px` }, { translate: '0 0' }], { spring: { response: 0.4, damping: 0.8 } }));
        }
      };
      pointerSession(e, {
        move(ev) {
          const dy = ev.clientY - sy;
          if (!dragged && Math.abs(dy) < 4) return;
          dragged = true;
          tr.push(ev.clientX, ev.clientY);
          y = Math.min(0, dy) + Math.max(0, dy) * 0.15;
          item.style.translate = `0 ${y}px`;
        },
        up: end,
        cancel: end,
      });
    });
    item.addEventListener('click', () => { if (dragged) { dragged = false; return; } if (onClick) onClick(); dismiss(); });
    return { dismiss, element: item };
  };

  /* ============================================================
   * 滚轮选择器
   * ============================================================ */
  function initWheel(w) {
    if (w.__fdWheel) return;
    const items = [...w.querySelectorAll('.fd-wheel__item')];
    if (!items.length) return; // 选项还没生成：先不标记，等调用 FD.init(容器) 时再来
    w.__fdWheel = true;
    w.setAttribute('role', 'listbox');
    w.tabIndex = 0;
    const label = w.id || `fd-wheel-${Math.random().toString(36).slice(2, 7)}`;
    items.forEach((it, i) => { it.setAttribute('role', 'option'); if (!it.id) it.id = `${label}-${i}`; });
    const h = () => items[0].offsetHeight || 36;
    const key = (it) => it.dataset.value ?? it.textContent.trim();
    const preset = Object.hasOwn(w, 'value') ? String(w.value) : null; // 初始化之前就赋过的值
    let idx = Math.max(0, items.findIndex((it) => (preset !== null ? key(it) === preset : it.getAttribute('aria-selected') === 'true' || it.hasAttribute('data-selected'))));
    let ready = false;
    let tick = false;
    let endTimer = 0;
    let quietUntil = 0; // 程序设定位置时不触发 change，和原生控件一致
    const quiet = () => { quietUntil = performance.now() + 400; };

    const paint = () => {
      const f = w.scrollTop / h();
      const near = Math.round(f);
      for (let i = Math.max(0, near - 5); i <= Math.min(items.length - 1, near + 5); i += 1) {
        const d = i - f;
        const a = Math.min(Math.abs(d), 3);
        const st = items[i].style;
        st.setProperty('--rx', `${(d * -20).toFixed(1)}deg`);
        st.setProperty('--sc', (1 - a * 0.07).toFixed(3));
        st.setProperty('--op', Math.max(0.2, 1 - a * 0.3).toFixed(3));
      }
      const ni = clamp(near, 0, items.length - 1);
      if (ni !== idx || !ready) {
        idx = ni;
        items.forEach((it, i) => it.setAttribute('aria-selected', String(i === idx)));
        w.setAttribute('aria-activedescendant', items[idx].id);
      }
    };
    const commit = () => w.dispatchEvent(new Event('change', { bubbles: true }));
    const to = (i, smooth = true) => w.scrollTo({ top: clamp(i, 0, items.length - 1) * h(), behavior: smooth && !reduced() ? 'smooth' : 'auto' });
    Object.defineProperty(w, 'value', {
      get: () => key(items[idx]),
      set: (v) => { const i = items.findIndex((it) => key(it) === String(v)); if (i >= 0) { quiet(); idx = i; to(i, false); paint(); } },
    });
    w.addEventListener('scroll', () => {
      if (!tick) { tick = true; requestAnimationFrame(() => { tick = false; paint(); }); }
      clearTimeout(endTimer);
      endTimer = setTimeout(() => { if (ready && performance.now() > quietUntil) commit(); }, 140);
    }, { passive: true });
    w.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : e.key === 'PageDown' ? 5 : e.key === 'PageUp' ? -5 : 0;
      if (step) { e.preventDefault(); to(idx + step); }
      else if (e.key === 'Home') { e.preventDefault(); to(0); }
      else if (e.key === 'End') { e.preventDefault(); to(items.length - 1); }
    });
    w.addEventListener('click', (e) => {
      const it = isEl(e.target) && e.target.closest('.fd-wheel__item');
      if (it && !w.__dragged) to(items.indexOf(it));
    });
    // 鼠标拖动：触屏靠原生滚动，鼠标需要自己实现
    w.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      const sy = e.clientY;
      const s0 = w.scrollTop;
      let moved = false;
      w.style.scrollSnapType = 'none';
      w.__dragged = false;
      const end = () => {
        w.style.scrollSnapType = '';
        w.scrollTo({ top: clamp(Math.round(w.scrollTop / h()), 0, items.length - 1) * h(), behavior: 'auto' });
        setTimeout(() => { w.__dragged = false; }, 0);
      };
      pointerSession(e, {
        move(ev) {
          if (!moved && Math.abs(ev.clientY - sy) < 4) return;
          moved = true;
          w.__dragged = true;
          w.scrollTop = s0 - (ev.clientY - sy);
        },
        up: end,
        cancel: end,
      });
    });
    // 弹层打开前高度为 0：等它有了高度再定位到初始项
    const place = () => {
      if (w.offsetHeight <= 0) return false;
      quiet();
      w.scrollTop = idx * h();
      ready = false;
      paint();
      ready = true;
      return true;
    };
    if (!place() && 'ResizeObserver' in window) {
      const ro = new ResizeObserver(() => { if (place()) ro.disconnect(); });
      ro.observe(w);
    }
  }
  FD.wheel = { init: initWheel };

  /* ============================================================
   * 滑块、步进器、搜索
   * ============================================================ */
  function initSlider(input) {
    if (input.__fdSlider) { input.__fdSlider(); return; } // 脚本或框架改过值：只需重画填充
    const paint = () => {
      const min = Number(input.min) || 0;
      const max = Number(input.max) || 100;
      input.style.setProperty('--p', `${((input.value - min) / (max - min)) * 100}%`);
    };
    input.__fdSlider = paint;
    input.addEventListener('input', paint);
    paint();
  }

  function initVSlider(el) {
    if (el.__fdVSlider) return;
    el.__fdVSlider = true;
    const min = Number(el.dataset.min) || 0;
    const max = el.dataset.max ? Number(el.dataset.max) : 100;
    const step = Number(el.dataset.step) || 1;
    // 框架可能在初始化之前就给 value 赋过值
    let value = Number(Object.hasOwn(el, 'value') ? el.value : el.getAttribute('aria-valuenow')) || 0;
    el.setAttribute('role', 'slider');
    el.setAttribute('aria-orientation', 'vertical');
    el.setAttribute('aria-valuemin', String(min));
    el.setAttribute('aria-valuemax', String(max));
    if (!el.hasAttribute('tabindex')) el.tabIndex = 0;
    const set = (v, fire = true) => {
      v = clamp(Math.round(v / step) * step, min, max);
      const changed = v !== value;
      value = v;
      el.style.setProperty('--p', `${((v - min) / (max - min)) * 100}%`);
      el.setAttribute('aria-valuenow', String(v));
      if (fire && changed) el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    Object.defineProperty(el, 'value', { get: () => value, set: (v) => set(Number(v), false) });
    set(value, false);
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const r = el.getBoundingClientRect();
      const from = (ev) => min + (1 - (ev.clientY - r.top) / r.height) * (max - min);
      set(from(e));
      pointerSession(e, {
        move(ev) { set(from(ev)); },
        up() { el.dispatchEvent(new Event('change', { bubbles: true })); },
      });
    });
    el.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? step : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -step : e.key === 'PageUp' ? step * 10 : e.key === 'PageDown' ? -step * 10 : 0;
      if (d) { e.preventDefault(); set(value + d); el.dispatchEvent(new Event('change', { bubbles: true })); }
      else if (e.key === 'Home') { e.preventDefault(); set(min); }
      else if (e.key === 'End') { e.preventDefault(); set(max); }
    });
  }

  doc.addEventListener('click', (e) => {
    if (!isEl(e.target)) return;
    const btn = e.target.closest('[data-fd-stepper] button');
    if (!btn) return;
    const box = btn.closest('[data-fd-stepper]');
    const min = box.dataset.min === undefined ? -Infinity : Number(box.dataset.min);
    const max = box.dataset.max === undefined ? Infinity : Number(box.dataset.max);
    const step = Number(box.dataset.step) || 1;
    const out = doc.getElementById(box.dataset.fdStepper) || box.querySelector('output');
    let v = Number(box.dataset.value ?? (out && out.textContent) ?? 0) || 0;
    v = clamp(v + (btn === box.querySelector('button:last-of-type') ? step : -step), min, max);
    box.dataset.value = String(v);
    if (out) out.textContent = String(v);
    const [dec, inc] = box.querySelectorAll('button');
    if (dec) dec.disabled = v <= min;
    if (inc) inc.disabled = v >= max;
    emit(box, 'fd:step', { value: v });
  });

  const searchOf = (el) => (isEl(el) ? el.closest('[data-fd-search]') : null);
  function searchFilter(s) {
    const input = s.querySelector('input');
    const q = input.value.trim().toLowerCase();
    emit(s, 'fd:search', { query: q });
    const list = s.dataset.fdFilter && doc.querySelector(s.dataset.fdFilter);
    if (!list) return;
    let shown = 0;
    for (const item of list.querySelectorAll('[data-search], :scope > *')) {
      if (item.matches('.fd-empty')) continue;
      const hit = !q || (item.dataset.search ?? item.textContent).toLowerCase().includes(q);
      item.hidden = !hit;
      if (hit) shown += 1;
    }
    const empty = s.dataset.fdEmpty && doc.querySelector(s.dataset.fdEmpty);
    if (empty) empty.hidden = shown > 0;
  }
  doc.addEventListener('focusin', (e) => { const s = searchOf(e.target); if (s) s.setAttribute('data-active', ''); });
  doc.addEventListener('focusout', (e) => {
    const s = searchOf(e.target);
    if (!s || (e.relatedTarget && s.contains(e.relatedTarget))) return;
    if (!s.querySelector('input').value) s.removeAttribute('data-active');
  });
  doc.addEventListener('input', (e) => { const s = searchOf(e.target); if (s && e.target.matches('input')) searchFilter(s); });
  doc.addEventListener('click', (e) => {
    if (!isEl(e.target)) return;
    const clear = e.target.closest('.fd-search__clear');
    const cancel = e.target.closest('.fd-search__cancel');
    const s = searchOf(e.target);
    if (!s) return;
    const input = s.querySelector('input');
    if (clear) { input.value = ''; searchFilter(s); input.focus(); }
    if (cancel) { input.value = ''; searchFilter(s); input.blur(); s.removeAttribute('data-active'); }
  });
  doc.addEventListener('keydown', (e) => {
    const s = e.key === 'Escape' && searchOf(e.target);
    if (!s) return;
    const input = s.querySelector('input');
    if (input.value) { input.value = ''; searchFilter(s); } else { input.blur(); s.removeAttribute('data-active'); }
  });

  /* ============================================================
   * 出场动画：圆环、折线、柱状图、数字
   * ============================================================ */
  const seen = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries) => {
      for (const en of entries) {
        if (!en.isIntersecting) continue;
        seen.unobserve(en.target);
        en.target.classList.add('is-in');
        if (en.target.dataset.fdCount !== undefined) countUp(en.target);
      }
    }, { threshold: 0.25 })
    : null;

  function countUp(el) {
    const to = Number(el.dataset.fdCount);
    const dec = Number(el.dataset.fdDecimals) || 0;
    const fmt = (v) => v.toLocaleString(undefined, { minimumFractionDigits: dec, maximumFractionDigits: dec });
    if (reduced()) { el.textContent = fmt(to); return; }
    const t0 = performance.now();
    const dur = 900;
    const step = (t) => {
      const p = clamp((t - t0) / dur, 0, 1);
      el.textContent = fmt(to * (1 - (1 - p) ** 3));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function observeAppear(scope) {
    scope.querySelectorAll('.fd-ring, [data-fd-appear], [data-fd-count]').forEach((el) => {
      if (el.__fdSeen) return;
      el.__fdSeen = true;
      if (seen) seen.observe(el);
      else { el.classList.add('is-in'); if (el.dataset.fdCount !== undefined) el.textContent = el.dataset.fdCount; }
    });
  }
  /** 切回标签页时重播一次出场动画 */
  function replayAppear(scope) {
    const els = [...scope.querySelectorAll('.fd-ring.is-in, [data-fd-appear].is-in')];
    if (!els.length) return;
    els.forEach((el) => el.classList.remove('is-in'));
    void scope.offsetWidth;
    requestAnimationFrame(() => requestAnimationFrame(() => els.forEach((el) => el.classList.add('is-in'))));
  }

  /* ============================================================
   * 编辑模式：拖动排序、删除、新增
   * ============================================================ */
  FD.edit = {
    enter(c) { c.setAttribute('data-editing', ''); emit(c, 'fd:edit', { editing: true }); },
    exit(c) { c.removeAttribute('data-editing'); emit(c, 'fd:edit', { editing: false }); },
    toggle(c) { if (c.hasAttribute('data-editing')) this.exit(c); else this.enter(c); },
  };
  FD.add = (c, el) => {
    flip(c, () => c.append(el), { skip: el });
    settle(animate(el, [{ scale: 0.7, opacity: 0 }, { scale: 1, opacity: 1 }], { spring: { response: 0.45, damping: 0.78 } }));
    emit(c, 'fd:reorder', { container: c, order: [...c.children] });
  };
  FD.remove = (item) => {
    const c = item.parentElement;
    const shrink = () => animate(item, [{ scale: 1, opacity: 1 }, { scale: 0.6, opacity: 0 }], { duration: 200, easing: 'cubic-bezier(.4, 0, 1, 1)' });
    let taken = false;
    const animateOut = () => { taken = true; return played(shrink()); };
    const ev = emit(item, 'fd:remove', { item, animateOut }, true);
    if (taken || ev.defaultPrevented) return;
    const gone = () => { flip(c, () => item.remove()); emit(c, 'fd:reorder', { container: c, order: [...c.children] }); };
    settle(shrink(), gone);
  };
  doc.addEventListener('click', (e) => {
    if (!isEl(e.target)) return;
    const btn = e.target.closest('.fd-widget__remove, [data-fd-remove]');
    if (!btn) return;
    const item = btn.closest('[data-fd-reorder] > *');
    if (item) { e.preventDefault(); FD.remove(item); }
  });

  doc.addEventListener('pointerdown', (e) => {
    if (!isEl(e.target) || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const c = e.target.closest('[data-fd-reorder][data-editing]');
    if (!c || e.target.closest('.fd-widget__remove, [data-fd-remove]')) return;
    const item = [...c.children].find((k) => k.contains(e.target));
    if (!item) return;
    const home = item.nextSibling; // 拖动前的位置
    const sx = e.clientX;
    const sy = e.clientY;
    const r0 = item.getBoundingClientRect();
    const grabX = sx - r0.left;
    const grabY = sy - r0.top;
    let dragging = false;
    let tx = 0;
    let ty = 0;
    let scrollDir = 0;
    let raf = 0;
    let last = { x: sx, y: sy };
    const scroller = item.closest('.fd-screen') || null;
    const follow = () => {
      const r = item.getBoundingClientRect();
      const baseL = r.left - tx;
      const baseT = r.top - ty;
      tx = last.x - grabX - baseL;
      ty = last.y - grabY - baseT;
      item.style.translate = `${tx}px ${ty}px`;
    };
    // 命中检测用「布局位置」（相对容器），不用视觉位置：刚让位的小组件还在做回位动画，
    // 它的视觉位置仍盖着指针，用视觉位置会被判成再次命中，造成来回交换。
    let slots = new Map();
    let blocked = null;
    const toSlots = (rects) => {
      const cr = c.getBoundingClientRect();
      return new Map([...rects].map(([k, r]) => [k, { l: r.left - cr.left, t: r.top - cr.top, r: r.right - cr.left, b: r.bottom - cr.top }]));
    };
    const inside = (k) => {
      const s = slots.get(k);
      if (!s) return false;
      const cr = c.getBoundingClientRect();
      const px = last.x - cr.left;
      const py = last.y - cr.top;
      return px > s.l && px < s.r && py > s.t && py < s.b;
    };
    const hover = () => {
      if (blocked && !inside(blocked)) blocked = null; // 指针离开了刚交换过的目标，才允许再次交换
      const hit = [...c.children].find((k) => k !== item && inside(k));
      if (!hit || hit === blocked) return;
      const kids = [...c.children];
      const rects = flip(c, () => { if (kids.indexOf(item) < kids.indexOf(hit)) hit.after(item); else hit.before(item); }, { skip: item });
      slots = toSlots(rects);
      blocked = hit;
      follow();
    };
    const autoscroll = () => {
      if (!dragging) return;
      if (scrollDir) {
        const by = scrollDir * 14;
        if (scroller) scroller.scrollTop += by; else scrollBy(0, by);
        follow();
        hover();
      }
      raf = requestAnimationFrame(autoscroll);
    };
    const end = () => {
      cancelAnimationFrame(raf);
      if (!dragging) return;
      c.removeAttribute('data-dragging');
      const from = { translate: `${tx}px ${ty}px`, scale: 1.05 };
      item.style.translate = '';
      const a = animate(item, [{ ...from, boxShadow: 'var(--fd-lift-shadow)' }, { translate: '0px 0px', scale: 1, boxShadow: '0 0 0 transparent' }], { spring: { response: 0.42, damping: 0.8 } });
      settle(a, () => item.classList.remove('is-dragging'));
      const ev = emit(c, 'fd:reorder', { container: c, item, order: [...c.children] }, true);
      // 框架项目 preventDefault()：节点放回原位，由框架按 detail.order 更新数据后重排
      if (ev.defaultPrevented && item.nextSibling !== home) c.insertBefore(item, home && home.parentNode === c ? home : null);
    };
    pointerSession(e, {
      move(ev) {
        last = { x: ev.clientX, y: ev.clientY };
        if (!dragging) {
          if (Math.hypot(last.x - sx, last.y - sy) < 6) return;
          dragging = true;
          slots = toSlots(new Map([...c.children].map((k) => [k, k.getBoundingClientRect()])));
          item.classList.add('is-dragging');
          c.setAttribute('data-dragging', '');
          raf = requestAnimationFrame(autoscroll);
        }
        follow();
        hover();
        const edge = scroller ? scroller.getBoundingClientRect() : { top: 0, bottom: innerHeight };
        scrollDir = last.y < edge.top + 80 ? -1 : last.y > edge.bottom - 80 ? 1 : 0;
      },
      up: end,
      cancel: end,
    });
  });

  // 拖动排序的键盘路径：编辑模式下聚焦小组件，按方向键换位
  doc.addEventListener('keydown', (e) => {
    const dir = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : 0;
    if (!dir || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || !isEl(e.target)) return;
    const item = e.target; // 只认小组件本身，里面的控件照常用方向键
    const c = item.parentElement;
    if (!c || !c.matches('[data-fd-reorder][data-editing]')) return;
    e.preventDefault();
    const other = dir < 0 ? item.previousElementSibling : item.nextElementSibling;
    if (!other) return;
    flip(c, () => (dir < 0 ? item.after(other) : item.before(other))); // 挪邻居而不是自己，焦点就不会掉
    const ev = emit(c, 'fd:reorder', { container: c, item, order: [...c.children] }, true);
    if (!ev.defaultPrevented) return;
    if (dir < 0) item.before(other); else item.after(other); // 放回原位
    // 框架重排时可能挪动的正是它，挪完把焦点还回来
    const refocus = new MutationObserver(() => {
      refocus.disconnect();
      if (doc.activeElement === doc.body) item.focus({ preventScroll: true });
    });
    refocus.observe(c, { childList: true });
    setTimeout(() => refocus.disconnect(), 1000);
  });

  /* ============================================================
   * 初始化
   * ============================================================ */
  /** 可以重复调用；scope 本身匹配时也一起初始化（框架里常直接传组件的根元素） */
  FD.init = function init(scope = doc) {
    const each = (selector, fn) => {
      if (isEl(scope) && scope.matches(selector)) fn(scope);
      scope.querySelectorAll(selector).forEach(fn);
    };
    guard('menu', () => each('.fd-menu', (m) => { if (hasPopover && !m.hasAttribute('popover')) m.setAttribute('popover', 'manual'); }));
    guard('island', () => each('.fd-island', (el) => { if (hasPopover && el.hasAttribute('popover') && !el.matches(':popover-open')) el.showPopover(); }));
    guard('spinner', () => each('.fd-spinner:empty', (s) => {
      s.innerHTML = '<i></i>'.repeat(12);
      if (!s.hasAttribute('role')) { s.setAttribute('role', 'status'); s.setAttribute('aria-label', '加载中'); }
    }));
    guard('slider', () => each('.fd-slider input[type="range"]', initSlider));
    guard('vslider', () => each('.fd-vslider', initVSlider));
    guard('wheel', () => each('.fd-wheel', initWheel));
    guard('stack', () => each('[data-fd-stack]', (el) => getStack(el).refresh()));
    guard('tabs', () => each('[data-fd-tabs]', initTabs));
    guard('history', initHistory);
    guard('appear', () => observeAppear(scope));
    guard('components', () => FD.components && FD.components.init(scope));
  };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', () => FD.init());
  else FD.init();
})();
