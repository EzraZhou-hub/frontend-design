---
type: regex
pattern: '<table[^>]*\bdata-fd-table\b'
target: { source: file, path: index.html }
weight: 2
---
