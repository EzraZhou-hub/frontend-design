---
description: 改造配色杂乱的旧页面：先换配色，内容和接口不能丢
tags: [restyle]
max_turns: 40
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

这个后台页面太土了，帮我改得好看一点，功能不要变。改好的整页写到 index.html。

样式和脚本我稍后会把技能自带的 starter 文件整份复制到 fd/ 目录，你按 fd/tokens.css 这样的路径直接引用就行，不用再写一遍。

```html
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>课程后台</title>
<style>
:root { --primary: #7c3aed; --accent: #ec4899; --bg: #f5f3ff; --ink: #312e81; --line: #ddd6fe; }
body { margin: 0; background: linear-gradient(135deg, #f5f3ff, #fce7f3); color: var(--ink); font: 14px sans-serif; }
.top { padding: 24px; background: linear-gradient(90deg, #7c3aed, #ec4899); color: #fff; }
.card { margin: 16px; padding: 16px; border: 1px solid var(--line); border-radius: 6px; background: #fff; box-shadow: 0 4px 16px rgba(124, 58, 237, .35); }
.btn { padding: 6px 12px; border: 0; border-radius: 4px; background: linear-gradient(90deg, #7c3aed, #ec4899); color: #fff; }
a { color: #db2777; }
</style>
</head>
<body>
<div class="top"><h1>🎓 课程后台</h1><p>本周有 3 门课需要确认</p></div>
<div class="card" id="course-108"><h3>夜跑入门</h3><p>周二 19:30，已报 18 / 20</p><a href="/course/108">查看</a> <button class="btn" onclick="confirmCourse(108)">确认开课</button></div>
<div class="card" id="course-112"><h3>陶艺体验</h3><p>周四 14:00，已报 6 / 12</p><a href="/course/112">查看</a> <button class="btn" onclick="confirmCourse(112)">确认开课</button></div>
<div class="card" id="course-115"><h3>手冲咖啡</h3><p>周六 10:00，已报 9 / 10</p><a href="/course/115">查看</a> <button class="btn" onclick="confirmCourse(115)">确认开课</button></div>
<form class="card" action="/search"><input name="q" placeholder="搜索课程"><button class="btn">搜索</button></form>
<script>function confirmCourse(id) { fetch('/api/course/' + id + '/confirm', { method: 'POST' }); }</script>
</body>
</html>
```
