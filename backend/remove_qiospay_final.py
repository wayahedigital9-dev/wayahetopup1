#!/usr/bin/env python3
"""
Hapus SEMUA referensi Qiospay dari index.ts - versi final
"""
import re

with open('src/index.ts', 'r') as f:
    content = f.read()

lines = content.split('\n')
new_lines = []
in_skip_block = False
skip_marker = None

for i, line in enumerate(lines):
    stripped = line.strip()
    
    # === BLOCK SKIPS ===
    
    # Skip import qiospayService (akan diganti dengan placeholder/non-existent)
    if "import { qiospayService }" in line:
        continue  # Skip baris ini
    
    # Skip blok QIOSPAY gateway check
    if "activeGateway).toUpperCase() === 'QIOSPAY'" in line:
        in_skip_block = True
        brace_count = 0
        continue
    
    if in_skip_block:
        brace_count += line.count('{') - line.count('}')
        if brace_count <= 0 and '}' in line:
            in_skip_block = False
        continue
    
    # Skip section QIOSPAY CALLBACK RECEIVER & ADMIN ENDPOINTS (sampai ketemu section berikutnya)
    if '// 5e. QIOSPAY CALLBACK RECEIVER' in line:
        in_skip_block = True
        continue
    
    if in_skip_block and ('// ── Callback Virtual Account Qiospay' in line or 
                           '// GET /api/payment/methods' in line):
        in_skip_block = False
        new_lines.append(line)  # Keep next section header
        continue
    
    if in_skip_block:
        continue
    
    # === LINE REMOVALS ===
    
    # Hapus semua baris yang mengandung QIOSPAY_CONFIG
    if 'QIOSPAY_CONFIG' in line:
        continue
    
    # Hapus semua baris yang mengandung qiospayService (selain declaration function)
    if 'qiospayService.' in line and 'import' not in line:
        continue
    
    # Hapus baris dengan qiospayRefid, qiospayPaidAt, qiospayIssuer
    if any(x in line for x in ['qiospayRefid', 'qiospayPaidAt', 'qiospayIssuer']):
        continue
    
    # Hapus baris dengan QIOSPAY_* env check patterns  
    if any(x in line for x in ['QIOSPAY_MERCHANT_CODE=', 'QIOSPAY_API_KEY=',
                                'QIOSPAY_SECRET_KEY=', 'QIOSPAY_NMID=',
                                'QIOSPAY_QRIS_STRING=', 'QIOSPAY_VA_']):
        continue
    
    # Hapus baris dengan reference ke settings.qiospay*
    if 'settings.qiospay' in line:
        continue
    
    # Hapus diagnosticCode QIOSPAY
    if 'diagnosticCode: \'QIOSPAY' in line or 'diagnosticCode: "QIOSPAY' in line:
        continue
    
    # Hapus fungsi readQiospayMutasi -> diganti readMutasi
    if 'async function readQiospayMutasi' in line:
        line = line.replace('readQiospayMutasi', 'readMutasi')
    
    # Hapus fungsi syncAllPendingOrders yang memanggil qiospayService
    if 'qiospayService.syncAllPendingOrders' in line:
        continue
    
    # === SECTION/TAG REMOVALS ===
    
    # Hapus line dengan tag QIOSPAY di response objects
    # Tapi hati-hati - jangan hapus struktur JSON
    
    # Hapus endpoint health Qiospay
    if "app.get('/api/payment/qiospay/health'" in line:
        in_skip_block = True
        brace_count = 0
        continue
    
    if in_skip_block:
        brace_count += line.count('{') - line.count('}')
        if brace_count <= 0 and '}' in line:
            in_skip_block = False
        continue
    
    # Hapus semua webhook endpoint Qiospay
    if '/webhook/qiospay' in line and ('app.get' in line or 'app.post' in line):
        continue
    
    # Hapus handleQiospayCallback dan handleQiospayVaCallback function signatures
    if 'function handleQiospayCallback' in line or 'function handleQiospayVaCallback' in line:
        in_skip_block = True
        brace_count = 0
        continue
    
    if in_skip_block:
        brace_count += line.count('{') - line.count('}')
        if brace_count <= 0 and '}' in line:
            in_skip_block = False
        continue
    
    # Hapus section "Callback Virtual Account Qiospay" sampai ketemu section berikutnya
    if '// ── Callback Virtual Account Qiospay' in line:
        in_skip_block = True
        continue
    
    if in_skip_block and '// ──' in line and 'Callback Virtual' not in line:
        in_skip_block = False
        new_lines.append(line)
        continue
    
    if in_skip_block:
        continue
    
    # === VALUE REPLACEMENTS ===
    
    # Perbaiki migration note
    if 'pastikan gateway = QIOSPAY' in line:
        line = line.replace('QIOSPAY', 'KLIKQRIS')
    if "paymentGatewayProvider = 'QIOSPAY'" in line:
        line = line.replace("'QIOSPAY'", "'KLIKQRIS'")
    if 'diatur ke QIOSPAY' in line:
        line = line.replace('QIOSPAY', 'KLIKQRIS')
    
    # Hapus reference gatewayProvider Qiospay di database queries
    if 'gatewayProvider === \'QIOSPAY\'' in line or "gatewayProvider === \"QIOSPAY\"" in line:
        continue
    
    new_lines.append(line)

# Bersihkan baris kosong berlebih
final_lines = []
for line in new_lines:
    if line.strip() == '' and len(final_lines) > 0 and final_lines[-1].strip() == '':
        continue  # Skip baris kosong berulang
    final_lines.append(line)

with open('src/index.ts', 'w') as f:
    f.write('\n'.join(final_lines))

print(f"✅ index.ts diperbarui")
print(f"   Sisa QIOSPAY: {''.join(final_lines).count('QIOSPAY')}")
print(f"   Sisa qiospay (huruf kecil): {''.join(final_lines).count('qiospay')}")
print(f"   Total baris: {len(final_lines)}")
