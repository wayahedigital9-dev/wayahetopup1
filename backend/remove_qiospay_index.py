#!/usr/bin/env python3
"""
Hapus semua referensi QIOSPAY dari index.ts
"""
import re

with open('src/index.ts', 'r') as f:
    content = f.read()

lines = content.split('\n')
new_lines = []
skip_until = None  # None atau nomor line tujuan

for i, line in enumerate(lines):
    line_num = i + 1  # 1-indexed
    
    # 1. Skip blok QIOSPAY gateway check (sudah dihapus via patch, skip jika ada sisa)
    if "activeGateway).toUpperCase() === 'QIOSPAY'" in line:
        skip_until = line_num + 20  # estimasi blok ~20 baris
        continue
    
    if skip_until and line_num <= skip_until:
        if '}' in line:
            skip_until = None
        continue
    
    # 2. Skip section QIOSPAY CALLBACK RECEIVER & ADMIN ENDPOINTS
    if '// 5e. QIOSPAY CALLBACK RECEIVER' in line:
        # Cari akhir section ini - cari "// ── Callback Virtual Account" berikutnya
        skip_until = line_num + 80
        continue
    
    if skip_until and line_num <= skip_until:
        # Cek apakah sudah sampai ke section berikutnya
        if '// ── Callback Virtual Account Qiospay' in line or '// GET /api/payment/methods' in line:
            skip_until = None
            new_lines.append(line)
        continue
    
    # 3. Hapus baris biasa dengan QIOSPAY_CONFIG (selain import dan yang sudah dihapus)
    if 'QIOSPAY_CONFIG' in line:
        continue
    
    # 4. Hapus baris dengan QIOSPAY_* env vars di env update
    if any(x in line for x in ['QIOSPAY_MERCHANT_CODE=', 'QIOSPAY_API_KEY=', 
                                'QIOSPAY_SECRET_KEY=', 'QIOSPAY_NMID=',
                                'QIOSPAY_QRIS_STRING=', 'QIOSPAY_MERCHANT_KEY=',
                                'QIOSPAY_H2H_USERNAME=', 'QIOSPAY_H2H_PIN=',
                                'QIOSPAY_VA_ENABLED=', 'QIOSPAY_VA_CALLBACK_URL=',
                                'QIOSPAY_VA_BANKS=', 'QIOSPAY_USERNAME=',
                                'QIOSPAY_US_APIKEY=', 'QIOSPAY_LOCAL_DYNAMIC=']):
        continue
    
    # 5. Hapus baris dengan qiospaySecretKey, qiospayNmid, dll
    if any(x in line for x in ['qiospaySecretKey', 'qiospayNmid', 'qiospayMerchantName',
                                'qiospayQrString', 'qiospayMerchantCode', 'qiospayApiKey']):
        continue
    
    # 6. Hapus diagnosticCode QIOSPAY
    if 'diagnosticCode: \'QIOSPAY' in line or 'diagnosticCode: "QIOSPAY' in line:
        continue
    
    # 7. Hapus comment QIOSPAY
    if 'QIOSPAY_H2H_USERNAME' in line or 'QIOSPAY_H2H_PIN' in line:
        if '//' in line:
            continue
    
    # 8. Perbaiki migration note
    if 'pastikan gateway = QIOSPAY' in line:
        line = line.replace('QIOSPAY', 'KLIKQRIS')
    if "paymentGatewayProvider = 'QIOSPAY'" in line:
        line = line.replace("'QIOSPAY'", "'KLIKQRIS'")
    if 'diatur ke QIOSPAY' in line:
        line = line.replace('QIOSPAY', 'KLIKQRIS')
    
    # 9. Hapus expectedToken dengan QIOSPAY_CONFIG
    if 'QIOSPAY_CONFIG.ADMIN_TOKEN' in line:
        continue
    
    # 10. Hapus baris readQiospayMutasi function signature (tetap keep function)
    if 'async function readQiospayMutasi' in line:
        line = line.replace('readQiospayMutasi', 'readMutasi')
    if 'async function syncQiospay' in line or 'syncQiospay' in line and 'function' in line:
        line = line.replace('syncQiospay', 'syncMutasi')
    
    new_lines.append(line)

with open('src/index.ts', 'w') as f:
    f.write('\n'.join(new_lines))

print(f"✅ index.ts diperbarui")
print(f"   Sisa QIOSPAY: {''.join(new_lines).count('QIOSPAY')}")
