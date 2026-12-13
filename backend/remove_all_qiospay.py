#!/usr/bin/env python3
"""
Hapus semua QIOSPAY dari index.ts - versi bersih
Gunakan setelah restore dari git
"""
import re

with open('src/index.ts', 'r') as f:
    content = f.read()

lines = content.split('\n')
new_lines = []
skip_mode = None
brace_count = 0

for i, line in enumerate(lines):
    # === 1. Hapus import QIOSPAY_CONFIG (sudah dihapus via patch, skip jika ada) ===
    if 'QIOSPAY_CONFIG,' in line and 'import' not in line:
        continue
    
    # === 2. Skip semua baris dengan QIOSPAY_CONFIG ===
    if 'QIOSPAY_CONFIG' in line:
        continue
    
    # === 3. Skip blok if QIOSPAY gateway check (sudah dihapus via patch) ===
    if "activeGateway).toUpperCase() === 'QIOSPAY'" in line:
        skip_mode = 'gateway_block'
        brace_count = 0
        continue
    
    if skip_mode == 'gateway_block':
        brace_count += line.count('{') - line.count('}')
        if brace_count <= 0 and '}' in line:
            skip_mode = None
        continue
    
    # === 4. Skip section QIOSPAY CALLBACK RECEIVER ===
    if '// 5e. QIOSPAY CALLBACK RECEIVER' in line:
        skip_mode = 'callback_section'
        continue
    
    if skip_mode == 'callback_section':
        # Cek apakah sudah sampai ke section berikutnya
        if '// ── Callback Virtual Account Qiospay' in line or '// GET /api/payment/methods' in line:
            skip_mode = None
            new_lines.append(line)
        continue
    
    # === 5. Hapus semua baris dengan qiospayService (karena file sudah dihapus) ===
    if 'qiospayService' in line:
        continue
    
    # === 6. Hapus endpoint Qiospay health ===
    if "app.get('/api/payment/qiospay/health'" in line:
        skip_mode = 'health_endpoint'
        brace_count = 0
        continue
    
    if skip_mode == 'health_endpoint':
        brace_count += line.count('{') - line.count('}')
        if brace_count <= 0 and '}' in line:
            skip_mode = None
        continue
    
    # === 7. Hapus semua webhook endpoint Qiospay ===
    if '/webhook/qiospay' in line and ('app.get' in line or 'app.post' in line):
        continue
    
    # === 8. Hapus fungsi handleQiospayCallback ===
    if 'function handleQiospayCallback' in line or 'const handleQiospayCallback' in line or 'async function handleQiospayCallback' in line:
        skip_mode = 'callback_func'
        brace_count = 0
        continue
    
    if skip_mode == 'callback_func':
        brace_count += line.count('{') - line.count('}')
        if brace_count <= 0 and '}' in line:
            skip_mode = None
        continue
    
    # === 9. Hapus section "Callback Virtual Account Qiospay" ===
    if '// ── Callback Virtual Account Qiospay' in line:
        skip_mode = 'va_callback_section'
        continue
    
    if skip_mode == 'va_callback_section':
        if '// ──' in line and 'Callback Virtual' not in line:
            skip_mode = None
            new_lines.append(line)
        continue
    
    # === 10. Hapus response objects dengan property qiospay ===
    if re.match(r'\s*qiospay:\s*\{', line):
        skip_mode = 'response_object'
        brace_count = 0
        continue
    
    if skip_mode == 'response_object':
        brace_count += line.count('{') - line.count('}')
        if brace_count <= 0 and '}' in line:
            skip_mode = None
        continue
    
    # === 11. Hapus reference ke order.qiospayRefid ===
    if 'qiospayRefid' in line:
        continue
    
    # === 12. Hapus property qiospayPaidAt, qiospayIssuer ===
    if 'qiospayPaidAt' in line or 'qiospayIssuer' in line:
        continue
    
    # === 13. Hapus env update code untuk QIOSPAY ===
    if any(x in line for x in [
        'QIOSPAY_MERCHANT_CODE=', 'QIOSPAY_API_KEY=', 'QIOSPAY_SECRET_KEY=',
        'QIOSPAY_NMID=', 'QIOSPAY_QRIS_STRING=', 'QIOSPAY_VA_ENABLED=',
        'QIOSPAY_VA_CALLBACK_URL=', 'QIOSPAY_VA_BANKS=', 'QIOSPAY_USERNAME=',
        'QIOSPAY_H2H_USERNAME=', 'QIOSPAY_H2H_PIN=', 'QIOSPAY_LOCAL_DYNAMIC=',
        'QIOSPAY_MERCHANT_KEY='
    ]):
        continue
    
    # === 14. Hapus reference settings.qiospay* ===
    if 'settings.qiospay' in line:
        continue
    
    # === 15. Hapus diagnosticCode QIOSPAY ===
    if 'diagnosticCode: \'QIOSPAY' in line or 'diagnosticCode: "QIOSPAY' in line:
        continue
    
    # === 16. Hapus fungsi yang pakai readQiospayMutasi (rename) ===
    if 'readQiospayMutasi' in line:
        line = line.replace('readQiospayMutasi', 'readMutasi')
    
    # === 17. Perbaiki migration note ===
    if 'pastikan gateway = QIOSPAY' in line:
        line = line.replace('QIOSPAY', 'KLIKQRIS')
    if "paymentGatewayProvider = 'QIOSPAY'" in line:
        line = line.replace("'QIOSPAY'", "'KLIKQRIS'")
    if 'diatur ke QIOSPAY' in line:
        line = line.replace('QIOSPAY', 'KLIKQRIS')
    
    # === 18. Hapus comment QIOSPAY ===
    if '// 5e. QIOSPAY' in line or '// Migrasi sekali jalan: bersihkan key pakasir* dan pastikan gateway = QIOSPAY' in line:
        continue
    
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

print(f"✅ Berhasil")
print(f"   Sisa QIOSPAY: {''.join(final_lines).count('QIOSPAY')}")
print(f"   Sisa qiospay: {''.join(final_lines).count('qiospay')}")
print(f"   Total baris: {len(final_lines)}")
