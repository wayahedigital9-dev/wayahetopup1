#!/usr/bin/env python3
"""
Bersihkan QIOSPAY dari index.ts - versi yang mempertahankan struktur kode
"""
import re

with open('src/index.ts', 'r') as f:
    content = f.read()

lines = content.split('\n')
new_lines = []

for line in lines:
    # === SKIP IMPORT LINES ===
    if 'import' in line and ('qiospay' in line.lower() or 'QIOSPAY_CONFIG' in line):
        continue
    
    # === SKIP BARIS DENGAN QIOSPAY_CONFIG.* ===
    if 'QIOSPAY_CONFIG.' in line:
        continue
    if '(QIOSPAY_CONFIG as any).' in line:
        continue
    
    # === SKIP ENDPOINT DEFINITIONS ===
    if re.search(r"app\.(get|post)\([^)]*['\"][^'\"]*qiospay", line):
        continue
    if '/qiospay' in line and ('app.get' in line or 'app.post' in line):
        continue
    
    # === SKIP FUNCTION DEFINITIONS ===
    if 'function handleQiospayCallback' in line:
        continue
    if 'function handleQiospayVaCallback' in line:
        continue
    
    # === SKIP COMMENT ===
    if '// 5e. QIOSPAY CALLBACK RECEIVER' in line:
        continue
    if '// ── Callback Virtual Account Qiospay' in line:
        continue
    if '// POST /webhook/:secret/qiospay' in line:
        continue
    
    # === REPLACE VALUE ===
    # Ganti isQiospayActive() jadi false
    line = line.replace('isQiospayActive()', 'false')
    
    # Ganti qiospayService.* jadi komentar
    line = re.sub(r'qiospayService\.\w+\(', '/* qiospay removed */ (', line)
    
    # Ganti reference order.qiospayRefid
    line = line.replace('order.qiospayRefid', 'order.gatewayRefId')
    line = line.replace('o.qiospayRefid', 'o.gatewayRefId')
    
    # Ganti Qiospay di string error/diagnostic
    line = line.replace('diagnosticCode: \'QIOSPAY', 'diagnosticCode: \'KLIKQRIS')
    line = line.replace('diagnosticCode: "QIOSPAY', 'diagnosticCode: "KLIKQRIS')
    
    # Ganti QIOSPAY di kondisi
    line = line.replace("=== 'QIOSPAY'", "=== 'KLIKQRIS'")
    line = line.replace('=== "QIOSPAY"', '=== "KLIKQRIS"')
    
    # Ganti gateway: 'QIOSPAY'
    line = line.replace("gateway: 'QIOSPAY'", "gateway: 'KLIKQRIS'")
    
    # Ganti settings.qiospay* jadi settings.klikqris* atau hapus
    line = line.replace('settings.qiospayMerchantCode', 'settings.klikqrisMerchantId')
    line = line.replace('settings.qiospayApiKey', 'settings.klikqrisApiKey')
    if 'settings.qiospay' in line:
        continue  # Skip baris dengan settings.qiospay lainnya
    
    # Ganti process.env.QIOSPAY_* jadi process.env.KLIKQRIS_*
    line = line.replace('process.env.QIOSPAY_MERCHANT_CODE', 'process.env.KLIKQRIS_MERCHANT_ID')
    line = line.replace('process.env.QIOSPAY_API_KEY', 'process.env.KLIKQRIS_API_KEY')
    line = line.replace('process.env.QIOSPAY_SECRET_KEY', '')
    line = line.replace('process.env.QIOSPAY_NMID', '')
    line = line.replace('process.env.QIOSPAY_QRIS_STRING', 'process.env.KLIKQRIS_QR_STRING')
    
    # Ganti env update code
    if 'QIOSPAY_MERCHANT_CODE=' in line or 'QIOSPAY_API_KEY=' in line:
        continue
    if 'QIOSPAY_SECRET_KEY=' in line or 'QIOSPAY_NMID=' in line:
        continue
    if 'QIOSPAY_QRIS_STRING=' in line:
        continue
    
    # Ganti NMID reference
    if 'settings.qiospayNmid' in line:
        line = line.replace('settings.qiospayNmid', 'settings.klikqrisNmid')
    
    # Ganti qrString reference  
    if 'settings.qiospayQrString' in line or 'settings.staticQrisString' in line:
        line = line.replace('settings.staticQrisString', 'settings.klikqrisQrString')
        if 'settings.qiospayQrString' in line:
            line = line.replace('settings.qiospayQrString', 'settings.klikqrisQrString')
        if 'qiospayQrString' in line and 'settings.' not in line:
            continue  # Skip jika bukan settings
    
    # Ganti migration note
    if 'QIOSPAY' in line and ('Migrasi' in line or 'migration' in line.lower() or 'migrasi' in line):
        line = line.replace('QIOSPAY', 'KLIKQRIS')
    
    # Ganti log message
    if 'console.log' in line and 'QIOSPAY' in line:
        line = line.replace('QIOSPAY', 'KLIKQRIS')
    
    # Ganti 'qiospay_events' di database
    line = line.replace('qiospay_events', 'gateway_events')
    line = line.replace('qiospayEvent', 'gatewayEvent')
    line = line.replace('qiospayEvents', 'gatewayEvents')
    
    # Ganti CREATE TABLE / ALTER TABLE
    line = line.replace('public.qiospay_events', 'public.gateway_events')
    line = line.replace('idx_qiospay_received', 'idx_gateway_received')
    
    # Ganti ALTER TABLE column names
    line = re.sub(r'ADD COLUMN IF NOT EXISTS "qiospay(\w+)"', r'ADD COLUMN IF NOT EXISTS "\1"', line)
    line = re.sub(r'ADD COLUMN IF NOT EXISTS qiospay_(\w+)', r'ADD COLUMN IF NOT EXISTS \1', line)
    
    # Bersihkan baris yang hanya mengandung QIOSPAY di string
    if "'QIOSPAY'" in line or '"QIOSPAY"' in line:
        line = line.replace("'QIOSPAY'", "'KLIKQRIS'")
        line = line.replace('"QIOSPAY"', '"KLIKQRIS"')
    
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

content = '\n'.join(final_lines)

with open('src/index.ts', 'w') as f:
    f.write(content)

print(f"✅ Selesai")
print(f"   Sisa QIOSPAY: {content.count('QIOSPAY')}")
print(f"   Sisa qiospay: {content.lower().count('qiospay')}")
