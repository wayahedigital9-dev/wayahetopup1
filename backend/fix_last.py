#!/usr/bin/env python3
"""Hapus 2 sisa"""
with open('src/index.ts', 'r') as f:
    content = f.read()

# Hapus baris yang mengandung kode yang dihapus
lines = content.split('\n')
new_lines = []
for line in lines:
    if '/* qiospayService removed */' in line:
        continue
    new_lines.append(line)

content = '\n'.join(new_lines)

with open('src/index.ts', 'w') as f:
    f.write(content)

print(f"✅ Sisa dihapus")
print(f"   Sisa qiospay: {content.lower().count('qiospay')}")
print(f"   Sisa QIOSPAY: {content.count('QIOSPAY')}")
