#!/usr/bin/env python3
"""
Hapus handler functions Qiospay dari index.ts
"""
with open('src/index.ts', 'r') as f:
    lines = f.readlines()

# Cari dan hapus handleQiospayVaCallback
for i, line in enumerate(lines):
    if 'const handleQiospayVaCallback' in line:
        start = i
        brace_count = 0
        for j in range(i, len(lines)):
            brace_count += lines[j].count('{') - lines[j].count('}')
            if brace_count == 0 and '{' in ''.join(lines[i:j+1]):
                # Hapus dari start sampai j
                del lines[start:j+1]
                print(f"   ✅ handleQiospayVaCallback dihapus (line {start+1} s/d {j+1})")
                break
        break

# Cari dan hapus handleQiospayCallback  
for i, line in enumerate(lines):
    if 'const handleQiospayCallback' in line:
        start = i
        brace_count = 0
        for j in range(i, len(lines)):
            brace_count += lines[j].count('{') - lines[j].count('}')
            if brace_count == 0 and '{' in ''.join(lines[i:j+1]):
                del lines[start:j+1]
                print(f"   ✅ handleQiospayCallback dihapus (line {start+1} s/d {j+1})")
                break
        break

with open('src/index.ts', 'w') as f:
    f.writelines(lines)
