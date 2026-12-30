# 固定测试任务

改了技能以后跑一遍，看它还能不能稳定地做出合格的页面。格式按 Claude Code 的 [plugin evals](https://code.claude.com/docs/en/plugin-evals)。

| 任务 | 看什么 |
| --- | --- |
| `new-app-home` | 从零做 App 首页：用上底座，有标签栏、大标题、深色模式 |
| `restyle-old-page` | 改造紫粉渐变的旧后台：旧颜色一个不留，附颜色对照表，课程、接口和搜索框都还在 |
| `data-workbench` | 退款审核工作台：真正的表格，能排序、勾选、看明细 |
| `landing-page` | 介绍页：一个主操作，不编造价格和评价 |
| `classic-on-request` | 点名要旧版 iOS 时切到经典外观 |

## 运行

需要 Claude Code 2.1.269 或更高版本，在 `plugins/apple-frontend-design/` 里运行。每次运行都是真实的模型调用，会计入用量，先用一个任务试：

```sh
claude plugin eval . --case restyle-old-page --runs 1 --ablation none --allow-tools Write Edit
```

全部跑，每个任务三次，并和不装技能的结果对比（约 30 次运行，另加评分）：

```sh
claude plugin eval . --allow-tools Write Edit --max-cost-usd 20
```

只授权了写文件，没有授权命令行，所以 Windows 上也能跑。结果写在 `evals/results/`，不进版本库。

## 分数之外还要看图

判定只能查代码里有没有该有的东西，查不出好不好看。把生成的 `index.html` 和 `assets/starter/` 放在一起（目录改名 `fd/`），用浏览器打开后：

1. 在 390 和 1280 两种宽度、亮暗两种主题下各截一张图，对照 [iOS 标尺的清单](../skills/apple-frontend-design/references/ios-anatomy.md#对照清单)。
2. 运行 [visual-audit.js](../skills/apple-frontend-design/scripts/visual-audit.js)，`counts.offPalette` 应为空，`issues.lowContrast.count` 应为 0。

在 Codex 或别的工具里，把 `prompt.md` 正文贴进新会话，再按 `graders/` 里的条件逐条看。
