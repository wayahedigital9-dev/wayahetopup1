#!/usr/bin/env python3
with open('src/index.ts', 'r') as f:
    lines = f.readlines()

# handleQiospayVaCallback (line 1331, 0-indexed: 1330)
start = 1330
brace_count = 0
for i in range(start, len(lines)):
    brace_count += lines[i].count('{') - lines[i].count('}')
    if brace_count == 0 and '{' in ''.join(lines[start:i+1]):
        print(f"handleQiospayVaCallback: line {start+1} sampai {i+1}")
        # Hapus
        del lines[start:i+1]
        break

# handleQiospayCallback (sekarang shifted)
for i, line in enumerate(lines):
    if 'const handleQiospayCallback' in line:
        start = i
        break

brace_count = 0
for i in range(start, len(lines)):
    brace_count += lines[i].count('{') - lines[i].count('}')
    if brace_count == 0 and '{' in ''.join(lines[start:i+1]):
        print(f"handleQiospayCallback: line {start+1} sampai {i+1}")
        del lines[start:i+1]
        break

with open('src/index.ts', 'w') as f:
    f.writelines(lines)

print("Fungsi dihapus")
