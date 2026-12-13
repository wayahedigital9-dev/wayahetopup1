#!/usr/bin/env python3
"""
Bersihkan QIOSPAY dari index.ts secara komprehensif
"""
import re

with open('src/index.ts', 'r') as f:
    content = f.read()

lines = content.split('\n')
new_lines = []

in_skip_block = False
skip_brace_count = 0

for line in lines:
    # Skip jika dalam blok skip
    if in_skip_block:
        skip_brace_count += line.count('{') - line.count('}')
        if skip_brace_count <= 0:
            in_skip_block = False
        continue
    
    # === 1. Skip blok if QIOSPAY gateway check ===
    if "activeGateway).toUpperCase() === 'QIOSPAY'" in line:
        in_skip_block = True
        skip_brace_count = 0
        continue
    
    # === 2. Skip QIOSPAY_CALLBACK_RECEIVER section ===
    if '// 5e. QIOSPAY CALLBACK RECEIVER' in line:
        in_skip_block = True
        continue
    
    # === 3. Skip section "Callback Virtual Account Qiospay" ===
    if '// ── Callback Virtual Account Qiospay' in line:
        in_skip_block = True
        continue
    
    # === 4. Skip endpoint definitions yang mengandung qiospay ===
    if '/qiospay' in line and ('app.get' in line or 'app.post' in line):
        continue
    
    # === 5. Skip fungsi handleQiospayCallback ===
    if 'function handleQiospayCallback' in line or 'const handleQiospayCallback' in line:
        in_skip_block = True
        skip_brace_count = 0
        continue
    
    if 'function handleQiospayVaCallback' in line or 'const handleQiospayVaCallback' in line:
        in_skip_block = True
        skip_brace_count = 0
        continue
    
    # === 6. Skip response objects dengan property qiospay ===
    if re.match(r'\s*qiospay:\s*\{', line):
        in_skip_block = True
        skip_brace_count = 0
        continue
    
    # === 7. Skip baris dengan QIOSPAY_CONFIG.* ===
    if 'QIOSPAY_CONFIG.' in line:
        continue
    
    # === 8. Skip baris dengan settings.qiospay* ===
    if 'settings.qiospay' in line:
        continue
    
    # === 9. Skip baris dengan order.qiospay* ===
    if 'order.qiospay' in line:
        continue
    
    # === 10. Skip reference ke readQiospayMutasi ===
    if 'readQiospayMutasi' in line:
        continue
    
    # === 11. SkipDiagnosticCode QIOSPAY ===
    if "diagnosticCode: 'QIOSPAY" in line or 'diagnosticCode: "QIOSPAY' in line:
        continue
    
    # === 12. Skip env update code untuk QIOSPAY ===
    if any(x in line for x in [
        'settings.qiospayMerchantCode', 'settings.qiospayApiKey',
        'settings.qiospaySecretKey', 'settings.qiospayMerchantName'
    ]):
        continue
    
    # === 13. Replace QIOSPAY dengan KLIKQRIS di migration note ===
    if 'pastikan gateway = QIOSPAY' in line:
        line = line.replace('QIOSPAY', 'KLIKQRIS')
    if "paymentGatewayProvider = 'QIOSPAY'" in line:
        line = line.replace("'QIOSPAY'", "'KLIKQRIS'")
    
    # === 14. Hapus reference ke 'qiospay' di string lain ===
    if "'qiospay" in line or '"qiospay' in line:
        line = line.replace("'qiospay", "'klikqris")
        line = line.replace('"qiospay', '"klikqris')
    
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

print(f"✅ index.ts dibersihkan")
print(f"   Sisa QIOSPAY: {''.join(final_lines).count('QIOSPAY')}")
print(f"   Sisa qiospay: {''.join(final_lines).count('qiospay')}")
