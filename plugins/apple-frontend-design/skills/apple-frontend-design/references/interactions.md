# 动态交互

## 原则

- **交互服务任务，不是装饰。** 先问「用户要完成什么」，再选最短的模式：看细节用弹层，选一项用菜单，处理一行用滑动，进下一级用页面推入。
- **反馈在手指离开之前出现。** 按下立刻缩小、变深或拉长；松手后用弹簧回位。
- **随时可打断。** 动画中途可以再次点击、反向拖动；状态先更新，动画只是表现。
- **手势一定有等价的非手势路径。** 滑动行可以用方向键，长按菜单可以用 Shift+F10，拖动排序可以用方向键，返回手势旁边有返回按钮。
- **遵守「减少动态效果」。** 所有弹簧和位移在该偏好下直接到终态，淡入淡出保留。
- **一次只有一个主要动效。** 同时发生的变化要分先后；列表错开最多 20–40ms，只错前五六项。

## 接入

```html
<link rel="stylesheet" href="tokens.css">
<link rel="stylesheet" href="components.css">
<link rel="stylesheet" href="patterns.css">   <!-- 弹层、菜单、标签栏、页面栈、滑动行……的样式 -->
<link rel="stylesheet" href="widgets.css">    <!-- 小组件与控制磁贴，需要时再加 -->
<link rel="stylesheet" href="ios26.css">      <!-- 默认的 iOS 26 外观，排在最后 -->
<script src="icons.js"></script>               <!-- 同步加载：注入图标精灵 -->
<script src="components.js" defer></script>    <!-- 开关条件区、对话框回焦、导航栏滚动 -->
<script src="interactions.js" defer></script>  <!-- 本页全部行为 -->
```

表格和工作台另有一对 `workbench.css`、`workbench.js`，见[表格与检查器](#表格与检查器)。

行为靠 `data-fd-*` 属性和事件委托接线，**动态插入的内容不用重新初始化**。只有需要读取尺寸、建立观察或同步初始状态的组件（滚轮、滑块、圆环、标签栏、条件展开区）在新增内容之后调用 `FD.init(容器)`，传入的元素本身也会处理。全部脚本是普通 script，双击打开 html 也能用，不依赖构建。React / Vue 项目的写法见[框架接入](frameworks.md)。

## 速查

| 想要 | 用 | 触发 | 事件 / API | 键盘 |
| --- | --- | --- | --- | --- |
| 看细节、新建、选择 | 底部弹层 | `data-fd-sheet-open="id"` | `fd:sheet-open/close`、`FD.sheet.open/close` | Esc 关闭；Tab 困在弹层内 |
| 选一项或几个动作 | 下拉菜单 | `data-fd-menu="id"` | `fd:menu-select` | 方向键、Home/End、首字母、Esc |
| 对一个对象做操作 | 长按菜单 | `data-fd-context="id"` | 同上，`detail.host` 是对象 | Shift+F10 / ContextMenu 键 |
| 处理列表里的一行 | 滑动行 | `data-fd-swipe` | `fd:swipe-action/commit` | ←/→ 展开，Esc 收起 |
| 进入下一级 | 页面栈 | `data-fd-push="页面 id"` | `fd:push/pop`、`FD.stack(el)` | 返回按钮；左缘滑动 |
| 切换同级板块 | 标签栏 | `data-fd-tabs` | `fd:tab` | ←/→/Home/End |
| 后台任务的实时状态 | 灵动岛 | `FD.island.set()` | `fd:island` | Esc 收起 |
| 一条短暂的通知 | 横幅 | `FD.banner({…})` | — | 自动播报 |
| 选时间、数字 | 滚轮 | `.fd-wheel` | `change`、`.value` | ↑/↓/PageUp/PageDown |
| 调连续值 | 滑块 | `.fd-slider`、`.fd-vslider` | `input`、`change` | 方向键、Home/End |
| 过滤列表 | 搜索栏 | `data-fd-search` | `fd:search` | Esc 清空，再按取消 |
| 排序、勾选、看明细 | 数据表格 | `data-fd-table` | `fd:sort`、`fd:select`、`fd:row-open`、`FD.table` | ↑/↓/Home/End 换行，Enter 打开，Esc 关闭明细 |
| 调整数量 | 步进器 | `data-fd-stepper` | `fd:step` | Tab 到按钮，Enter |
| 排序、增删小组件 | 编辑模式 | `data-fd-reorder` | `fd:reorder`、`fd:remove` | 方向键调序（小组件带 `tabindex="0"`） |
| 返回键一次退一层 | 浏览器历史 | 自动 | `FD.history.sync/skip` | — |

## 底部弹层

```html
<dialog class="fd-sheet" id="sheet-new" data-fd-sheet data-detents="medium large" aria-labelledby="t">
  <div class="fd-sheet__grabber" aria-hidden="true"></div>
  <header class="fd-sheet__header">
    <button class="fd-bar-button" type="button" data-fd-sheet-close>取消</button>
    <h2 class="fd-sheet__title" id="t">新建提醒</h2>
    <button class="fd-bar-button fd-bar-button--bold" type="button" data-fd-sheet-close="done">添加</button>
  </header>
  <div class="fd-sheet__body">…</div>
</dialog>
```

- 停靠高度：`data-detents` 用空格分隔，`medium` 约半屏，`large` 满屏，也可以写 `0.4`（视口高度的 40%）或 `320px`。初始停在第一档，用 `data-detent="large"` 改。松手时按「位置 + 速度投影」选最近的一档，越过最低一档的一半或猛甩会关闭；超过最大档有橡皮筋阻力。
- 变体：`fd-sheet--auto` 高度随内容；`fd-sheet--action` 是操作列表（一组按钮加单独的取消，见 `.fd-actions`）。
- 关闭值：`data-fd-sheet-close="done"` 会把 `returnValue` 设为 `done`，`fd:sheet-close` 的 `detail.value` 就是它。**每次打开都会先清空 `returnValue`**，所以取消是空值。
- 焦点：打开后焦点进弹层，关闭后回到触发者；把最不危险的按钮放在 `autofocus` 上。
- 拖动区域：抓手、标题栏，以及内容不可滚动时的整个弹层。内容可滚动时（触屏）要从标题栏拖，这是为了不和滚动抢手势。
- 宽屏（≥640px 且 ≥512px 高）变成居中的表单面板：不分档、不拖动，抓手隐藏。
- 给 `.fd-app` 加 `data-fd-presenter`，弹层升到满屏时主界面会后退并露出一条边。
- 点击遮罩、按 Esc 都会关闭；拖动结束后 350ms 内的遮罩点击会被忽略，避免误关。
- 警告框是另一回事：用 `<dialog class="fd-alert" data-fd-dialog>` 加 `form method="dialog"` 的按钮，居中、272px 宽，只用于需要确认的后果；触发按钮写 `data-fd-dialog-open`。

## 菜单与长按

```html
<button class="fd-bar-button" aria-haspopup="menu" aria-expanded="false" data-fd-menu="menu-sort">排序</button>
<div class="fd-menu" id="menu-sort" popover="manual" aria-label="排序">
  <button class="fd-menu__item" role="menuitemradio" aria-checked="true" data-value="date" type="button">日期</button>
  <hr class="fd-menu__sep" role="separator">
  <button class="fd-menu__item fd-menu__item--danger" role="menuitem" data-value="delete" type="button">删除 <svg class="fd-icon">…</svg></button>
</div>
```

- 菜单**必须带 `popover` 属性**：没有 JS 时它才是隐藏的，有 JS 时它进入顶层，不会被任何弹层盖住。
- `menuitemradio` 用 `data-group` 分组，选中后自动更新 `aria-checked`；`menuitemcheckbox` 切换勾选；`data-keep-open` 选中后不关闭。图标放在文字后面（尾部），和系统一致；分组之间用 `.fd-menu__sep`（8px 粗分隔）。
- 位置自动翻转：下面放不下就放到上面，左右贴边时夹进视口；弹出动画从触发点缩放出来。
- 长按（`data-fd-context`）：触屏按住 450ms，期间目标轻轻缩小；触发后目标的副本被「抬起」到模糊遮罩之上（原件隐藏，副本里没有重复 id），菜单出现在下方或上方。移动超过 10px 或提前抬起则取消。长按之后浏览器补发的 click 会被吞掉，但菜单项的点击不受影响。
- 编辑模式（`[data-editing]`）下长按和右键都不触发，避免和拖动冲突。

## 滑动行

```html
<div class="fd-swipe" data-fd-swipe>
  <div class="fd-swipe__track">
    <div class="fd-swipe__actions fd-swipe__actions--leading"> <button class="fd-swipe__action" style="--c:var(--fd-tint)"><span>…</span></button> </div>
    <button class="fd-swipe__content fd-row" type="button">行内容</button>
    <div class="fd-swipe__actions fd-swipe__actions--trailing">
      <button class="fd-swipe__action" style="--c:var(--fd-warning)"><span>标记</span></button>
      <button class="fd-swipe__action" style="--c:var(--fd-danger)" data-fd-swipe-commit><span>删除</span></button>
    </div>
  </div>
</div>
```

- 每个操作 80px 宽（`--fd-action-w`），标签放在 `<span>` 里居中。`--c` 是底色，上面是白字，所以用 `--fd-tint`、`--fd-warning`、`--fd-danger` 这类填充色，不用更鲜艳的 `--fd-blue`、`--fd-orange`。右侧操作的**最后一项**、左侧操作的**第一项**是最外侧，带 `data-fd-swipe-commit` 时滑过一半（或猛甩）会直接执行，并撑满整行；它先触发可取消的 `fd:swipe-commit`，不阻止就收起并移除这一行；节点归别人管时（框架、自己的渲染函数）调用 `detail.animateOut()`，只播收起动画，等返回的 Promise 完成后自己删数据。
- 其他操作触发 `fd:swipe-action`（`detail.action` 是被点的按钮），之后自动合上。打开一行会合上其他行；行打开时点内容只负责合上。
- 纵向滑动优先给滚动：8px 内判断方向，纵向占优就放弃。
- 合上且静止时操作区不可见也不可聚焦（`visibility: hidden`），打开后才进入 Tab 顺序。键盘：聚焦内容后按 ←（右到左的语言反过来）展开并聚焦第一个操作，Esc 收起。
- 在页面栈里，距左缘 24px 以内的拖动留给返回手势。
- 行内容必须有不透明背景或放在带表面色的分组里；行里有链接或按钮时，把 `.fd-swipe__content` 本身做成 `button` 或 `a`。

## 页面栈、标签页与返回手势

结构：`.fd-app` → `.fd-panel`（每个标签页一个）→ `.fd-stack[data-fd-stack]` → `.fd-screen`。完整骨架见 [template-app.html](../assets/starter/template-app.html)。

- `data-root` 标记根页面（默认第一个）。`data-fd-push="目标 id"` 推入，`data-fd-pop` 返回；也可以用 `FD.stack(栈元素).push(id)`、`.pop()`、`.popToRoot()`。
- 每个 `.fd-screen` 自己是滚动容器，导航栏用 `position: sticky` 贴在里面；所以应用模式下 `html, body` 要设 `overflow: hidden`。
- 推入时新页面从右滑入，旧页面后退 30% 并压暗，用 `cubic-bezier(.32,.72,0,1)` 约 520ms；返回是反向。返回按钮上的文字自动取上一页的 `data-title`（写在 `.fd-navbar__back-label` 里）。
- **左缘滑动返回**：从屏幕左边缘 24px 内向右拖，页面跟手；松手按位置（>40%）和速度（>0.5px/ms）决定完成还是回弹。系统或浏览器自带的边缘返回会抢先，效果见下面的「返回键与浏览器历史」。
- 焦点：推入后焦点移到新页面的标题，返回后回到触发它的元素；非当前页面带 `inert`。
- `data-hide-tabbar` 声明的页面出现时，标签栏会滑出；`html[data-fd-tabbar]` 是 `hidden` 或 `shown`。
- 标签栏 `.fd-tabbar[data-fd-tabs]`：每个 `role="tab"` 按钮用 `aria-controls` 指向面板；放一个线性图标（`fd-icon--off`）和一个实心图标（`fd-icon--on`），选中时自动切换并弹一下。再次点击当前标签：有子页面就回到根页面，否则滚回顶部。切换回来时圆环和柱状图会重播出场。它是浮动的玻璃胶囊，`fd-tabbar--bar` 改成通栏。
- **标签栏的透镜**：按下标签，灰色选中块就升起成一块玻璃滑过去，走得越快拉得越长，盖住的图标和文字放大并变成选中的颜色，落定后变回灰块。按住可以左右拖，内容等松手才切换，选中离手指最近的标签；移开标签栏再松手就是放弃。方向键和 `标签栏元素.select()` 也带着它走。不想要时写 `data-fd-lens="off"`，选中块照旧平着滑过去；通栏、收成圆按钮、经典外观，以及系统开了「减少动态效果」或提高对比度时，本来就没有透镜。升起期间标签栏带 `data-lifted`，里面临时多一个对读屏隐藏的元素，落定就拆掉，框架里不用管。
- 手机上向下滚过约 24px，标签栏收成圆按钮（打上 `data-minimized`），向上滚动、回到顶部、换页或点它恢复；收起时点它只做展开，不会当成「再点一次回到顶部」。键盘焦点在标签栏上时不收起。内容页不想收起时写 `data-fd-minimize="off"`。[经典外观](starter.md#经典外观按需)下手机上是通栏，不收起。

## 返回键与浏览器历史

打开的菜单、弹层、警告框和推入的页面各占一条历史记录，网址不变。安卓返回键、浏览器后退、系统边缘返回都**先关最上面一层**，全部关完才离开页面。不用接线。

- 用界面上的按钮关闭时，对应记录自动退掉；切换标签页后，返回键只作用于看得见的那一页。
- 和 Esc 一样先发 `cancel` 事件：需要用户明确选择的警告框可以 `preventDefault()` 拦住。
- 浏览器自带过场动画时（边缘返回），页面直接切换，不重播动画。
- 不经组件接口、自己增删了页面或弹层，之后调用 `FD.history.sync()`。
- 脚本跳去别的页面（`location.href = …`）之前调用 `FD.history.skip()`，否则关弹层引发的后退会顶掉跳转；点链接已经自动处理。
- 项目自带路由，或需要网址跟着页面变化时，交给路由并关掉：`<html data-fd-history="off">`。

## 灵动岛与横幅

```html
<div class="fd-island" popover="manual" data-state="hidden" aria-label="计时器">
  <button class="fd-island__compact" type="button" aria-expanded="false" aria-label="展开">…紧凑内容…</button>
  <div class="fd-island__expanded">…展开内容，其中 data-fd-island-collapse 的按钮收起…</div>
</div>
```

- `FD.island.set('compact' | 'expanded' | 'hidden')`。点紧凑部分展开，点外面或按 Esc 收起；宽高、圆角用弹簧伸缩，内容交叉淡入并模糊。
- 键盘与读屏：看不见的部分（隐藏的岛、收起时的展开内容、展开时的胶囊）会自动离开 Tab 顺序和读屏，直接改 `data-state` 也一样。用 `FD.island.set()` 时焦点还会跟着走：在胶囊上按 Enter 展开，焦点落到 `data-fd-island-collapse` 的按钮（没有就落到展开内容里第一个可聚焦的元素），所以展开内容里请保留一个收起按钮；收起或按 Esc 回到胶囊；焦点在岛外时不抢焦点。
- 它用来显示**后台任务的实时状态**（计时、导航、播放），不要拿它做普通提示。
- `FD.banner({ title, text, time, icon, color, duration, onClick })` 在顶部滑入一条玻璃通知；悬停或聚焦时暂停计时，向上拖动关闭，点击触发 `onClick` 并关闭。容器是 `aria-live="polite"` 的区域，两者都放进顶层，在弹层之上也能看到。

## 滚轮、滑块、搜索、步进器

- 滚轮：`<div class="fd-wheel" aria-label="小时">` 里放 `.fd-wheel__item`，选中的加 `aria-selected="true"`；选项由脚本生成时，生成后调用 `FD.init(容器)`。值用 `wheel.value` 读写，变化触发 `change`（程序设置不触发）。在弹层里即使打开前高度为 0，打开后也会定位到初始项。鼠标拖动、点击选项和键盘都支持。离中心越远的刻度越淡，这是滚轮的表达方式：选中项始终是全不透明的正文色，体检脚本只检查选中项的对比度。
- 滑块：`<div class="fd-slider">` 里放图标和 `input[type=range]`，填充色由 `--p` 驱动，脚本自动同步。竖向滑块 `.fd-vslider` 要写两份图标（轨道内一份、填充内一份），分界处自动换色；有 `value`、`input`、`change` 和完整的键盘支持。
- 搜索栏：`<form class="fd-search" data-fd-search data-fd-filter="#列表" data-fd-empty="#空状态">`，列表项用 `data-search` 提供搜索文本。聚焦时「取消」从右侧滑入；Esc 先清空再退出。过滤之外的逻辑监听 `fd:search`。
- 步进器：`<div class="fd-stepper" data-fd-stepper="输出元素 id" data-min data-max data-step data-value>`，两个按钮依次是减和加，到边界会禁用。

## 表格与检查器

需要 `workbench.css` 和 `workbench.js`，完整写法见[工作台模板](../assets/starter/template-workbench.html)。

```html
<div class="fd-tablebox" role="region" aria-label="交易" tabindex="0">
  <table class="fd-table" data-fd-table>
    <thead><tr>
      <th class="fd-table__main" scope="col" data-key="merchant"><button class="fd-table__sort" type="button">商户</button></th>
      <th scope="col" data-fd-hide="sm">时间</th>
      <th class="fd-table__num" scope="col" data-key="amount"><button class="fd-table__sort" type="button">金额</button></th>
    </tr></thead>
    <tbody>
      <tr data-id="T1">
        <td class="fd-table__main"><button class="fd-table__open" type="button" aria-expanded="false">云杉数码<span class="fd-table__sub">3/30 09:18</span></button></td>
        <td class="fd-table__muted" data-fd-hide="sm">3/30 09:18</td>
        <td class="fd-table__num" data-value="28640">¥28,640.00</td>
      </tr>
    </tbody>
  </table>
</div>
```

- 收列：`data-fd-hide="md"` 在表格窄于 44rem 时收起，`"sm"` 在窄于 32rem 时收起，表头和单元格都要写。看的是表格自己的宽度，所以打开检查器也会收列。收掉的关键信息写进主列的 `.fd-table__sub`，它只在最窄时出现。
- 排序：默认直接排页面上的行，单元格用 `data-value` 提供原始值，空值总在最后。数据分页或由服务器排序时，在 `fd:sort`（`detail.key`、`detail.direction`）里 `preventDefault()`，自己取数据并更新 `aria-sort`。
- 勾选：加一列 `.fd-table__check`，里面放 `.fd-check`，表头那个就是全选。每次变化发 `fd:select`，`detail.rows` 是勾选的行。自己筛选或增删行之后调用 `FD.table.sync(表格)`，隐藏的行会取消勾选。
- 检查器：表格放在 `[data-fd-workbench]` 里，点行先发 `fd:row-open`（`detail.id` 是行的 `data-id`），在这里填明细。明细只写一份 `[data-fd-detail]`：≥1120px 并排在右侧，更窄时脚本把它搬进 `dialog[data-fd-inspector]`。一个页面放一个工作台。
- 处理完一条、它不再属于当前列表时，先更新行，再调用 `FD.inspector.close(工作台)`，焦点会落到第一条可见的行。

## 弹簧参数

| 用途 | response（秒） | damping | 变量 |
| --- | --- | --- | --- |
| 按压回弹、开关滑块、分段选中块 | ≈0.36 | 0.82 | `--fd-spring`，约 480ms |
| 弹层升起 | 0.5 | 1（不回弹） | 页面推入用等价的贝塞尔曲线 `--fd-ease-push`，520ms |
| 弹层停靠与回弹 | 0.42 | 0.88 | — |
| 菜单弹出 | 0.36 | 0.78 | — |
| 标签栏的透镜 | 0.42；拖动时 0.18 | 0.8；拖动时 1 | — |
| 灵动岛、标签图标、勾选 | ≈0.42 | 0.62（回弹约 8%） | `--fd-spring-bouncy`，约 670ms |
| 排序时让位 | 0.45 | 0.86 | — |

`FD.spring({ response, damping, velocity })` 返回 `{ duration, easing }`，easing 是 CSS `linear()` 曲线，可以直接用在 CSS 或 WAAPI；`velocity` 是每秒走过总距离的倍数，拖动松手时把手指速度传进去，动画才接得上手感。`FD.animate(元素, 关键帧, { spring | duration, easing })` 在此之上包了「减少动态效果」处理。

## 手势与冲突

- 水平手势区域（滑动行、页面栈、标签栏）设 `touch-action: pan-y`，纵向滚动交给浏览器；弹层的抓手和标题栏设 `touch-action: none`。
- 用 `pointer` 事件而不是 `touch` + `mouse` 两套；松手速度取最近 100ms 的位移除以时间，超过 90ms 没动则视为 0。
- 同一时刻只有一个手势拥有指针：滑动行在页面栈左缘让出，编辑模式关掉长按。
- 动画结束后用「先写终态再取消动画」收尾，并带超时兜底（浏览器暂停动画时结束事件会迟到，状态不能因此卡住）。
- 动画只动 `transform`、`opacity`、`translate`、`scale`；拖动用独立的 `translate` 属性，这样能和摆动（`rotate`）叠加。

## 测试

- 逐个状态断言（`:popover-open`、`inert`、`aria-*`、`activeElement`），再看截图。
- 模拟拖动要带时间间隔：瞬间完成的拖动速度极大，会被当作猛甩直接关闭弹层。可以派发带 `pointerId`、`pointerType: 'touch'` 的 `PointerEvent`，每步间隔约 16ms。
- 预览环境帧率很低时动画结束事件会晚到；给等待留足时间，不要用它判断「卡住」。
- 键盘事件要派发在**获得焦点的元素**上并冒泡，而不是 `document`。
