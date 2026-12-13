#!/usr/bin/env python3
"""
Perbaiki panggilan fungsi yang rusak di index.ts
"""
import re

with open('src/index.ts', 'r') as f:
    content = f.read()

lines = content.split('\n')
new_lines = []

for i, line in enumerate(lines):
    new_line = line
    
    # Hapus komentar "qiospay removed" yang merusak syntax
    new_line = new_line.replace('// qiospay removed - ', '')
    
    # Hapus baris yang hanya mengandung komentar kosong setelah "qiospay removed"
    if new_line.strip() == '// qiospay removed' or new_line.strip() == '// qiospay removed -':
        continue
    
    new_lines.append(new_line)

# Bersihkan extra blank lines
final_lines = []
prev_empty = False
for line in new_lines:
    is_empty = line.strip() == ''
    if is_empty and prev_empty:
        continue
    prev_empty = is_empty
    final_lines.append(line)

content = '\n'.join(final_lines)

with open('src/index.ts', 'w') as f:
    f.write(content)

print(f"Selesai - QIOSPAY: {content.count('QIOSPAY')}, qiospay: {content.lower().count('qiospay')}")
