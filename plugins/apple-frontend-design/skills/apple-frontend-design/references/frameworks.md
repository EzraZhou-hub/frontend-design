# 在 React / Vue 里使用

一条原则：**组件库管手势和动画，框架管数据和节点。** 样式类和 `data-fd-*` 属性照常写在 JSX / 模板里，不用把组件库改写成框架组件；只要涉及增删、移动节点或改文字，就交回给框架。

## 接入

把底座的 CSS 和三个脚本复制进项目（下面放在 `fd/`）。脚本只做副作用导入，之后用 `window.FD`。

```js
// fd/index.js —— 顺序不能换
import './icons.js';
import './components.js';
import './interactions.js';
import './workbench.js';   // 用到表格或工作台时
```

```js
// 入口文件：样式全局引入，顺序和 HTML 里一致
import './fd/tokens.css';
import './fd/components.css';
import './fd/patterns.css';
import './fd/widgets.css';
import './fd/workbench.css'; // 用到表格或工作台时
import './fd/ios26.css';   // 默认的 iOS 26 外观，排在最后
import './fd';
```

用户点名要[经典外观](starter.md#经典外观按需)时，把 `data-fd-look="classic"` 写在根文档上（Vite 的 `index.html`、Next 的 `app/layout` 里的 `<html>`），不要挂在某个组件上。标签栏的 `data-minimized` 由组件库增删，框架里不用管。

服务端渲染（Next、Nuxt）：样式照常引入；脚本一加载就访问 `window` 并改动页面，要等客户端挂载完再导入，不要放在入口。在最外层组件里写 `useEffect(() => { import('./fd'); }, [])`（Nuxt 是 `onMounted(() => import('~/fd'))`）。

## 和 Tailwind 一起用

组件的样子交给底座，Tailwind 只管布局和微调。底座照常按顺序引入，但要放对位置，否则 `rounded-lg`、`hidden`、`px-10` 这些工具类改不动 `fd-*` 组件。

**v4**：工具类在 `@layer` 里，而没有分层的样式总是赢过分层的。把底座放进自己的一层，排在 `base` 和 `utilities` 之间：

```css
/* 入口样式。第一行定顺序，必须在最前面 */
@layer theme, base, fd, components, utilities;
@import "tailwindcss";
@import "./fd/tokens.css" layer(fd);
@import "./fd/components.css" layer(fd);
@import "./fd/patterns.css" layer(fd);
@import "./fd/widgets.css" layer(fd);
@import "./fd/ios26.css" layer(fd);      /* workbench.css、landing.css 用到时排在它前面 */

/* dark: 跟着底座的主题走 */
@custom-variant dark {
  &:where([data-fd-theme="dark"], [data-fd-theme="dark"] *) { @slot; }
  @media (prefers-color-scheme: dark) {
    &:where([data-fd-theme="auto"], [data-fd-theme="auto"] *) { @slot; }
  }
}

/* 语义名指向底座变量，亮暗自动切换，不用再写 dark: */
@theme inline {
  --color-page: var(--fd-page);
  --color-surface: var(--fd-surface);
  --color-ink: var(--fd-text);
  --color-muted: var(--fd-text-2);
  --color-tint: var(--fd-tint);
  --color-link: var(--fd-tint-text);
  --color-danger: var(--fd-danger-text);
  --color-line: var(--fd-separator);
  --radius-control: var(--fd-radius-control);
  --radius-group: var(--fd-radius-group);
}
```

之后写 `bg-surface text-ink rounded-group`。项目里没有分层的旧样式会赢过底座，和组件重名时一起移进某一层。

**v3**：没有分层，靠先后顺序。用 `postcss-import`，底座夹在 `base` 和 `utilities` 中间：

```css
@import "tailwindcss/base";
@import "./fd/tokens.css";      /* 其余几个按同样的顺序 */
@import "./fd/ios26.css";
@import "tailwindcss/components";
@import "tailwindcss/utilities";
```

颜色写进 `theme.extend.colors`（`surface: 'var(--fd-surface)'`），这种写法不支持 `bg-surface/50` 这类透明度。个别组件的选择器带两个类，工具类改不动时加 `!`（`!px-4`）。

已有项目的 Tailwind 灰阶和彩色类怎么换，见[换配色的例子](recolor.md#例子shadcnui-与-tailwind)。

## 初始化和事件

框架渲染出来的内容要调用 `FD.init(元素)`。它可以反复调用，传入的元素本身也会被初始化。挂在应用根元素上；自己持有状态的组件（滑块、滚轮等）在自己的根元素上再挂一次，这样它单独重渲染时也能跟上。

```jsx
// React：JSX 没法直接监听普通元素上的 fd:* 事件，所以包一个 hook
function useFd(ref) {
  useEffect(() => { if (ref.current) window.FD?.init(ref.current); });
}
function useFdEvent(ref, name, handler) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    el.addEventListener(name, handler);
    return () => el.removeEventListener(name, handler);
  });
}
```

```js
// Vue：<script setup> 里命名为 vFd 就能写 v-fd；事件直接用 @fd:tab="…"
const vFd = { mounted: (el) => window.FD?.init(el), updated: (el) => window.FD?.init(el) };
```

## 状态怎么对接

| 组件 | 组件 → 状态 | 状态 → 组件 |
| --- | --- | --- |
| 开关、勾选、条件展开 | 框架的受控写法 / `v-model` | 同左；`data-fd-reveal` 照写，展开区自己跟随 |
| 横向滑块 `.fd-slider` | 受控写法 / `v-model.number` | 同左；在 `.fd-slider` 上挂 `useFd` / `v-fd` 重画填充 |
| 竖向滑块 `.fd-vslider` | `input` 事件，读 `e.target.value` | `el.value = x` |
| 滚轮 `.fd-wheel` | `change` 事件，读 `el.value` | `el.value = x` |
| 标签栏 | `fd:tab`，`detail.panel.id` | `标签栏元素.select(面板 id)` |
| 页面栈 | `fd:pop` | 页面渲染出来后 `FD.stack(栈元素).push(id)` |
| 弹层 | `fd:sheet-close`，`detail.value` | `data-fd-sheet-open`，或 `FD.sheet.open(id)` |
| 菜单 | `fd:menu-select`，`detail.value`（长按菜单的对象在 `detail.host`） | `aria-checked` 按状态渲染 |
| 搜索栏 | `fd:search`，`detail.query`（已去空格、转小写） | 见下方 |
| 表格、检查器 | `fd:sort`、`fd:select`、`fd:row-open` | 见[表格和检查器](#表格和检查器) |

竖向滑块和滚轮用元素的 `value` 属性设值，在 `FD.init` 之前赋值也不会丢：

```jsx
useEffect(() => { ref.current.value = value; }, [value]);
useFdEvent(ref, 'input', (e) => onChange(e.target.value)); // 滚轮换成 'change'
```

```js
watchPostEffect(() => { if (el.value) el.value.value = level.value; });
// <div ref="el" class="fd-vslider" v-fd @input="level = $event.target.value">
```

页面栈里的页面按状态渲染，推入交给组件，返回后再清状态：

```jsx
useEffect(() => { if (detail) window.FD.stack(stack.current).push('detail'); }, [detail]);
useFdEvent(stack, 'fd:pop', () => setDetail(null));
// {detail && <div className="fd-screen" id="detail" data-title="详情">…</div>}
```

```js
watch(detail, (d) => { if (d) window.FD.stack(stack.value).push('detail'); }, { flush: 'post' });
// <div ref="stack" class="fd-stack" data-fd-stack @fd:pop="detail = null">
```

搜索框**不要**做受控组件或 `v-model`：清除、取消和 Esc 是直接改输入框的值，不触发 `input`。监听 `fd:search` 就能收到全部变化，用 `query` 过滤状态里的数据。

## 增删和排序必须接管

滑动删除、移除小组件、排序默认由组件直接改 DOM。框架项目里不接管，界面和状态会对不上，React 还可能因为找不到节点而整页崩掉。

- `fd:swipe-commit`、`fd:remove`：调用 `detail.animateOut()`，组件只播退场动画、不删节点；动画结束后改状态。想拒绝这次删除就 `e.preventDefault()`。
- `fd:reorder`（拖动和方向键都会发）：`e.preventDefault()`，节点回到原位，按 `detail.order` 更新状态。小组件要带 `tabindex="0"`，键盘才能调序。

```jsx
useFdEvent(list, 'fd:swipe-commit', (e) => {
  const id = e.detail.row.dataset.id;
  e.detail.animateOut().then(() => setMails((all) => all.filter((m) => m.id !== id)));
});
useFdEvent(grid, 'fd:remove', (e) => {
  const id = e.detail.item.dataset.id;
  e.detail.animateOut().then(() =>
    // 剩下的小组件滑动补位；flushSync 来自 react-dom
    window.FD.flip(grid.current, () => flushSync(() => setWidgets((all) => all.filter((w) => w.id !== id)))));
});
useFdEvent(grid, 'fd:reorder', (e) => {
  e.preventDefault();
  const order = e.detail.order.map((el) => el.dataset.id);
  setWidgets((all) => order.map((id) => all.find((w) => w.id === id)));
});
```

```js
function onCommit(e) {
  const id = e.detail.row.dataset.id;
  e.detail.animateOut().then(() => { mails.value = mails.value.filter((m) => m.id !== id); });
}
function onRemove(e) {
  const id = e.detail.item.dataset.id;
  e.detail.animateOut().then(() => { widgets.value = widgets.value.filter((w) => w.id !== id); });
}
function onReorder(e) {
  e.preventDefault();
  widgets.value = e.detail.order.map((el) => widgets.value.find((w) => w.id === el.dataset.id));
}
// <div class="fd-group" @fd:swipe-commit="onCommit">
// <div class="fd-widgets" data-fd-reorder @fd:remove="onRemove" @fd:reorder="onReorder">
```

列表项的 `key` 用数据 id，并写上 `data-id` 供事件里读取。删除请求失败、要把那一项放回来时换一个 `key`：收起动画还停在旧节点上。

## 表格和检查器

排序必须接管，否则组件会直接移动行。勾选框写成不受控的（不传 `checked`），选了哪些从 `fd:select` 里读。

```jsx
useFdEvent(table, 'fd:sort', (e) => { e.preventDefault(); setSort(e.detail); }); // 按 key、direction 排状态里的数据
useFdEvent(table, 'fd:select', (e) => setSelected(e.detail.rows.map((r) => r.dataset.id)));
useFdEvent(table, 'fd:row-open', (e) => setOpenId(e.detail.id));
useEffect(() => { window.FD.table.sync(table.current); }, [rows]); // 行变了，重新核对勾选
// <th data-key="amount" aria-sort={sort?.key === 'amount' ? sort.direction : undefined}>
```

```js
const onSort = (e) => { e.preventDefault(); sort.value = e.detail; };
watch(rows, () => window.FD.table.sync(table.value), { flush: 'post' });
// <table ref="table" class="fd-table" data-fd-table @fd:sort="onSort" @fd:select="…" @fd:row-open="openId = $event.detail.id">
```

- `[data-fd-detail]` 会在右侧和弹层之间搬动，这个元素要一直渲染，只按状态换里面的内容；`.fd-sheet__body` 留空，不要往里渲染东西。
- 行的 `aria-current`、按钮的 `aria-expanded`、工作台的 `data-inspector` 由组件维护，不要绑定状态。
- 删掉正在看的那一行时先让数据生效，再关检查器，焦点才有地方落：`flushSync(() => setRows(…)); FD.inspector.close(工作台元素)`；Vue 里在改完状态后先 `await nextTick()` 再关。

## 别和组件抢 DOM

- 组件自己维护的东西不要绑定状态：标签的 `aria-selected`、面板的 `is-active` 和 `inert`、竖向滑块的 `aria-valuenow` 和 `--p`、对话框的 `open`。初始值写成固定的。
- 面板、页面、小组件会被组件加上类名（`is-active`、`is-dragging` 等）。这些元素的 `className` / `class` 写成固定字符串，要按状态换样式就用 `data-*` 属性，否则框架一改类名就把组件加的抹掉了。
- `data-fd-stepper`、`data-fd-filter`、`FD.add`，以及用在会变化的数值上的 `data-fd-count`，会直接改文字或节点，不要用。样式类（如 `.fd-stepper`）照用，内容按状态渲染。
- 标签按钮和滚轮选项只在初始化时读一次，选项变了就换 `key` 重建。
- 项目用了路由库时在 `<html>` 上写 `data-fd-history="off"`，历史记录交给路由。

## 实测范围

接线写法用 React 19（含 StrictMode）和 Vue 3.5、经 esbuild 打包，在 Chromium 内核浏览器里跑过；表格和检查器用 React 18（StrictMode）和 Vue 3.5 的浏览器版本跑过，没有经过打包。Tailwind 的两种接法用 4.3 和 3.4 的命令行编译，核对过工具类能盖住组件、`dark:` 跟随主题。Vite、Next、Nuxt 的工程配置，与路由库同时使用，以及 Safari 都没有实测。
