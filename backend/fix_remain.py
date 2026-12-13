#!/usr/bin/env python3
"""
Perbaiki baris yang rusak di index.ts
"""
import re

with open('src/index.ts', 'r') as f:
    content = f.read()

lines = content.split('\n')
new_lines = []

for i, line in enumerate(lines):
    new_line = line
    
    # Hapus baris yang mengandung "await order.id," atau pola serupa yang rusak
    if re.match(r'\s*(const|let|var)\s+\w+\s*=\s*await\s+\w+\.', new_line) and ')' in new_line and '(' not in new_line:
        continue
    
    # Hapus baris yang hanya mengandung "await ..., ...);"
    if re.match(r'\s+await\s+\w+[^;]*,\s*\w+[^;]*\);', new_line) and '(' not in new_line:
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
