#!/usr/bin/env python3
"""
Fix struktur try/catch yang rusak di index.ts
"""
with open('src/index.ts', 'r') as f:
    content = f.read()

lines = content.split('\n')

# Cari dan perbaiki area yang rusak
# Line 2730 area: tambah try sebelum catch
for i in range(len(lines)):
    line = lines[i]
    
    # Cek pola: } catch (e: any) { tanpa try sebelumnya
    if line.strip().startswith('} catch (e: any) {') or line.strip().startswith('} catch (error: any) {'):
        # Cek 5 baris sebelumnya ada try atau tidak
        has_try = False
        for j in range(max(0, i-5), i):
            if '{' in lines[j] and 'try' in lines[j].lower():
                has_try = True
                break
        
        if not has_try:
            # Tambah try sebelum baris ini
            indent = len(line) - len(line.lstrip())
            lines.insert(i, ' ' * indent + 'try {')
            print(f"   ✅ Tambah try di line {i+1}")
            break

with open('src/index.ts', 'w') as f:
    f.write('\n'.join(lines))

print("✅ Struktur diperbaiki")
