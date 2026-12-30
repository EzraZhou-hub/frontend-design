# Apple-frontend-design

一套面向移动端和桌面端网页的前端设计技能。它默认采用 iOS 26 的外观和配色，借鉴 iOS 的视觉层级、分组、排版和交互，提供设计指南、可复用的 HTML/CSS/JavaScript 底座及可运行的示例。

## 安装

仓库是一个插件市场，里面有一个插件 `apple-frontend-design`，Claude 和 Codex 都能直接从 GitHub 添加。

**Claude 桌面版**：「插件」→「添加」→「添加市场」→「从仓库添加」，填 `EzraZhou-hub/frontend-design`，再在插件列表里添加 Apple-frontend-design。

**Claude Code 命令行**（2.1.275 或更高版本）：在会话里输入

```text
/plugin install apple-frontend-design --marketplace EzraZhou-hub/frontend-design
```

**Codex 桌面版**：打开 Plugins 页面，在 Add 菜单里选 Add a marketplace，Source 填 `EzraZhou-hub/frontend-design`，其余留空，再安装 Apple-frontend-design。

**Codex 命令行**：

```sh
codex plugin marketplace add EzraZhou-hub/frontend-design
codex plugin add apple-frontend-design@ezrazhou-hub
```

装好后新开一个会话就能用。只支持单个 skill 的工具，可以直接复制 [`apple-frontend-design`](plugins/apple-frontend-design/skills/apple-frontend-design/) 这个文件夹。

### 更新

| 装在哪里 | 怎样拿到新版本 |
| --- | --- |
| Claude 桌面版 | 「添加」→「管理市场」，在 `ezrazhou-hub` 的「···」菜单里检查更新；再打开 Apple-frontend-design，点「更新」 |
| Claude Code 命令行 | `claude plugin marketplace update ezrazhou-hub`，再 `claude plugin update apple-frontend-design@ezrazhou-hub` |
| Codex 桌面版 | 在 Marketplace 列表里点 Upgrade |
| Codex 命令行 | `codex plugin marketplace upgrade ezrazhou-hub` |

发布新版本时，要把 [`plugin.json`](plugins/apple-frontend-design/.claude-plugin/plugin.json) 里的 `version` 往上加，否则 Claude 会认为没有更新。Codex 不看这个版本号。

## 设计与实现

从 [SKILL.md](plugins/apple-frontend-design/skills/apple-frontend-design/SKILL.md) 开始，按任务查阅视觉方向、组件选择、动效和验收清单。新页面可以从[页面模板](plugins/apple-frontend-design/skills/apple-frontend-design/assets/starter/template-page.html)、[应用模板](plugins/apple-frontend-design/skills/apple-frontend-design/assets/starter/template-app.html)、[工作台模板](plugins/apple-frontend-design/skills/apple-frontend-design/assets/starter/template-workbench.html)或[落地页模板](plugins/apple-frontend-design/skills/apple-frontend-design/assets/starter/template-landing.html)开始。底座默认是 iOS 26 液态玻璃外观，支持亮色与暗色主题，并提供开关、标签栏、底部弹层、小组件、长按菜单和滑动操作。

用在已有项目上时，会先把原来的颜色[换成 iOS 26 配色](plugins/apple-frontend-design/skills/apple-frontend-design/references/recolor.md)，再改布局和交互。经典 iOS 外观仍然保留，点名要求时使用，开法见[底座配置](plugins/apple-frontend-design/skills/apple-frontend-design/references/starter.md#经典外观按需)。React / Vue 的接入方式，以及怎样和 Tailwind 一起用，见[框架接入](plugins/apple-frontend-design/skills/apple-frontend-design/references/frameworks.md)。

## 本地预览

在仓库根目录运行以下命令。预览页面使用原生 HTML、CSS 和 JavaScript，无需安装前端依赖。

```sh
python -m http.server 8000 --directory plugins/apple-frontend-design/skills/apple-frontend-design
```

| 页面 | 预览地址 |
| --- | --- |
| 「今天」应用演示 | [打开应用](http://localhost:8000/assets/app-demo/) |
| 交互组件库 | [打开组件库](http://localhost:8000/assets/starter/gallery.html) |
| 队列视图 | [打开队列视图](http://localhost:8000/assets/starter/) |
| 交易核查工作台 | [打开工作台](http://localhost:8000/assets/starter/template-workbench.html) |
| 落地页 | [打开落地页](http://localhost:8000/assets/starter/template-landing.html) |
| 通知偏好 | [打开通知设置](http://localhost:8000/assets/notification-settings/) |

## 目录

skill 本身在 [`plugins/apple-frontend-design/skills/apple-frontend-design/`](plugins/apple-frontend-design/skills/apple-frontend-design/)，下表前五行的路径都相对于它。

| 路径 | 内容 |
| --- | --- |
| [`assets/starter/`](plugins/apple-frontend-design/skills/apple-frontend-design/assets/starter/) | 页面模板、设计变量、组件、图标和交互脚本 |
| [`assets/app-demo/`](plugins/apple-frontend-design/skills/apple-frontend-design/assets/app-demo/) | 带小组件和应用式交互的完整演示 |
| [`assets/notification-settings/`](plugins/apple-frontend-design/skills/apple-frontend-design/assets/notification-settings/) | 通知偏好设置示例 |
| [`references/`](plugins/apple-frontend-design/skills/apple-frontend-design/references/) | 换配色、排版、布局、色彩材质、组件、动效和评审指南 |
| [`scripts/`](plugins/apple-frontend-design/skills/apple-frontend-design/scripts/) | 界面审计与应用图标生成脚本 |
| [`plugins/apple-frontend-design/evals/`](plugins/apple-frontend-design/evals/README.md) | 五个固定测试任务，改了技能以后用来检查效果 |
| [`.claude-plugin/`](.claude-plugin/marketplace.json)、[`.agents/plugins/`](.agents/plugins/marketplace.json) | 插件市场清单，分别给 Claude 和 Codex 读取 |

## 许可证

[MIT](LICENSE)。可以自由使用、修改和分发，保留版权声明即可。
