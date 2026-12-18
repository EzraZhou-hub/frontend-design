# 前端界面设计

一套面向移动端和桌面端网页的前端设计技能。它借鉴 iOS 的视觉层级、分组、排版和交互，提供设计指南、可复用的 HTML/CSS/JavaScript 底座及可运行的示例。

## 设计与实现

从 [SKILL.md](SKILL.md) 开始，按任务查阅视觉方向、组件选择、动效和验收清单。新页面可以从[页面模板](assets/starter/template-page.html)或[应用模板](assets/starter/template-app.html)开始。底座支持亮色与暗色主题，并提供开关、标签栏、底部弹层、小组件、长按菜单和滑动操作。液态玻璃外观和 React / Vue 接入方式分别见[底座配置](references/starter.md)与[框架接入](references/frameworks.md)。

## 本地预览

在仓库根目录运行以下命令。预览页面使用原生 HTML、CSS 和 JavaScript，无需安装前端依赖。

```sh
python -m http.server 8000
```

| 页面 | 预览地址 |
| --- | --- |
| 「今天」应用演示 | [打开应用](http://localhost:8000/assets/app-demo/) |
| 交互组件库 | [打开组件库](http://localhost:8000/assets/starter/gallery.html) |
| 队列视图 | [打开队列视图](http://localhost:8000/assets/starter/) |
| 通知偏好 | [打开通知设置](http://localhost:8000/assets/notification-settings/) |

## 目录

| 路径 | 内容 |
| --- | --- |
| [`assets/starter/`](assets/starter/) | 页面模板、设计变量、组件、图标和交互脚本 |
| [`assets/app-demo/`](assets/app-demo/) | 带小组件和应用式交互的完整演示 |
| [`assets/notification-settings/`](assets/notification-settings/) | 通知偏好设置示例 |
| [`references/`](references/) | 排版、布局、色彩材质、组件、动效和评审指南 |
| [`scripts/`](scripts/) | 界面审计与应用图标生成脚本 |
