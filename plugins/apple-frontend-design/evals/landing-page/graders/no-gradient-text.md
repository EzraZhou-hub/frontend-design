---
type: regex
pattern: 'background-clip:\s*text'
match: not_contains
target: { source: file, path: index.html }
---
