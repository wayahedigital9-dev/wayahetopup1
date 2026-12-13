#!/usr/bin/env python3
with open('src/index.ts', 'r') as f:
    content = f.read()

lines = content.split('\n')

# Find and fix structural issues around line 2570-2600
# The issue is orphaned "} else {" blocks

new_lines = []
i = 0
while i < len(lines):
    line = lines[i]
    
    # Hapus "} else {" yang mengikuti langsung setelah "}" tanpa if sebelumnya
    if line.strip() == '} else {' and i > 0:
        prev = lines[i-1].strip()
        prev2 = lines[i-2].strip() if i > 1 else ''
        
        # Jika previous line adalah closing brace tanpa if, hapus else ini
        if prev == '}' and 'if (' not in prev2 and 'if (' not in lines[i-3].strip() if i > 2 else '':
            # Skip this line and the next line (which should be closing brace for else)
            i += 2  # Skip "} else {" and the closing "}"
            continue
    
    new_lines.append(line)
    i += 1

content = '\n'.join(new_lines)

# Hapus orphaned closing braces yang tidak punya opening counterpart
# Carilah pola: baris dengan hanya "}" diikuti oleh baris lain yang bermasalah
lines = content.split('\n')
new_lines = []
i = 0
while i < len(lines):
    line = lines[i]
    stripped = line.strip()
    
    # Jika ada "}" diikuti "} catch", kemungkinan ada try yang hilang
    if stripped == '}' and i + 1 < len(lines) and lines[i+1].strip().startswith('} catch'):
        # Cek 5 baris sebelumnya ada try atau tidak
        has_try = False
        for j in range(max(0, i-5), i):
            if 'try {' in lines[j] or 'try{' in lines[j]:
                has_try = True
                break
        
        if not has_try:
            # Hapus "}" ini
            i += 1
            continue
    
    new_lines.append(line)
    i += 1

content = '\n'.join(new_lines)

# Bersihkan extra blank lines
lines = content.split('\n')
final_lines = []
prev_empty = False
for line in lines:
    is_empty = line.strip() == ''
    if is_empty and prev_empty:
        continue
    prev_empty = is_empty
    final_lines.append(line)

content = '\n'.join(final_lines)

with open('src/index.ts', 'w') as f:
    f.write(content)

print("✅ Struktur diperbaiki")
