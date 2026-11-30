# 从零开工

## 先定设计方向

用真实内容写一句设计陈述，从[视觉方向](visual-direction.md)的五种方向里选一个主调，再为核心区域选一个布局草案。方向至少决定一个具体主角和一种密度。例如「给专注计时用户一眼看清剩余时间，主要交互围绕计时器展开」，可以推导出生活亲和方向：较大的圆体数字、较低的页面密度、相邻的开始与暂停操作，以及弱化的设置入口。同样的任务若面向团队管理者，可以改用专业工具方向，突出正在运行的人员和列表状态。

用两个不同的内容骨架快速比较，按任务选其一。设置页可比较单一表面加组间留白与独立分组面板。高频工作台可比较宽表格和主列表加详情。先完成这一步，再查示例，取其中用得上的结构或行为。

## 接入底座

```html
<html lang="zh-CN" data-fd-theme="auto">
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <link rel="stylesheet" href="tokens.css">
  <link rel="stylesheet" href="components.css">
  <script src="components.js" defer></script>
</head>
```

- [tokens.css](../assets/starter/tokens.css)：表面、文字、分隔线、强调色、语义色和系统色板；字体栈与字号阶梯；4/8 间距；五档圆角；三档阴影；导航栏与玻璃材质；时长、缓出与弹簧曲线。变量只作用在带 `data-fd-theme` 的元素及其后代，文字颜色已按 AA 校验。
- [components.css](../assets/starter/components.css)：排版类、页面容器、导航栏与大标题、内嵌分组与行、彩色图标底、条件展开区、开关、分段控件、按钮、输入框与选择框、侧栏链接、玻璃、对话框、状态文字与徽标，以及减少动态效果、增强对比度、强制颜色模式下的兜底。
- [components.js](../assets/starter/components.js)：条件区的展开、收起与回焦；原生对话框的打开与回焦；导航栏随滚动显示材质和小标题。框架项目可复用 CSS 和 HTML 语义，把事件接到现有组件生命周期。
- [组件预览](../assets/starter/index.html)：可以直接在浏览器打开，查看完整 HTML 接线，并切换外观与强调色预设。挑需要的组件，把页面结构和文案按当前项目重新组织。

### 主题、强调色与密度

- `data-fd-theme="auto"` 跟随系统；`light`、`dark` 明确选择。若新页面需要两种模式，逐一下测正文、辅助信息、表面边界、控件选中和焦点、错误消息及对话框遮罩。深色主题依靠字色、表面和边线建立结构，有图片时另查图标和图片的可读性。
- `data-fd-tint="indigo | green | orange | pink | graphite"` 换强调色预设；品牌色照[色彩与材质](color-material.md#强调色)的规则写三项变量。
- `data-fd-density="compact"` 用于桌面工作台和数据表：行高 36px，正文 15px，输入框仍保持 16px。
- 在项目自己的样式里覆盖变量，重点调整强调色、字形与密度。覆盖颜色时同时看画布、表面、强调和焦点的组合；组件里不写死颜色和尺寸。

### 页面骨架

```html
<header class="fd-navbar" data-fd-navbar="page-title">
  <div class="fd-navbar__bar"><p class="fd-navbar__title" aria-hidden="true">队列视图</p></div>
</header>
<main class="fd-container">
  <header class="fd-page-header">
    <h1 class="fd-large-title" id="page-title">队列视图</h1>
    <p class="fd-lede">调整任务队列的显示方式，更改会立即生效。</p>
  </header>
  <section class="fd-section" aria-labelledby="display-title">
    <h2 class="fd-section__header" id="display-title">显示</h2>
    <div class="fd-group">
      <!-- .fd-row … -->
    </div>
    <p class="fd-section__footer">归档任务只读，不会再次触发提醒。</p>
  </section>
</main>
```

导航栏里的小标题重复了 h1，所以从可访问树隐藏。桌面布局若有侧栏，可以不用导航栏，直接显示页面标题。

### 行与控件

行的结构是「可选图标底 + 文字列 + 行尾控件」：`.fd-tile`、`.fd-row__copy`（`label` 加可选的说明 `p`）、`.fd-row__control`。整行可点时用 `a.fd-row.fd-row--link`，行尾放 `.fd-row__value` 和 `.fd-row__chevron`。分隔线由组件自动画出，并从文字起点开始。设置行优先短标签与可换行说明；文字列窄于约 6 个字时，控件整行移到下方并靠右。短词需要保持整体时只包住那个词，并实测是否溢出。

用原生复选框加 switch 语义实现开关，给它关联 label。装饰性的视觉轨道从可访问树隐藏，由原生控件提供名称和状态。

条件区：在开关上写 `data-fd-reveal="目标 ID"`。目标带 `.fd-reveal` 时（内部再包一层 `.fd-reveal__inner`），初始写上 `inert`，组件在 change 时切换 `data-open` 与 `inert`，高度在所属分组内过渡；目标没有这个类时只切换 `hidden`。收起前如有焦点会移回开关。单纯展开内容可先考虑原生 details。视觉过渡遵循[动效规则](motion.md)。

分段控件用 `div.fd-segmented[role="radiogroup"]`，直接子元素是 `label`，里面放 `input[type="radio"]` 和 `span` 文字，支持 2–5 段。选择框外包一层 `span.fd-select`，行内用 `.fd-select--plain`，让上下箭头跟随文字颜色。

对话框使用原生 dialog，写好 aria-labelledby。给打开按钮指定 `data-fd-dialog-open="目标 ID"`，目标 dialog 使用 `data-fd-dialog`。用 `method="dialog"` 处理取消或确认，用 autofocus 指定合理的初始控件。触发按钮可能在确认后移除时，给 dialog 补 `data-fd-return-focus="后备元素 ID"`。接入业务时，根据 `dialog.returnValue` 判断确认结果。保存、撤销和错误处理使用项目状态逻辑。

### 保存反馈

| 场景 | 放置 |
| --- | --- |
| 单个设置自动保存 | 用行内状态显示保存中或错误。更新频繁时可把成功状态合并到组级提示 |
| 整页自动保存 | 在用户能找到的固定区域显示保存状态，失败时保留可操作的重试入口 |
| 跨页面动作完成或提供短时撤销 | 可用 toast。失败原因和恢复路径同时留在相关页面或持久区域 |
| 用户需要就地改正字段 | 在字段附近显示原因，并关联到字段。多个错误需要导航时补表单级摘要 |

用事先存在的 `role="status"` 区域播报关键状态，更新文本即可；`.fd-status` 预留了一行高度，出现文字时页面不跳动。连续编辑时合并重复成功消息，错误保留到已解决或用户可主动处理。可见反馈和播报聚焦同一个结果。
