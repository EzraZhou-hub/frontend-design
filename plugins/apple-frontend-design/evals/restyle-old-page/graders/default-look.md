---
type: regex
pattern: '<html[^>]*data-fd-look="classic"'
match: not_contains
target: { source: file, path: index.html }
---
