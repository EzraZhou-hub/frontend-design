/*
 * 演示应用的业务逻辑。组件行为（弹层、菜单、滑动、页面栈、标签页……）都在 ../starter/interactions.js 里，
 * 这里只负责数据、渲染，以及把组件事件接到业务上：
 *   fd:menu-select  fd:swipe-action  fd:swipe-commit  fd:sheet-close  fd:reorder  fd:remove  fd:search
 */
(() => {
  'use strict';
  const FD = window.FD;
  const root = document.documentElement;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const ic = (name, cls = '') => `<svg class="fd-icon ${cls}" aria-hidden="true"><use href="#fd-i-${name}"/></svg>`;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ============================================================
   * 今天：日期、小组件目录、渲染
   * ============================================================ */
  const now = new Date();
  $('#today-date').textContent = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).format(now);

  const CATALOG = [
    { id: 'weather', name: '天气', size: '小', icon: 'cloud-sun', color: '#2a72d0' },
    { id: 'calendar', name: '日历', size: '小', icon: 'calendar', color: 'var(--fd-danger)' },
    { id: 'rings', name: '活动圆环', size: '中', icon: 'flame', color: '#e7124d' },
    { id: 'battery', name: '电池', size: '小', icon: 'battery', color: 'var(--fd-success)' },
    { id: 'timer', name: '计时器', size: '小', icon: 'timer', color: 'var(--fd-warning)' },
    { id: 'music', name: '音乐', size: '中', icon: 'music-note', color: '#6a3dbf' },
    { id: 'reminders', name: '提醒事项', size: '大', icon: 'list-bullet', color: 'var(--fd-tint)' },
    { id: 'stocks', name: '行情', size: '中', icon: 'chart-line', color: '#3a3a3c' },
    { id: 'home', name: '家居', size: '中', icon: 'house-fill', color: '#a16a00' },
    { id: 'chart', name: '本周专注', size: '中', icon: 'chart-bar', color: 'var(--fd-tint)' },
  ];
  const INITIAL = ['weather', 'calendar', 'rings', 'battery', 'timer', 'music', 'reminders', 'stocks', 'home'];
  const meta = Object.fromEntries(CATALOG.map((c) => [c.id, c]));
  const grid = $('#widgets');
  const status = $('#today-status');
  const say = (text) => { status.textContent = ''; requestAnimationFrame(() => { status.textContent = text; }); };

  function makeWidget(id) {
    const el = $(`#tpl-${id}`).content.firstElementChild.cloneNode(true);
    el.tabIndex = 0;
    el.insertAdjacentHTML('beforeend', `<button type="button" class="fd-widget__remove" aria-label="移除“${meta[id].name}”">${ic('minus')}</button>`);
    return el;
  }
  const present = () => $$(':scope > .fd-widget', grid).map((w) => w.dataset.widget);

  /* ---------- 日历 ---------- */
  function fillCalendar(scope = document) {
    $$('[data-cal="weekday"]', scope).forEach((el) => { el.textContent = new Intl.DateTimeFormat('zh-CN', { weekday: 'long' }).format(now); });
    $$('[data-cal="day"]', scope).forEach((el) => { el.textContent = String(now.getDate()); });
  }

  /* ---------- 行情 ---------- */
  function series(seed, n, start, vol, end = 128.4) {
    let s = seed;
    let v = start;
    const out = [];
    for (let i = 0; i < n; i += 1) {
      s = (s * 9301 + 49297) % 233280;
      v += (s / 233280 - 0.5) * vol;
      out.push(v);
    }
    const shift = end - out[out.length - 1];
    return out.map((x, i) => +(x + shift * (i / (n - 1)) ** 1.2).toFixed(2));
  }
  const RANGES = {
    day: { values: series(7, 24, 125.5, 2.2), unit: '时', label: (i, n) => `今天 ${String(Math.round(9 + (i / (n - 1)) * 6.5)).padStart(2, '0')}:00` },
    week: { values: series(11, 35, 121, 2.8), unit: '日', label: (i, n) => `近 7 天 · 第 ${i + 1}/${n} 点` },
    month: { values: series(5, 30, 112, 3.2), unit: '日', label: (i) => `近 30 天 · 第 ${i + 1} 天` },
  };
  function sparkPaths(values, w, h) {
    const min = Math.min(...values);
    const max = Math.max(...values);
    const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h * 0.1 + (1 - (v - min) / (max - min || 1)) * h * 0.8]);
    const line = `M${pts.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}`;
    return { line, area: `${line}L${w} ${h}L0 ${h}Z`, pts };
  }
  function drawSpark(svg, values, w, h) {
    const p = sparkPaths(values, w, h);
    $('.fd-spark__line', svg).setAttribute('d', p.line);
    $('.fd-spark__area', svg).setAttribute('d', p.area);
    return p;
  }
  function replay(el) {
    el.classList.remove('is-in');
    void el.getBoundingClientRect();
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('is-in')));
  }

  /* ---------- 计时器与灵动岛 ---------- */
  const timer = { total: 600, left: 600, running: false, id: 0 };
  const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  function renderTimer() {
    $$('[data-timer="time"], [data-island="time"]').forEach((el) => { el.textContent = mmss(timer.left); });
    $$('.fd-widget--timer .fd-ring__bar').forEach((c) => c.style.setProperty('--v', ((timer.left / timer.total) * 100).toFixed(1)));
    $$('[data-timer="toggle"]').forEach((b) => {
      b.setAttribute('aria-label', timer.running ? '暂停计时' : '开始计时');
      b.innerHTML = ic(timer.running ? 'pause-fill' : 'play-fill');
    });
    $$('[data-cc="timer"]').forEach((b) => b.setAttribute('aria-pressed', String(timer.running)));
  }
  function startTimer() {
    if (timer.running) return;
    if (timer.left <= 0) timer.left = timer.total;
    timer.running = true;
    timer.id = setInterval(() => {
      timer.left -= 1;
      if (timer.left <= 0) finishTimer();
      renderTimer();
    }, 1000);
    FD.island.set('compact');
    renderTimer();
  }
  function pauseTimer() { timer.running = false; clearInterval(timer.id); renderTimer(); }
  function resetTimer(total = 600) {
    pauseTimer();
    timer.total = total;
    timer.left = total;
    FD.island.set('hidden');
    renderTimer();
  }
  function finishTimer() {
    const total = timer.total;
    pauseTimer();
    timer.left = 0;
    FD.island.set('hidden');
    FD.banner({ title: '计时结束', text: `${total >= 60 ? `${Math.round(total / 60)} 分钟` : `${total} 秒`}的计时已经完成。`, icon: 'timer', color: 'var(--fd-orange)' });
    setTimeout(() => { timer.left = timer.total; renderTimer(); }, 1500);
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-timer]');
    if (!b) return;
    if (b.dataset.timer === 'toggle') (timer.running ? pauseTimer : startTimer)();
    if (b.dataset.timer === 'reset') resetTimer(timer.total);
  });

  /* ---------- 音乐 ---------- */
  const tracks = [
    { title: '夜航', artist: 'Lumen', len: 214, a: '#6a3dbf', b: '#c0215c', art: ['#ffb36b', '#ff5e7e'] },
    { title: '潮汐', artist: 'Moon Bay', len: 187, a: '#1f58b8', b: '#0f7f95', art: ['#6fd3ff', '#3a7bd5'] },
    { title: '慢速列车', artist: 'Paper Tiger', len: 241, a: '#b84b00', b: '#c0215c', art: ['#ffd36b', '#ff7a45'] },
  ];
  const music = { i: 0, t: 0, playing: false, id: 0 };
  function renderMusicProgress() {
    const pct = (music.t / tracks[music.i].len) * 100;
    $$('[data-music="bar"]').forEach((b) => { b.style.setProperty('--p', `${pct.toFixed(2)}%`); b.setAttribute('aria-valuenow', String(Math.round(pct))); });
  }
  function renderMusic() {
    const tr = tracks[music.i];
    $$('[data-music="title"]').forEach((el) => { el.textContent = tr.title; });
    $$('[data-music="artist"]').forEach((el) => { el.textContent = tr.artist; });
    $$('[data-music="art"]').forEach((el) => { el.style.background = `linear-gradient(135deg, ${tr.art[0]}, ${tr.art[1]})`; });
    $$('.fd-widget--music').forEach((w) => w.style.setProperty('--fd-widget-bg', `linear-gradient(150deg, ${tr.a}, ${tr.b})`));
    $$('.cc-media').forEach((t) => { t.style.setProperty('--a', tr.a); t.style.setProperty('--b', tr.b); });
    $$('[data-music="toggle"]').forEach((b) => {
      b.setAttribute('aria-label', music.playing ? '暂停' : '播放');
      b.innerHTML = ic(music.playing ? 'pause-fill' : 'play-fill');
    });
    renderMusicProgress();
  }
  function musicGo(step) {
    music.i = (music.i + step + tracks.length) % tracks.length;
    music.t = 0;
    renderMusic();
  }
  function musicToggle() {
    music.playing = !music.playing;
    clearInterval(music.id);
    if (music.playing) {
      music.id = setInterval(() => {
        music.t += 0.25;
        if (music.t >= tracks[music.i].len) musicGo(1);
        else renderMusicProgress();
      }, 250);
    }
    renderMusic();
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-music]');
    if (!b) return;
    if (b.dataset.music === 'toggle') musicToggle();
    if (b.dataset.music === 'prev') musicGo(-1);
    if (b.dataset.music === 'next') musicGo(1);
  });

  /* ---------- 提醒事项 ---------- */
  const REM_DEFAULT = [
    { id: 1, text: '给设计稿配色', done: true },
    { id: 2, text: '整理评审意见', done: false },
    { id: 3, text: '回复接口联调', done: false },
    { id: 4, text: '预约牙医', done: false },
    { id: 5, text: '买咖啡豆', done: false },
  ];
  let reminders = REM_DEFAULT.map((r) => ({ ...r }));
  let remSeq = 6;
  const remItem = (r) =>
    `<div class="fd-rem__item" data-rem-item="${r.id}"><label class="fd-check"><input type="checkbox" data-rem-id="${r.id}"${r.done ? ' checked' : ''}><span class="fd-check__mark"></span><span class="fd-visually-hidden">${esc(r.text)}</span></label><span>${esc(r.text)}</span></div>`;
  const remRow = (r) =>
    `<div class="fd-swipe" data-fd-swipe data-rem-row="${r.id}"><div class="fd-swipe__track"><div class="fd-swipe__content fd-row" tabindex="0">` +
    `<label class="fd-check"><input type="checkbox" data-rem-id="${r.id}"${r.done ? ' checked' : ''}><span class="fd-check__mark"></span><span class="fd-visually-hidden">${esc(r.text)}</span></label>` +
    `<div class="fd-row__copy">${esc(r.text)}</div></div><div class="fd-swipe__actions fd-swipe__actions--trailing">` +
    `<button class="fd-swipe__action" style="--c:var(--fd-danger)" type="button" data-fd-swipe-commit><span>${ic('trash')}删除</span></button></div></div></div>`;
  function renderRemCount() {
    const left = reminders.filter((r) => !r.done).length;
    $$('[data-rem="count"]').forEach((el) => { el.textContent = String(left); });
    return left;
  }
  function renderReminders({ sheet = true } = {}) {
    renderRemCount();
    $$('[data-rem="list"]').forEach((l) => { l.innerHTML = reminders.slice(0, 5).map(remItem).join(''); });
    if (sheet) $('#rem-sheet-list').innerHTML = reminders.map(remRow).join('');
  }
  document.addEventListener('change', (e) => {
    const box = e.target.closest('input[data-rem-id]');
    if (!box) return;
    const r = reminders.find((x) => x.id === Number(box.dataset.remId));
    if (!r) return;
    r.done = box.checked;
    $$(`input[data-rem-id="${r.id}"]`).forEach((b) => { b.checked = r.done; });
    const left = renderRemCount();
    if (r.done && left === 0) FD.banner({ title: '全部完成', text: '今天的提醒事项都处理完了。', icon: 'checkmark-circle-fill', color: 'var(--fd-green)' });
  });
  $('#rem-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#rem-input');
    const text = input.value.trim();
    if (!text) return;
    reminders.unshift({ id: remSeq += 1, text, done: false });
    input.value = '';
    renderReminders();
    input.focus();
  });

  /* ---------- 家居开关 ---------- */
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.fd-tilebtn');
    if (!b) return;
    const on = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', String(on));
    const label = $('[data-state]', b);
    if (label) label.textContent = on ? '开' : '关';
  });

  /* ---------- 组装 ---------- */
  function hydrate(scope) {
    fillCalendar(scope);
    $$('[data-spark="widget"]', scope).forEach((svg) => drawSpark(svg, RANGES.day.values.slice(-14), 100, 40));
    renderTimer();
    renderMusic();
    renderReminders({ sheet: false });
    FD.init(scope);
  }
  INITIAL.forEach((id) => grid.append(makeWidget(id)));
  hydrate(grid);
  $('#rem-sheet-list').innerHTML = reminders.map(remRow).join('');

  /* ---------- 点按打开详情，键盘等价 ---------- */
  const editing = () => grid.hasAttribute('data-editing');
  document.addEventListener('click', (e) => {
    const w = e.target.closest('.fd-widget[data-sheet]');
    if (!w || editing() || e.target.closest('button, input, label, a')) return;
    FD.sheet.open(w.dataset.sheet, w);
  });
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.fd-widget[data-sheet]') && !editing()) {
      e.preventDefault();
      FD.sheet.open(e.target.dataset.sheet, e.target);
    }
  });

  /* ---------- 编辑模式 ---------- */
  function setEditing(on) {
    FD.edit[on ? 'enter' : 'exit'](grid);
    $('#edit-done').hidden = !on;
    $('#edit-add').hidden = !on;
    $('#today-more').hidden = on;
    say(on ? '已进入编辑模式：拖动小组件排序，点减号移除；聚焦后也可以用方向键调整顺序' : '已完成编辑');
  }
  $('#edit-done').addEventListener('click', () => { setEditing(false); $('#today-more').focus(); });
  // 拖动和方向键调序都由组件处理，这里只负责播报
  grid.addEventListener('fd:reorder', (e) => {
    const { item, order } = e.detail;
    if (item) say(`已移动“${meta[item.dataset.widget].name}”到第 ${order.indexOf(item) + 1} 位`);
  });
  grid.addEventListener('fd:remove', (e) => say(`已移除“${meta[e.detail.item.dataset.widget].name}”`));

  /* ---------- 添加小组件 ---------- */
  function renderAdd() {
    const have = new Set(present());
    const rest = CATALOG.filter((c) => !have.has(c.id));
    $('#add-list').innerHTML = rest
      .map((c) => `<div class="fd-row"><span class="fd-tile" style="--fd-tile-bg:${c.color}" aria-hidden="true"><svg><use href="#fd-i-${c.icon}"/></svg></span><div class="fd-row__copy">${c.name}<p>${c.size}号</p></div><button class="fd-roundbtn fd-roundbtn--sm" type="button" data-add="${c.id}" aria-label="添加${c.name}">${ic('plus')}</button></div>`)
      .join('');
    $('#add-list').hidden = !rest.length;
    $('#add-empty').hidden = rest.length > 0;
  }
  renderAdd();
  grid.addEventListener('fd:reorder', renderAdd);
  $('#add-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-add]');
    if (!b) return;
    const el = makeWidget(b.dataset.add);
    FD.add(grid, el);
    hydrate(el);
    renderAdd();
    say(`已添加“${meta[b.dataset.add].name}”`);
  });

  /* ---------- 菜单事件 ---------- */
  const MAIL_FILTER = { all: '全部邮件', unread: '未读', flagged: '已标记' };
  document.addEventListener('fd:menu-select', (e) => {
    const { menu, value, host, trigger } = e.detail;
    if (menu.id === 'menu-filter') {
      if (value === 'read-all') { mails.forEach((m) => { m.unread = false; }); syncMails(); return; }
      $('#mail-list').dataset.filter = value;
      updateEmpty();
      return;
    }
    switch (value) {
      case 'edit': setEditing(true); break;
      case 'add': FD.sheet.open('sheet-add', host || trigger || $('#today-more')); break;
      case 'remove': if (host) FD.remove(host); break;
      case 'timer-demo': resetTimer(10); startTimer(); break;
      case 'timer-reset': resetTimer(600); break;
      default: break;
    }
  });

  /* ============================================================
   * 详情弹层：行情拖动查看、提醒事项
   * ============================================================ */
  const stock = { range: 'day', values: RANGES.day.values };
  const chart = $('#stock-chart');
  const rule = $('.fd-chart__rule', chart);
  const dot = $('.fd-chart__dot', chart);
  const tip = $('.fd-chart__tip', chart);
  const priceEl = $('#stock-price');
  const changeEl = $('#stock-change');
  let sparkPts = [];

  function setStockText(i) {
    const v = stock.values;
    const price = v[i];
    const first = v[0];
    const d = price - first;
    priceEl.textContent = price.toFixed(2);
    changeEl.textContent = `${d >= 0 ? '+' : ''}${d.toFixed(2)} (${d >= 0 ? '+' : ''}${((d / first) * 100).toFixed(1)}%)`;
    const up = d >= 0;
    changeEl.style.setProperty('--c', up ? 'var(--fd-success-text)' : 'var(--fd-danger-text)');
    $('#stock-svg').style.setProperty('--c', up ? 'var(--fd-success-text)' : 'var(--fd-danger-text)');
  }
  function drawStock(replayLine = true) {
    const svg = $('#stock-svg');
    sparkPts = drawSpark(svg, stock.values, 100, 50).pts;
    setStockText(stock.values.length - 1);
    changeEl.textContent += ` · ${stock.range === 'day' ? '今日' : stock.range === 'week' ? '本周' : '本月'}`;
    if (replayLine) replay(svg);
  }
  function scrub(clientX) {
    const r = chart.getBoundingClientRect();
    const x = clamp(clientX - r.left, 0, r.width);
    const n = stock.values.length;
    const i = Math.round((x / r.width) * (n - 1));
    const px = (i / (n - 1)) * 100;
    rule.hidden = false;
    rule.style.setProperty('--x', `${px}%`);
    dot.style.setProperty('--y', `${(sparkPts[i][1] / 50) * 100}%`);
    tip.textContent = `${stock.values[i].toFixed(2)} · ${RANGES[stock.range].label(i, n)}`;
    tip.style.setProperty('--tx', px < 22 ? '0%' : px > 78 ? '-100%' : '-50%');
    setStockText(i);
  }
  function unscrub() {
    rule.hidden = true;
    setStockText(stock.values.length - 1);
    changeEl.textContent += ` · ${stock.range === 'day' ? '今日' : stock.range === 'week' ? '本周' : '本月'}`;
  }
  chart.addEventListener('pointerdown', (e) => scrub(e.clientX));
  chart.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) scrub(e.clientX); });
  chart.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') unscrub(); });
  chart.addEventListener('pointerleave', unscrub);
  chart.addEventListener('pointercancel', unscrub);
  $$('input[name="range"]').forEach((r) => r.addEventListener('change', () => {
    stock.range = r.value;
    stock.values = RANGES[r.value].values;
    drawStock(true);
  }));
  drawStock(false);

  /* ---------- 提醒事项：滑动删除 ---------- */
  function collapseRow(row, then) {
    const h = row.offsetHeight;
    const a = FD.animate(row, [{ height: `${h}px`, opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 260, easing: 'cubic-bezier(.32, .72, 0, 1)', fill: 'forwards' });
    a.finished.then(() => { row.remove(); if (then) then(); }, () => row.remove());
  }
  document.addEventListener('fd:swipe-commit', (e) => {
    const row = e.detail.row;
    if (row.dataset.remRow) {
      reminders = reminders.filter((r) => r.id !== Number(row.dataset.remRow));
      renderReminders({ sheet: false });
      return;
    }
    if (row.dataset.mail) {
      const m = mails.find((x) => x.id === Number(row.dataset.mail));
      if (m) { mails.splice(mails.indexOf(m), 1); updateUnread(); updateEmpty(); FD.banner({ title: '已删除', text: m.subject, icon: 'trash', color: 'var(--fd-red)' }); }
    }
  });

  /* ============================================================
   * 收件箱
   * ============================================================ */
  const BODY_EXTRA = ['如果有不清楚的地方，直接回复这封邮件就行。', '谢谢！'];
  let mails = [];
  const MAIL_DEFAULT = [
    { id: 1, from: '林夏', av: 'blue', subject: '「季度设计评审」会议纪要', body: '大家好，附上本次评审的结论和待办事项。导航的层级需要再收一点，首页的组件密度也可以降低。', time: '09:41', unread: true, flag: false },
    { id: 2, from: '产品团队', av: 'green', subject: '本周迭代计划', body: '本周的重点是搜索、通知偏好和新的小组件。请在周四前确认各自的排期。', time: '昨天', unread: true, flag: false },
    { id: 3, from: '周远', av: 'orange', subject: '回复：接口联调', body: '测试环境已经恢复，你可以重新跑一遍了。如果还有 500 错误，把日志发我。', time: '昨天', unread: false, flag: true },
    { id: 4, from: '设计周刊', av: 'purple', subject: '本期精选：流畅的手势', body: '从弹簧参数到边缘返回，这一期聊聊怎样让界面的「手感」更对。', time: '周一', unread: false, flag: false },
    { id: 5, from: '财务部', av: '', subject: '报销单已通过', body: '你提交的 11 月差旅报销已审核通过，款项预计三个工作日内到账。', time: '周一', unread: false, flag: false },
    { id: 6, from: '苏敏', av: 'pink', subject: '周末爬山', body: '这周六早上八点在地铁站集合，带好水和防晒。天气预报是多云，温度正好。', time: '周日', unread: false, flag: false },
    { id: 7, from: '云服务', av: '', subject: '账单提醒', body: '本月用量已达到套餐的 80%，可前往控制台查看明细或升级套餐。', time: '11月28日', unread: false, flag: false },
    { id: 8, from: '陈老师', av: 'blue', subject: '论文修改意见', body: '第三章的实验设计需要补充对照组，参考文献也请统一格式。', time: '11月27日', unread: false, flag: false },
  ];
  const mailList = $('#mail-list');
  const mailRowHtml = (m) =>
    `<div class="fd-swipe" data-fd-swipe data-mail="${m.id}"${m.unread ? ' data-unread' : ''}${m.flag ? ' data-flagged' : ''} data-search="${esc(`${m.from} ${m.subject} ${m.body}`)}">` +
    `<div class="fd-swipe__track"><div class="fd-swipe__actions fd-swipe__actions--leading"><button class="fd-swipe__action" style="--c:var(--fd-tint)" type="button" data-act="toggle-read"><span>${ic('envelope')}${m.unread ? '已读' : '未读'}</span></button></div>` +
    `<button class="fd-swipe__content fd-row fd-mail" type="button" data-fd-push="mail-detail" data-open-mail="${m.id}">` +
    `<span class="fd-mail__dot" aria-hidden="true"></span><span class="fd-avatar${m.av ? ` fd-avatar--${m.av}` : ''}" aria-hidden="true">${esc(m.from[0])}</span>` +
    `<span class="fd-mail__body"><span class="fd-mail__head"><strong class="fd-mail__from">${esc(m.from)}</strong><span class="fd-mail__meta"><span class="fd-mail__flag">${ic('flag-fill')}</span>${esc(m.time)}</span></span>` +
    `<span class="fd-mail__subject">${esc(m.subject)}</span><span class="fd-mail__preview">${esc(m.body)}</span></span></button>` +
    `<div class="fd-swipe__actions fd-swipe__actions--trailing"><button class="fd-swipe__action" style="--c:var(--fd-warning)" type="button" data-act="flag"><span>${ic('flag')}${m.flag ? '取消' : '标记'}</span></button>` +
    `<button class="fd-swipe__action" style="--c:var(--fd-danger)" type="button" data-fd-swipe-commit data-act="delete"><span>${ic('trash')}删除</span></button></div></div></div>`;

  function updateUnread() {
    const n = mails.filter((m) => m.unread).length;
    const badge = $('#inbox-badge');
    badge.textContent = String(n);
    badge.hidden = n === 0;
    $('#inbox-sub').textContent = n ? `${n} 封未读` : '没有未读邮件';
  }
  function updateEmpty() {
    setTimeout(() => {
      const shown = $$('.fd-swipe', mailList).filter((r) => !r.hidden && getComputedStyle(r).display !== 'none').length;
      $('#mail-empty').hidden = shown > 0;
    }, 0);
  }
  function syncRow(row, m) {
    row.toggleAttribute('data-unread', m.unread);
    row.toggleAttribute('data-flagged', m.flag);
    $('[data-act="toggle-read"] span', row).innerHTML = `${ic('envelope')}${m.unread ? '已读' : '未读'}`;
    $('[data-act="flag"] span', row).innerHTML = `${ic('flag')}${m.flag ? '取消' : '标记'}`;
  }
  function syncMails() {
    $$('.fd-swipe[data-mail]', mailList).forEach((row) => syncRow(row, mails.find((m) => m.id === Number(row.dataset.mail))));
    updateUnread();
    updateEmpty();
  }
  function renderMails() {
    mails = MAIL_DEFAULT.map((m) => ({ ...m }));
    mailList.innerHTML = mails.map(mailRowHtml).join('');
    updateUnread();
  }
  renderMails();

  let current = null;
  function openMail(m) {
    current = m;
    m.unread = false;
    const row = $(`[data-mail="${m.id}"]`, mailList);
    if (row) syncRow(row, m);
    updateUnread();
    $('#mail-subject').textContent = m.subject;
    $('#mail-nav-title').textContent = m.subject;
    $('#md-from').textContent = m.from;
    $('#md-time').textContent = m.time;
    const av = $('#md-avatar');
    av.textContent = m.from[0];
    av.className = `fd-avatar${m.av ? ` fd-avatar--${m.av}` : ''}`;
    $('#md-body').innerHTML = [m.body, ...BODY_EXTRA].map((p) => `<p>${esc(p)}</p>`).join('');
    syncToolbar();
  }
  function syncToolbar() {
    const flag = $('#md-flag');
    flag.setAttribute('aria-pressed', String(!!(current && current.flag)));
    flag.innerHTML = ic(current && current.flag ? 'flag-fill' : 'flag');
    flag.setAttribute('aria-label', current && current.flag ? '取消标记' : '标记');
  }
  // 捕获阶段：先把详情填好，再让页面栈开始推入动画
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-open-mail]');
    if (!b || b.closest('[data-fd-swipe][data-open]')) return;
    const m = mails.find((x) => x.id === Number(b.dataset.openMail));
    if (m) openMail(m);
  }, true);

  document.addEventListener('fd:swipe-action', (e) => {
    const { row, action } = e.detail;
    const m = mails.find((x) => x.id === Number(row.dataset.mail));
    if (!m) return;
    if (action.dataset.act === 'toggle-read') m.unread = !m.unread;
    if (action.dataset.act === 'flag') m.flag = !m.flag;
    syncRow(row, m);
    updateUnread();
    updateEmpty();
  });

  $('#md-flag').addEventListener('click', () => { if (!current) return; current.flag = !current.flag; syncToolbar(); syncMails(); });
  const inboxStack = () => FD.stack($('#panel-inbox .fd-stack'));
  async function leaveAndRemove(m, banner) {
    await inboxStack().pop();
    const row = $(`[data-mail="${m.id}"]`, mailList);
    mails.splice(mails.indexOf(m), 1);
    updateUnread();
    if (row) collapseRow(row, updateEmpty);
    FD.banner(banner);
  }
  $('#md-delete').addEventListener('click', () => current && leaveAndRemove(current, { title: '已删除', text: current.subject, icon: 'trash', color: 'var(--fd-red)' }));
  $('#md-archive').addEventListener('click', () => current && leaveAndRemove(current, { title: '已归档', text: current.subject, icon: 'archive', color: '#6e6e73' }));
  $('#md-reply').addEventListener('click', () => {
    if (!current) return;
    $('#c-to').value = current.from;
    $('#c-subject').value = `回复：${current.subject}`;
    syncSend();
    FD.sheet.open('sheet-compose', $('#md-reply'));
  });

  /* ---------- 撰写 ---------- */
  const syncSend = () => { $('#compose-send').disabled = !($('#c-to').value.trim() && $('#c-subject').value.trim()); };
  $('#c-to').addEventListener('input', syncSend);
  $('#c-subject').addEventListener('input', syncSend);
  document.addEventListener('fd:sheet-close', (e) => {
    const sheet = e.target;
    const value = e.detail.value;
    if (sheet.id === 'sheet-compose') {
      if (value === 'send') FD.banner({ title: '已发送', text: `邮件已发送给 ${$('#c-to').value.trim()}`, icon: 'paperplane', color: 'var(--fd-blue)' });
      ['#c-to', '#c-subject', '#c-body'].forEach((s) => { $(s).value = ''; });
      syncSend();
    }
    if (sheet.id === 'sheet-time' && value === 'done') {
      dnd.h = Number($('#dnd-h').value);
      dnd.m = Number($('#dnd-m').value);
      $('#dnd-value').textContent = `${String(dnd.h).padStart(2, '0')}:${String(dnd.m).padStart(2, '0')}`;
    }
    if (sheet.id === 'sheet-clear' && value === 'clear') FD.banner({ title: '缓存已清除', text: '释放了 12.4 MB 空间。', icon: 'checkmark-circle-fill', color: 'var(--fd-green)' });
  });
  document.addEventListener('fd:sheet-open', (e) => {
    if (e.target.id === 'sheet-time') { $('#dnd-h').value = dnd.h; $('#dnd-m').value = dnd.m; }
    if (e.target.id === 'sheet-add') renderAdd();
  });
  document.addEventListener('fd:search', () => updateEmpty());

  /* ============================================================
   * 控制
   * ============================================================ */
  const ccSet = (k, on) => { const b = $(`[data-cc="${k}"]`); if (b) b.setAttribute('aria-pressed', String(on)); };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cc]');
    if (!b || b.dataset.cc === 'calculator') return;
    const on = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', String(on));
    const k = b.dataset.cc;
    if (k === 'airplane' && on) ['cellular', 'wifi', 'bluetooth'].forEach((x) => ccSet(x, false));
    if (['cellular', 'wifi', 'bluetooth'].includes(k) && on) ccSet('airplane', false);
    if (k === 'focus') FD.banner({ title: on ? '专注模式已开启' : '专注模式已关闭', text: on ? '通知会保持静音。' : '通知恢复正常。', icon: 'moon-fill', color: '#6155f5' });
    if (k === 'timer') { if (on) startTimer(); else pauseTimer(); }
  });

  /* ============================================================
   * 设置
   * ============================================================ */
  $$('input[name="theme"]').forEach((r) => r.addEventListener('change', () => { root.dataset.fdTheme = r.value; }));
  $$('input[name="tint"]').forEach((r) => r.addEventListener('change', () => {
    if (r.value) root.dataset.fdTint = r.value; else delete root.dataset.fdTint;
  }));
  // 默认就是 iOS 26 外观；只有经典外观需要写属性
  const setClassic = (on) => { if (on) root.dataset.fdLook = 'classic'; else delete root.dataset.fdLook; };
  $('#look-classic').addEventListener('change', (e) => setClassic(e.target.checked));
  $('#motion-note').textContent = FD.reduced() ? '已开启' : '未开启';
  $('#try-banner').addEventListener('click', () => FD.banner({ title: '测试通知', text: '这是一条横幅，向上滑动可以关闭它。', icon: 'bell-fill', color: 'var(--fd-red)' }));

  const dnd = { h: 22, m: 0 };
  const fill = (id, n, sel) => {
    $(`#${id}`).innerHTML = Array.from({ length: n }, (_, i) => `<div class="fd-wheel__item" data-value="${i}"${i === sel ? ' aria-selected="true"' : ''}>${String(i).padStart(2, '0')}</div>`).join('');
  };
  fill('dnd-h', 24, dnd.h);
  fill('dnd-m', 60, dnd.m);
  FD.init(document);

  function resetAll() {
    root.dataset.fdTheme = 'auto';
    delete root.dataset.fdTint;
    $('input[name="theme"][value="auto"]').checked = true;
    $('input[name="tint"][value=""]').checked = true;
    $('#look-classic').checked = false;
    setClassic(false);
    setEditing(false);
    grid.replaceChildren(...INITIAL.map(makeWidget));
    reminders = REM_DEFAULT.map((r) => ({ ...r }));
    remSeq = 6;
    hydrate(grid);
    renderReminders();
    renderAdd();
    renderMails();
    resetTimer(600);
    FD.banner({ title: '已还原', text: '所有设置都恢复到了初始状态。', icon: 'arrow-clockwise', color: 'var(--fd-blue)' });
  }
  $('#alert-reset').addEventListener('close', (e) => {
    if (e.target.returnValue === 'confirm') resetAll();
  });
})();
