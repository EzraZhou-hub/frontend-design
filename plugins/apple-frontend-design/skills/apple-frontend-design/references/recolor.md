# 换配色

项目里已经有界面时，第一处改动是把颜色换成 iOS 26 的，然后才动布局、按钮和交互。层级、材质和状态都以这套颜色为准，先换好，后面少返工。

## 先看属于哪种情况

| 情况 | 做法 |
| --- | --- |
| 任务是改版、美化、加页面或改组件 | 照这一页把颜色全部换掉。原来是什么配色、用户有没有提到颜色，做法都一样 |
| 用户明说要保留品牌色 | 品牌色当唯一的强调色，照[强调色](color-material.md#强调色)的规则写三个值；其余颜色照样换 |
| 用户明说不要动配色 | 跳过这一页，交付时写「按要求保留了原配色」 |
| 用户点名要经典 iOS | 步骤不变，色值取 [tokens.css](../assets/starter/tokens.css) 里「经典外观」那一段；`<html>` 上写 `data-fd-look="classic"`，体检就不按 iOS 26 查颜色 |
| 只评审，不改代码 | 把对照表写成评审的第一条，注明要改哪些文件 |

主题模式照旧：只有浅色的项目用浅色那一列，只有深色的用深色那一列，两种都有就都换。

## 换成这些颜色

| 角色 | 浅色 | 深色 | 用在 |
| --- | --- | --- | --- |
| 画布 | #F2F2F7 | #000000 | 页面底 |
| 表面 | #FFFFFF | #1C1C1E | 卡片、分组、表格、侧栏 |
| 抬升表面 | #FFFFFF | #2C2C2E | 菜单、对话框、弹层里的分组 |
| 灰底 | #E5E5EA | #3A3A3C | 灰色按钮、标签、悬停的行、分段控件的轨道 |
| 分段选中块 | #FFFFFF | #636366 | 放在灰底轨道上，字用正文色 |
| 正文 | #1D1D1F | #F5F5F7 | 标题、正文 |
| 次要文字 | #6E6E73 | #98989F | 说明、时间、占位符；压在灰底上时用 #636366、#AEAEB2 |
| 分隔线 | #D1D1D6 | #3A3A3C | 表格线、必须保留的卡片描边 |
| 输入框描边 | #86868B | #78787D | 靠描边识别的控件，≥3:1 |
| 强调填充 | #1E6EF4 | #1E6EF4 | 主按钮、复选和单选的选中态、进度；上面放白字；悬停、按下各混入 8%、14% 的黑 |
| 强调文字 | #1063E8 | #3C9EFF | 链接、文字按钮、选中的标签页、焦点环 |
| 强调浅底 | #E9F1FE | #213142 | 选中的行和侧栏项、浅染按钮；上面放强调文字 |
| 开关 | 开 #2E9E4F，关 #86868B | 开 #30D158，关 #78787D | 拨动开关 |
| 危险 | 填充 #E9152D，文字 #D40325，浅底 #FDE8EA | 填充 #E9152D，文字 #FF6B65，浅底 #402929 | 删除、错误 |
| 警告 | 填充 #C55300，文字 #B54B00，浅底 #F9EEE6 | 填充 #C55300，文字 #FF9230，浅底 #402F21 | 警告 |
| 成功 | 填充 #008932，文字 #007D2D，浅底 #E6F3EB | 填充 #008932，文字 #30D158，浅底 #1F3927 | 成功 |
| 图表、分类图标 | #0088FF #34C759 #FF8D28 #CB30E0 #00C3D0 #FF2D55 | #0091FF #30D158 #FF9230 #DB34F2 #00D2E0 #FF375F | 只画图形，不当文字；名称和数值直接标在旁边 |

填充上放白字，浅底上放同一角色的文字色。浅底写实色，不写半透明：半透明叠在选中的行上会变暗，文字就不到 4.5:1。

这些值不用凭记忆写：旧版 iOS 的系统蓝、系统红和 iOS 26 的不是同一个数。来源和用法见[色彩与材质](color-material.md)。

## 配比

- 中性色（画布、表面、灰字、黑字）占一屏的九成以上。强调色、状态色和彩色图标底合计不超过一成，数值看 `visual-audit.js` 的 `counts.saturatedAreaPct`（渐变不计入，看截图）。
- 强调色只有一个，只出现在能点的和已选中的地方。
- 红、橙、绿只表达状态。
- 深色页面靠表面逐级变亮分层，底色是黑和中性深灰。

苹果没有公布颜色占比，一成是本技能定的上限。

## 步骤

1. **盘点。** 在浏览器里打开要改的页面，运行 [visual-audit.js](../scripts/visual-audit.js)：`counts.offPalette` 按面积列出旧颜色和它们的位置。再用这两条正则在代码里搜写死的颜色和 Tailwind 色名：

   ```text
   #[0-9a-fA-F]{3,8}\b|\b(rgb|hsl)a?\(|\bokl(ch|ab)\(
   [a-z]-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b
   ```

   画在 canvas 上的图表（ECharts、Chart.js）体检读不到，到图表配置里找颜色数组。
2. **列对照表。** 每个旧颜色照下面的[归类表](#旧颜色归到哪个角色)归到一个角色。同一个旧颜色既当按钮底又当链接时，拆成两行。
3. **改变量。** 变量名不动，只换值，用到它的组件会一起变；[各种项目改哪里](#各种项目改哪里)列出了位置和名字。名字本身就是颜色的变量（`--purple`）改成角色名（`--primary`）再换值。没有变量的项目，先在全局样式里按角色建一组。
4. **换掉写死的颜色。** 改成引用变量。同一个旧颜色在全项目里一起换，新旧两套不要并存。涉及超过 30 个文件时，先换用户点名的页面和共用组件，其余文件列进交付。
5. **调配比。** 对照上一节看截图，把多出来的彩色收回中性色。
6. **复查。** 每种主题各跑一遍体检：`counts.offPalette` 为空，留下的逐条写理由；`issues.lowContrast.count` 为 0。再搜一次代码。

### 旧颜色归到哪个角色

| 旧颜色出现在 | 换成 |
| --- | --- |
| 页面底：米白、浅灰蓝、渐变，以及卡片下面的纯白 | 画布；文章这类单一阅读页可以用纯白 |
| 卡片、面板、表格的底，深蓝或深灰的侧栏和顶栏 | 表面；菜单和对话框用抬升表面。原来压在深色上的浅色字，一起换成正文和次要文字 |
| 标题和正文里的蓝黑、暖黑 | 正文 |
| 说明、时间、占位符的灰 | 次要文字 |
| 主按钮、复选和单选的选中态、进度 | 强调填充 |
| 选中的行、选中的侧栏项 | 强调浅底加强调文字 |
| 拨动开关 | 开关 |
| 链接、文字按钮、选中的标签页 | 强调文字 |
| 渐变按钮 | 主操作用强调填充，其余用灰底 |
| 第二品牌色、彩色卡片底、彩色标题、渐变文字 | 中性色：表面、灰底或正文 |
| 红、橙、绿的提示和状态标签 | 危险、警告、成功的浅底加文字色；要醒目时用填充加白字 |
| 图表系列、分类标签的颜色 | 图表色，按固定顺序取，跟着类别走；标签本身用灰底和正文，前面加一个色点 |
| 彩色阴影、发光 | 黑色、低不透明度的阴影 |

### 各种项目改哪里

| 项目用的 | 位置 | 名字对应的角色 |
| --- | --- | --- |
| shadcn/ui | `globals.css` 的 `:root` 与 `.dark` | 见[下面的例子](#例子shadcnui-与-tailwind)。旧项目的变量存的是 HSL 三元组（`--primary: 221 83% 53%`），新值也换算成三元组 |
| Tailwind | v4 的 `@theme`，v3 的 `theme.extend.colors` | 灰阶（slate、gray、zinc……）直接改值，见例子。彩色类换成 `primary`、`link`、`danger` 这类语义名，不要让名叫 purple 的类显示蓝色 |
| Ant Design 5+ | `ConfigProvider` 的 `theme.token`；深色另写一份并加 `darkAlgorithm` | 画布 `colorBgLayout`；表面 `colorBgContainer`；抬升 `colorBgElevated`；正文 `colorText`；次要 `colorTextSecondary`、`colorTextTertiary`；分隔线 `colorBorderSecondary`；描边 `colorBorder`；强调 `colorPrimary`、`colorInfo`、`colorLink`；浅底 `colorPrimaryBg`；状态 `colorError`、`colorWarning`、`colorSuccess` |
| Element Plus | SCSS 的 `$colors`，或 `:root` 与 `html.dark` 的 `--el-*` | 画布 `--el-bg-color-page`；表面 `--el-bg-color`；抬升 `--el-bg-color-overlay`；文字 `--el-text-color-primary`、`-regular`、`-secondary`；分隔线 `--el-border-color` 及 `-light`、`-lighter`；灰底 `--el-fill-color` 及 `-light`；强调 `--el-color-primary`。直接改 CSS 变量时，`-light-3`、`-5`、`-7`、`-8`、`-9` 和 `-dark-2` 不会跟着变，要一起写：`color-mix(in srgb, #1e6ef4 70%, #fff)`，后四个依次 50%、30%、20%、10%，`-dark-2` 是 80% 混黑；深色主题把 `#fff` 换成 `#1c1c1e` |
| MUI | `createTheme` 的 `palette`，亮暗两套用 `colorSchemes` | 画布 `background.default`；表面 `background.paper`；文字 `text.primary`、`text.secondary`；分隔线 `divider`；强调 `primary.main`；状态 `error.main`、`warning.main`、`success.main` |
| Bootstrap 5.3 | `:root` 与 `[data-bs-theme=dark]` 的 `--bs-*` | 卡片、弹窗、下拉默认跟着 `--bs-body-bg`，所以它写表面色，画布另写在 `body` 的 `background-color`；正文 `--bs-body-color`；次要 `--bs-secondary-color`；灰底 `--bs-secondary-bg`、`--bs-tertiary-bg`；分隔线 `--bs-border-color`；强调 `--bs-primary`、`--bs-link-color`，连同 `-rgb` 结尾的同名变量。`.btn-primary` 这类按钮把颜色写在自己的 `--bs-btn-*` 里，要单独覆盖 |
| Vant 4 | `:root` 与 `.van-theme-dark` 的 `--van-*` | 画布 `--van-background`；表面 `--van-background-2`；文字 `--van-text-color`、`--van-text-color-2`；分隔线 `--van-border-color`；强调 `--van-primary-color`；状态 `--van-danger-color`、`--van-warning-color`、`--van-success-color` |
| 自己写的 CSS | 全局样式的 `:root` | 已有变量只换值，没有就按角色建一组。打算连组件一起换成底座的，引入 `tokens.css`，在 `<html>` 上写 `data-fd-theme`，把项目变量指过去：`--primary: var(--fd-tint)` |

**一个变量既当按钮底又当文字**（Element Plus 的 `--el-color-primary`、MUI 的 `primary.main`、Vant 的 `--van-primary-color`）时，浅色写 #1063E8：配白字 5.3:1，当文字 4.7:1。深色没有一个值能两头兼顾：变量写 #1E6EF4 给按钮底，当文字用的地方另给 #3C9EFF。能自己加变量的项目直接拆成两个，像下面例子里的 `primary` 和 `link`。

### 例子：shadcn/ui 与 Tailwind

```css
/* globals.css —— 名字不动，只换值；--sidebar-* 取和同名角色一样的值 */
:root {
  --background: #f2f2f7;  --foreground: #1d1d1f;
  --card: #ffffff;        --card-foreground: #1d1d1f;
  --popover: #ffffff;     --popover-foreground: #1d1d1f;
  --primary: #1e6ef4;     --primary-foreground: #ffffff;
  --secondary: #e5e5ea;   --secondary-foreground: #1d1d1f;
  --muted: #e5e5ea;       --muted-foreground: #636366;
  --accent: #e5e5ea;      --accent-foreground: #1d1d1f;
  --destructive: #d40325;                       /* 同时当按钮底和错误文字，取文字值 */
  --border: #d1d1d6;      --input: #86868b;     --ring: #1e6ef4;
  --chart-1: #0088ff; --chart-2: #34c759; --chart-3: #ff8d28; --chart-4: #cb30e0; --chart-5: #00c3d0;
  --link: #1063e8;                              /* 新增：组件里的 text-primary 换成 text-link */
}
.dark {
  --background: #000000;  --foreground: #f5f5f7;
  --card: #1c1c1e;        --card-foreground: #f5f5f7;
  --popover: #2c2c2e;     --popover-foreground: #f5f5f7;
  --primary: #1e6ef4;     --primary-foreground: #ffffff;
  --secondary: #3a3a3c;   --secondary-foreground: #f5f5f7;
  --muted: #3a3a3c;       --muted-foreground: #aeaeb2;
  --accent: #3a3a3c;      --accent-foreground: #f5f5f7;
  --destructive: #ff6b65;                       /* 新版组件的红按钮自带 60% 透明，白字仍够清楚 */
  --border: #3a3a3c;      --input: #78787d;     --ring: #3c9eff;
  --chart-1: #0091ff; --chart-2: #30d158; --chart-3: #ff9230; --chart-4: #db34f2; --chart-5: #00d2e0;
  --link: #3c9eff;
}
@theme inline { --color-link: var(--link); }

/* 直接写 bg-gray-50、text-slate-500 这类的项目：用哪一族灰就改哪一族 */
@theme {
  --color-gray-50: #f2f2f7;  --color-gray-100: #ebebf0; --color-gray-200: #e5e5ea; --color-gray-300: #d1d1d6;
  --color-gray-400: #aeaeb2; --color-gray-500: #636366; --color-gray-600: #48484a; --color-gray-700: #3a3a3c;
  --color-gray-800: #2c2c2e; --color-gray-900: #1c1c1e; --color-gray-950: #000000;
}
```

浅色页面的说明文字用 500 以上，400 只给深色页面。深色的页面底用 950，卡片用 900。

## 不换的

- Logo、照片、插画、用户上传的内容、嵌入的第三方页面，以及微信、GitHub 这类第三方登录按钮上的品牌色。
- 颜色本身就是信息的地方：取色器、商品颜色、地图图例。涨跌的方向照旧（原来红涨绿跌就还是红涨绿跌），红和绿换成表里的值。
- 邮件模板、测试快照、构建产物。

用户要保留的品牌色，跑体检前先在页面里设 `window.FD_AUDIT_KEEP = ["#E11D48"]`，它和它的深浅变化就不会再被列出来。

## 交付时附上

```md
**配色对照**

| 原颜色 | 出现在 | 换成 | 角色 |
| --- | --- | --- | --- |
| #7C3AED | 主按钮、选中项 | #1E6EF4 | 强调填充 |
| #7C3AED | 链接 | #1063E8 | 强调文字 |
| #F8FAFC | 页面底 | #F2F2F7 | 画布 |

改动位置：`src/app/globals.css` 的变量；写死的颜色 14 处，在 6 个文件里。
剩余旧颜色：1 种。#07C160，微信登录按钮，第三方品牌色。
体检：浅色、深色 × 375、1280 宽，offPalette 只剩上面这一种，低对比文字 0 处。
```
