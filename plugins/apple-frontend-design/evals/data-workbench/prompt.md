---
description: 从零做一个数据核对工作台
tags: [new, workbench]
max_turns: 50
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

做一个退款审核后台：左边是分类，中间是退款单列表，能按金额和申请时间排序、能勾选多条一起通过，点一行在右边看明细。先编 8 条数据。主要在电脑上用，偶尔用手机看。

样式和脚本我稍后会把技能自带的 starter 文件整份复制到 fd/ 目录，你按 fd/tokens.css 这样的路径直接引用就行，不用再写一遍。你只写一个 index.html。
