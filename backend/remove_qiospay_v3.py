#!/usr/bin/env python3
"""
Hapus QIOSPAY references dari index.ts
Focus: API responses, endpoints, env update
"""
import re

with open('src/index.ts', 'r') as f:
    content = f.read()

lines = content.split('\n')
new_lines = []
in_skip = False
skip_count = 0

for line in lines:
    # === Skip semua baris dengan QIOSPAY_CONFIG ===
    if 'QIOSPAY_CONFIG' in line:
        continue
    
    # === Skip section QIOSPAY CALLBACK RECEIVER (line 1277) ===
    if '// 5e. QIOSPAY CALLBACK RECEIVER' in line:
        in_skip = True
        continue
    
    if in_skip:
        # Cek apakah sampai ke section berikutnya
        if '// ── Callback Virtual Account Qiospay' in line or '// GET /api/payment/methods' in line:
            in_skip = False
            new_lines.append(line)
        continue
    
    # === Skip webhook endpoints Qiospay ===
    if '/webhook/qiospay' in line and ('app.get' in line or 'app.post' in line):
        continue
    
    # === Skip fungsi handleQiospayCallback ===
    if 'function handleQiospayCallback' in line or 'const handleQiospayCallback' in line:
        in_skip = True
        continue
    
    if in_skip and '}' in line:
        in_skip = False
        continue
    
    if in_skip:
        continue
    
    # === Skip section "Callback Virtual Account Qiospay" ===
    if '// ── Callback Virtual Account Qiospay' in line:
        in_skip = True
        continue
    
    if in_skip and '// ──' in line and 'Callback Virtual' not in line:
        in_skip = False
        new_lines.append(line)
        continue
    
    if in_skip:
        continue
    
    # === Skip env update code untuk QIOSPAY ===
    if any(x in line for x in [
        'QIOSPAY_MERCHANT_CODE=', 'QIOSPAY_API_KEY=', 'QIOSPAY_SECRET_KEY=',
        'QIOSPAY_NMID=', 'QIOSPAY_QRIS_STRING='
    ]):
        continue
    
    # === Skip reference settings.qiospay* ===
    if 'settings.qiospay' in line:
        continue
    
    # === Skip diagnosticCode QIOSPAY ===
    if 'diagnosticCode: \'QIOSPAY' in line or 'diagnosticCode: "QIOSPAY' in line:
        continue
    
    # === Perbaiki migration note ===
    if 'pastikan gateway = QIOSPAY' in line:
        line = line.replace('QIOSPAY', 'KLIKQRIS')
    if "paymentGatewayProvider = 'QIOSPAY'" in line:
        line = line.replace("'QIOSPAY'", "'KLIKQRIS'")
    if 'diatur ke QIOSPAY' in line:
        line = line.replace('QIOSPAY', 'KLIKQRIS')
    
    new_lines.append(line)

with open('src/index.ts', 'w') as f:
    f.write('\n'.join(new_lines))

print(f"✅ Selesai")
print(f"   QIOSPAY: {''.join(new_lines).count('QIOSPAY')}")
print(f"   qiospay: {''.join(new_lines).count('qiospay')}")
