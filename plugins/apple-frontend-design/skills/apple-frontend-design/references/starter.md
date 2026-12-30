# 从零开工

## 先定设计方向

用真实内容写一句设计陈述，从[视觉方向](visual-direction.md)的五种方向里选一个主调，再为核心区域选一个布局草案。方向至少决定一个具体主角和一种密度。例如「给专注计时用户一眼看清剩余时间，主要交互围绕计时器展开」，可以推导出生活亲和方向：较大的圆体数字、较低的页面密度、相邻的开始与暂停操作，以及弱化的设置入口。同样的任务若面向团队管理者，可以改用专业工具方向，突出正在运行的人员和列表状态。

用两个不同的内容骨架快速比较，按任务选其一。设置页可比较单一表面加组间留白与独立分组面板。高频工作台可比较宽表格和主列表加详情。先完成这一步，再查示例，取其中用得上的结构或行为。

## 选模式，复制底座

**不要重写样式和脚本。** 底座已经按 iOS 的度量和行为写好并验证过；重写既慢，又容易丢掉对比度、焦点、减少动态效果这些看不见的部分。把 `assets/starter/` 里需要的文件复制进项目，再从模板起步。

| 模式 | 适合 | 模板 |
| --- | --- | --- |
| 页面模式：整页滚动 | 设置、内容、表单、列表 | [template-page.html](../assets/starter/template-page.html) |
| 应用模式：全屏、标签栏、页面栈、弹层 | 首页仪表盘、收件箱、控制面板，像 App 一样使用 | [template-app.html](../assets/starter/template-app.html) |
| 工作台模式：侧栏、表格、检查器各自滚动 | 管理后台、数据核对、订单和工单处理 | [template-workbench.html](../assets/starter/template-workbench.html) |
| 落地页：整页滚动，一节讲一件事 | 产品介绍、活动、下载和注册页 | [template-landing.html](../assets/starter/template-landing.html) |

可运行的完整写法：[app-demo](../assets/app-demo/index.html)（四个标签页）、[组件库](../assets/starter/gallery.html)（每个组件的单独演示和测试台）、[通知设置](../assets/notification-settings/index.html)（页面模式）。

## 文件清单

| 文件 | 内容 | 何时需要 |
| --- | --- | --- |
| [tokens.css](../assets/starter/tokens.css) | iOS 26 配色：表面、文字、分隔线、强调色、语义色和系统色板；字体栈与字号阶梯；4/8 间距；五档圆角；三档阴影；导航栏与玻璃材质；时长、缓出与弹簧曲线；亮暗主题、强调色预设、紧凑密度，以及经典外观的旧配色与圆角 | 总是 |
| [components.css](../assets/starter/components.css) | 排版类、图标、按压反馈、页面容器、导航栏与大标题、栏按钮与返回、内嵌分组与行、彩色图标底、条件展开区、开关、分段控件、按钮、输入框、选择框、侧栏链接、玻璃、对话框、状态与徽标 | 总是 |
| [components.js](../assets/starter/components.js) | 条件区的展开收起与回焦、原生对话框回焦、导航栏随滚动折叠 | 总是 |
| [patterns.css](../assets/starter/patterns.css) | 标签栏、搜索栏、滑块、步进器、加载、圆环、圆形复选框、头像、横幅、灵动岛、底部弹层、菜单、警告框、滚轮、滑动行、应用外壳与页面栈、空状态 | 有弹层、菜单、手势、标签栏时 |
| [interactions.js](../assets/starter/interactions.js) | 上述组件的全部行为与弹簧动画（[接线说明](interactions.md)） | 同上 |
| [icons.js](../assets/starter/icons.js) | 110 个自绘线性图标（含实心版），注入 SVG 精灵 | 用到图标时 |
| [widgets.css](../assets/starter/widgets.css) | 小组件网格与十种小组件、控制中心磁贴、编辑模式（[说明](widgets.md)） | 有小组件或磁贴时 |
| [workbench.css](../assets/starter/workbench.css) 与 [workbench.js](../assets/starter/workbench.js) | 数据表格（排序、勾选、收列）、工作台骨架、检查器、批量操作条（[用法](interactions.md#表格与检查器)） | 有数据表格或工作台时；脚本排在 interactions.js 之后 |
| [landing.css](../assets/starter/landing.css) | 落地页的画布与展台、顶栏、首屏、图文小节、价格、常见问题和页脚（[用法](#落地页骨架)） | 做落地页时 |
| [ios26.css](../assets/starter/ios26.css) | [iOS 26 外观](#ios-26-外观默认)的形状与玻璃：浮动胶囊标签栏、栏上的玻璃按钮、胶囊形的分段控件和搜索框 | 总是，排在上面几个样式之后 |
| [manifest.webmanifest](../assets/starter/manifest.webmanifest) 与 `app-icons/` | 添加到主屏幕用的清单和占位图标（见[添加到主屏幕](#添加到主屏幕)） | 应用模式 |

所有脚本是普通 script，不依赖构建，双击打开 html 也能用；图标精灵由脚本注入，不需要网络请求。变量只作用在带 `data-fd-theme` 的元素及其后代，文字颜色已按 AA 校验。

### 主题、强调色与密度

- `data-fd-theme="auto"` 跟随系统；`light`、`dark` 明确选择。若新页面需要两种模式，逐一下测正文、辅助信息、表面边界、控件选中和焦点、错误消息及对话框遮罩。深色主题依靠字色、表面和边线建立结构，有图片时另查图标和图片的可读性。
- `data-fd-tint="indigo | green | orange | pink | graphite"` 换强调色预设。用户要用品牌色时，照[色彩与材质](color-material.md#强调色)的规则写三项变量。
- `data-fd-density="compact"` 用于桌面工作台和数据表：行高 36px，正文 15px，输入框仍保持 16px。触屏设备上，工作台和表格会自动回到 44px 的行高。
- 在项目自己的样式里覆盖变量，重点调整字形与密度，颜色保持默认的 iOS 26 值。确实要改颜色时，同时看画布、表面、强调和焦点的组合；组件里不写死颜色和尺寸。
- 底座用到已有项目里时，先按[换配色](recolor.md)把项目自己的颜色变量也换过来，免得底座组件和原有页面各是一套颜色。

### iOS 26 外观（默认）

按顺序引入样式就是 iOS 26（液态玻璃，Liquid Glass）的样子，不用写额外的属性：

```html
<html lang="zh-CN" data-fd-theme="auto">
<link rel="stylesheet" href="tokens.css">      <!-- 配色、圆角 -->
<link rel="stylesheet" href="components.css">
<link rel="stylesheet" href="patterns.css">
<link rel="stylesheet" href="widgets.css">     <!-- 有小组件时；有表格再加 workbench.css，落地页再加 landing.css -->
<link rel="stylesheet" href="ios26.css">       <!-- 形状与玻璃；项目自己的样式排在它后面 -->
```

| 部位 | 样子 | 需要的写法 |
| --- | --- | --- |
| 标签栏 | 浮在内容上的玻璃胶囊；手机上向下滚动收成起始侧的圆按钮，向上滚动或点它恢复；按住或切换标签时选中块升起成透镜，可以左右拖 | 收缩和透镜需要 interactions.js；`.fd-tabbar` 上 `data-fd-minimize="off"` 保持展开，`data-fd-lens="off"` 不要透镜，`fd-tabbar--bar` 改成通栏（没有这两样） |
| 导航栏 | 同一侧的按钮合在一块玻璃里；内容滚到栏下是渐隐模糊，不再铺底色和发丝线 | 按钮放进 `.fd-navbar__leading` / `__trailing` |
| 返回按钮 | 只画箭头，上一级名字留给读屏 | 文字写在 `.fd-navbar__back-label` 里 |
| 主要操作 | `fd-bar-button--bold`（完成、发送）整块填强调色 | — |
| 圆角 | 比经典外观大一号，分段控件和搜索框是胶囊；数值见 [iOS 标尺](ios-anatomy.md#度量) | 自己的样式用 `--fd-radius-*`，切换外观时会一起变 |
| 配色 | iOS 26 系统色板，正文近黑，强调色是系统蓝 | 自己的样式用 `--fd-*` 颜色变量，不写死色值 |

自己加的浮动控件（底部工具栏等）照 [演示应用的 app.css](../assets/app-demo/app.css) 里 `.fd-toolbar` 的写法。和系统的差别：没有玻璃折射（Safari 做不到），标签栏的透镜只放大和变色；玻璃也不会按背后内容的明暗自动换色，所以标签栏比系统的更实一些。

### 经典外观（按需）

用户点名要经典或旧版 iOS、iOS 18 及更早的样子，或者说不要液态玻璃时才用。在 `<html>` 上加一个属性，配色、圆角和栏的样子会一起换回去，页面结构不用改：

```html
<html lang="zh-CN" data-fd-theme="auto" data-fd-look="classic">
```

| 部位 | 经典外观的样子 |
| --- | --- |
| 标签栏 | 手机上通栏贴底，不随滚动收起；≥768px 是浮动胶囊；都没有透镜 |
| 导航栏 | 内容滚到栏下时铺半透明底色和发丝线；按钮没有底色，用强调色；返回按钮带上一页的名字 |
| 尺寸和圆角 | 见 [iOS 标尺](ios-anatomy.md#度量)的「经典」一列 |
| 配色 | iOS 18 及更早的系统色，数值在 tokens.css 的「经典外观」一段 |

- 属性要写在 `<html>` 上，写在别的元素上不起作用。
- 只想要通栏标签栏、其余保持 iOS 26 时，不用切换外观，给 `.fd-tabbar` 加 `fd-tabbar--bar`。
- 用旧版底座做的项目换上新底座后会变成 iOS 26 的样子，要保持原样就加这个属性。原来写的 `data-fd-look="ios26"` 留着不影响。

### 图标

```html
<svg class="fd-icon" aria-hidden="true"><use href="#fd-i-bell"/></svg>      <!-- 线性 -->
<svg class="fd-icon" aria-hidden="true"><use href="#fd-i-bell-fill"/></svg> <!-- 选中态实心 -->
```

线宽从 `.fd-icon` 继承（`stroke-width: 1.9`），`fd-icon--bold`、`--thin` 微调；尺寸用 `--sm`、`--lg` 或在容器里设宽高。装饰性图标写 `aria-hidden="true"`，有含义的按钮用 `aria-label`。全部图标名在 `window.FD.icons` 里。

### 页面骨架（页面模式）

```html
<header class="fd-navbar" data-fd-navbar="page-title">
  <div class="fd-navbar__bar"><p class="fd-navbar__title" aria-hidden="true">队列视图</p></div>
</header>
<main class="fd-container">
  <header class="fd-page-header">
    <p class="fd-eyebrow">12 月 2 日 星期三</p>
    <h1 class="fd-large-title" id="page-title">队列视图</h1>
    <p class="fd-lede">调整任务队列的显示方式，更改会立即生效。</p>
  </header>
  <section class="fd-section" aria-labelledby="display-title">
    <h2 class="fd-section__header" id="display-title">显示</h2>
    <div class="fd-group"><!-- .fd-row … --></div>
    <p class="fd-section__footer">归档任务只读，不会再次触发提醒。</p>
  </section>
</main>
```

导航栏里的小标题重复了 h1，所以从可访问树隐藏。桌面布局若有侧栏，可以不用导航栏，直接显示页面标题。`.fd-page-header` 里的 `.fd-eyebrow` 和 `.fd-status` 自带间距，不会和导语贴在一起。

### 落地页骨架

`body` 上写 `fd-landing`，画布就变成白色（深色主题是黑色），只有放产品画面的 `.fd-stage` 有底色；展台里放分组、开关这些组件时，它们会自动比展台亮一层。

| 部分 | 类名 | 写什么 |
| --- | --- | --- |
| 顶栏 | `.fd-sitebar` | 产品名加两三个页内锚点，不放按钮 |
| 首屏 | `.fd-hero` | 标题、两三行说明、一个填充按钮；右边放能操作的小样或真实截图 |
| 图文小节 | `.fd-story`，不分栏时加 `--stack` | 一句结论当标题，配一个画面 |
| 价格 | `.fd-plans`、`.fd-plan` | 真实的价格，差别用文字写清 |
| 常见问题 | `.fd-faq` 里放原生 `details` | 用户真的会问的三到五个 |
| 结尾、页脚 | `.fd-closing`、`.fd-sitefoot` | 重复一次主操作 |

- 中文标题会在词中间断行。把不能拆的词组包进 `<span class="fd-phrase">`，换行只发生在词组之间。
- 填充按钮全页只有首屏和结尾两处，而且是同一个动作；小样里的按钮用浅染。
- 内容用真实的产品能力、价格和截图。没有评价和用户数就不写这一节。

### 应用骨架（应用模式）

`.fd-app` 全屏固定，里面是多个 `.fd-panel`（每个标签页一个）和一个 `.fd-tabbar`；每个面板里有 `.fd-stack`，栈里是 `.fd-screen`，每个页面自己滚动，导航栏 `sticky` 在页面内。完整结构见 [template-app.html](../assets/starter/template-app.html)，推入、返回、标签页和弹层的接线见[动态交互](interactions.md)。应用模式下要给 `html, body` 设 `overflow: hidden`。

### 添加到主屏幕

从主屏幕打开时，应用模式的页面应该像 App：有自己的图标和名称，全屏，没有地址栏。模板里的标签已经写好，把 `manifest.webmanifest` 和 `app-icons/` 一起复制进项目，再改三处：

1. **图标。** 用 [make-icons.mjs](../scripts/make-icons.mjs) 生成：从底座图标里挑一个字形，给两个渐变色（只需 Node，无依赖）。

   ```bash
   node <技能目录>/scripts/make-icons.mjs --glyph house-fill --from "#3d8bfd" --to "#0a5ad4" --out <项目目录>/app-icons
   ```

2. **名称。** `<title>`、`apple-mobile-web-app-title`，以及清单里的 `name` 和 `short_name`。主屏幕上的名称要短。
3. **入口。** 清单的 `start_url` 默认是 `./`，也就是目录里的 `index.html`。入口页叫别的名字时改成它的文件名，否则主屏幕图标会打开错的页面。

双击用 `file://` 打开时，控制台可能出现一条清单跨域提示，这是浏览器的限制，页面不受影响；用本地服务器打开就没有。iOS 在添加时记下图标，换图标后要删掉主屏幕上的旧图标重新添加。

### 行与控件

行的结构是「可选图标底 + 文字列 + 行尾控件」：`.fd-tile`、`.fd-row__copy`（`label` 加可选的说明 `p`）、`.fd-row__control`。整行可点时用 `a.fd-row.fd-row--link` 或 `button.fd-row.fd-row--link`，行尾放 `.fd-row__value` 和 `.fd-row__chevron`。分隔线由组件自动画出，并从文字起点开始。设置行优先短标签与可换行说明；文字列窄于约 6 个字时，控件整行移到下方并靠右——行内放分段控件或一排小圆点时，给文字列写 `style="flex-basis:3em"`，否则控件会被挤到下一行。短词需要保持整体时只包住那个词，并实测是否溢出。

用原生复选框加 switch 语义实现开关，给它关联 label。装饰性的视觉轨道从可访问树隐藏，由原生控件提供名称和状态。分组里的文本输入用 `.fd-input`（没有描边和底色，靠行界定范围）。邮件、消息这类密集列表用 `.fd-group--plain`（通栏、没有圆角）。

条件区：在开关上写 `data-fd-reveal="目标 ID"`。目标带 `.fd-reveal` 时（内部再包一层 `.fd-reveal__inner`），初始写上 `inert`，组件在 change 时切换 `data-open` 与 `inert`，高度在所属分组内过渡；目标没有这个类时只切换 `hidden`。收起前如有焦点会移回开关。单纯展开内容可先考虑原生 details。视觉过渡遵循[动效规则](motion.md)。

分段控件用 `div.fd-segmented[role="radiogroup"]`，直接子元素是 `label`，里面放 `input[type="radio"]` 和 `span` 文字，支持 2–5 段。选择框外包一层 `span.fd-select`，行内用 `.fd-select--plain`，让上下箭头跟随文字颜色。

对话框使用原生 dialog，写好 aria-labelledby。给打开按钮指定 `data-fd-dialog-open="目标 ID"`，目标 dialog 使用 `data-fd-dialog`。用 `method="dialog"` 处理取消或确认，用 autofocus 指定合理的初始控件。触发按钮可能在确认后移除时，给 dialog 补 `data-fd-return-focus="后备元素 ID"`。接入业务时，根据 `dialog.returnValue` 判断确认结果。保存、撤销和错误处理使用项目状态逻辑。

组件自己设了 `display` 的元素（按钮、空状态）也会正确响应 `hidden` 属性：底座给 `[data-fd-theme] [hidden]` 加了 `display: none !important`。

### 保存反馈

| 场景 | 放置 |
| --- | --- |
| 单个设置自动保存 | 用行内状态显示保存中或错误。更新频繁时可把成功状态合并到组级提示 |
| 整页自动保存 | 在用户能找到的固定区域显示保存状态，失败时保留可操作的重试入口 |
| 跨页面动作完成或提供短时撤销 | 用横幅（`FD.banner`）。失败原因和恢复路径同时留在相关页面或持久区域 |
| 用户需要就地改正字段 | 在字段附近显示原因，并关联到字段。多个错误需要导航时补表单级摘要 |

用事先存在的 `role="status"` 区域播报关键状态，更新文本即可；`.fd-status` 预留了一行高度，出现文字时页面不跳动。连续编辑时合并重复成功消息，错误保留到已解决或用户可主动处理。可见反馈和播报聚焦同一个结果。
