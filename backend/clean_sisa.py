#!/usr/bin/env python3
"""
Hapus sisa references Qiospay dari index.ts
"""
import re

with open('src/index.ts', 'r') as f:
    content = f.read()

lines = content.split('\n')
new_lines = []
skip_until = -1

for i, line in enumerate(lines):
    if i < skip_until:
        continue
    
    new_line = line
    
    # HAPUS LINE DENGAN qiospayService.xxx() yang lengkap
    if 'qiospayService.' in line and 'await' in line:
        if re.match(r'\s*(const|let|var)\s+\w+\s*=\s*await\s+qiospayService\.', line):
            continue
    
    # HAPUS RESPONSE OBJECTS
    if re.match(r'\s*qiospay:\s*\{', line):
        brace_count = 0
        skip_until = i
        while skip_until < len(lines):
            brace_count += lines[skip_until].count('{') - lines[skip_until].count('}')
            if brace_count == 0 and '{' in lines[i]:
                break
            skip_until += 1
        continue
    
    # HAPUS COMMENT
    if '// 5e. QIOSPAY CALLBACK RECEIVER' in line:
        continue
    if '// POST /webhook/:secret/qiospay' in line:
        continue
    if 'Migrasi sekali jalan' in line and 'QIOSPAY' in line:
        continue
    if 'console.log' in line and 'QIOSPAY' in line and 'MIGRATION' in line:
        continue
    
    # HAPUS ROUTE
    if '/api/payment/qiospay/health' in line and 'app.get' in line:
        continue
    if '/webhook/:secret/qiospay' in line and 'app.get' in line:
        continue
    if '/webhook/callback_scret/qiospay' in line and 'app.get' in line:
        continue
    if '/webhook/callback_secret/qiospay' in line and 'app.get' in line:
        continue
    if '/webhook/qiospay' in line and 'app.get' in line:
        continue
    if '/api/webhook/:secret/qiospay' in line and 'app.get' in line:
        continue
    if '/api/webhook/callback_scret/qiospay' in line and 'app.get' in line:
        continue
    if '/api/webhook/callback_secret/qiospay' in line and 'app.get' in line:
        continue
    if '/api/qiospay/mutasi/:merchantCode' in line and 'app.get' in line:
        continue
    if '/api/qiospay/sync' in line and 'app.post' in line:
        brace_count = 0
        skip_until = i
        while skip_until < len(lines):
            brace_count += lines[skip_until].count('{') - lines[skip_until].count('}')
            if brace_count == 0 and '{' in lines[i]:
                break
            skip_until += 1
        continue
    
    # REPLACE VALUES
    new_line = new_line.replace('qiospayService.isVaConfigured()', 'false')
    new_line = new_line.replace('qiospayService.listVaBanks()', '[]')
    new_line = new_line.replace('qiospayService.getAdminEvents', '')
    new_line = new_line.replace('qiospayService.getMutasi', '')
    new_line = new_line.replace('qiospayService.syncAllPendingOrders', '')
    new_line = new_line.replace('Qiospay webhook endpoint active', 'webhook endpoint active')
    new_line = new_line.replace('Gunakan endpoint mutasi dengan konfigurasi server.', 'Endpoint tidak tersedia.')
    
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

print(f"QIOSPAY: {content.count('QIOSPAY')}, qiospay: {content.lower().count('qiospay')}")
