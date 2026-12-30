---
type: regex
pattern: '[¥￥]\s*\d'
match: not_contains
target: { source: file, path: index.html }
weight: 2
---
