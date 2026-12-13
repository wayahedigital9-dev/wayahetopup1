#!/usr/bin/env python3
"""
Hapus SEMUA sisa qiospay dari index.ts - final cleanup
"""
import re

with open('src/index.ts', 'r') as f:
    content = f.read()

lines = content.split('\n')
new_lines = []
skip_mode = None  # None, 'import_block', 'function_block', 'endpoint_block', 'section_block'
brace_count = 0

for i, line in enumerate(lines):
    stripped = line.strip()
    
    # === Hapus import qiospayService ===
    if 'import { qiospayService }' in line:
        continue  # Skip baris ini
    
    # === Hapus semua fungsi yang pakai qiospayService ===
    if 'qiospayService.' in line and 'import' not in line:
        # Cari function wrapper dan skip seluruh blok
        if 'async function' in line or 'function' in line:
            skip_mode = 'function_block'
            brace_count = 0
            continue
        else:
            continue  # Skip baris pemanggilan
    
    if skip_mode == 'function_block':
        brace_count += line.count('{') - line.count('}')
        if brace_count <= 0 and '}' in line:
            skip_mode = None
        continue
    
    # === Hapus endpoint Qiospay ===
    if '/api/webhook/qiospay' in line or '/api/qiospay/' in line or '/webhook/qiospay' in line:
        if 'app.get' in line or 'app.post' in line:
            skip_mode = 'endpoint_block'
            brace_count = 0
            continue
    
    if skip_mode == 'endpoint_block':
        brace_count += line.count('{') - line.count('}')
        if brace_count <= 0 and '}' in line:
            skip_mode = None
        continue
    
    # === Hapus section "Callback Virtual Account Qiospay" ===
    if '// ── Callback Virtual Account Qiospay' in line:
        skip_mode = 'section_block'
        continue
    
    if skip_mode == 'section_block':
        if '// ──' in line and 'Callback Virtual' not in line:
            skip_mode = None
            new_lines.append(line)
        continue
    
    # === Hapus response objects dengan property qiospay ===
    if 'qiospay: {' in line or 'qiospay:' in line:
        # Skip baris ini dan beberapa baris berikutnya sampai }
        skip_mode = 'response_object'
        brace_count = 0
        continue
    
    if skip_mode == 'response_object':
        brace_count += line.count('{') - line.count('}')
        if brace_count <= 0 and '}' in line:
            skip_mode = None
        continue
    
    # === Hapus reference ke order.qiospayRefid ===
    if 'order.qiospayRefid' in line or 'o.qiospayRefid' in line:
        continue
    
    # === Hapus property qiospayPaidAt, qiospayIssuer ===
    if 'qiospayPaidAt' in line or 'qiospayIssuer' in line:
        continue
    
    # === Hapus gatewayProvider Qiospay check ===
    if "gatewayProvider === 'qiospay'" in line or 'gatewayProvider === "qiospay"' in line:
        continue
    
    # === Hapus readQiospayMutasi function (rename atau hapus) ===
    if 'readQiospayMutasi' in line:
        line = line.replace('readQiospayMutasi', 'readMutasi')
    
    new_lines.append(line)

# Bersihkan baris kosong berlebih
final_lines = []
prev_empty = False
for line in new_lines:
    is_empty = line.strip() == ''
    if is_empty and prev_empty:
        continue
    prev_empty = is_empty
    final_lines.append(line)

with open('src/index.ts', 'w') as f:
    f.write('\n'.join(final_lines))

print(f"✅ Cleanup selesai")
print(f"   Sisa qiospay: {''.join(final_lines).count('qiospay')}")
print(f"   Total baris: {len(final_lines)}")
