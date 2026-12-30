---
type: regex
pattern: '#(?:7c3aed|ec4899|f5f3ff|312e81|ddd6fe|fce7f3|db2777)|124,\s*58,\s*237'
flags: i
match: not_contains
target: { source: file, path: index.html }
weight: 3
---
