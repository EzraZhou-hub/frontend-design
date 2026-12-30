---
type: regex
pattern: '[\u{1F300}-\u{1FAFF}]'
flags: u
match: not_contains
target: { source: file, path: index.html }
---
