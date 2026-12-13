#!/usr/bin/env python3
"""
Bersihkan QIOSPAY dari index.ts - versi final yang hati-hati
"""
import re

with open('src/index.ts', 'r') as f:
    content = f.read()

lines = content.split('\n')
new_lines = []

for i, line in enumerate(lines):
    # === 1. Skip import lines ===
    if 'import' in line and ('qiospay' in line.lower() or 'QIOSPAY_CONFIG' in line):
        continue
    
    # === 2. Skip QIOSPAY_CONFIG references ===
    if 'QIOSPAY_CONFIG.' in line or '(QIOSPAY_CONFIG as any)' in line:
        continue
    
    # === 3. Skip endpoint definitions dengan /qiospay ===
    if re.search(r"app\.(get|post|put|delete)\([^)]*['\"][^'\"]*qiospay", line):
        continue
    
    # === 4. Skip fungsi handleQiospay ===
    if 'function handleQiospayCallback' in line or 'function handleQiospayVaCallback' in line:
        continue
    
    # === 5. Skip komentar ===
    if '// 5e. QIOSPAY CALLBACK RECEIVER' in line:
        continue
    if '// Callback Virtual Account Qiospay' in line:
        continue
    if '// POST /webhook/:secret/qiospay' in line:
        continue
    
    # === 6. Skip response objects dengan property qiospay ===
    if re.match(r'^\s*qiospay:\s*\{', line):
        continue
    
    # === 7. Replace values ===
    new_line = line
    
    # Ganti isQiospayActive()
    new_line = new_line.replace('isQiospayActive()', 'false')
    
    # Ganti qiospayService.xxx() jadi komentar
    new_line = re.sub(r'qiospayService\.\w+\(', '// qiospay removed - ', new_line)
    
    # Ganti reference field
    new_line = new_line.replace('order.qiospayRefid', 'order.gatewayRefId')
    new_line = new_line.replace('o.qiospayRefid', 'o.gatewayRefId')
    new_line = new_line.replace('qiospayIssuer', 'gatewayIssuer')
    new_line = new_line.replace('qiospayPaidAt', 'gatewayPaidAt')
    new_line = new_line.replace('paymentPatch.qiospayRefid', 'paymentPatch.gatewayRefId')
    
    # Ganti diagnostic code
    new_line = new_line.replace("diagnosticCode: 'QIOSPAY", "diagnosticCode: 'KLIKQRIS")
    new_line = new_line.replace('diagnosticCode: "QIOSPAY', 'diagnosticCode: "KLIKQRIS')
    
    # Ganti kondisi gateway
    new_line = new_line.replace("=== 'QIOSPAY'", "=== 'KLIKQRIS'")
    new_line = new_line.replace('=== "QIOSPAY"', '=== "KLIKQRIS"')
    new_line = new_line.replace("gateway: 'QIOSPAY'", "gateway: 'KLIKQRIS'")
    
    # Ganti settings.qiospay* -> settings.klikqris* atau hapus
    new_line = new_line.replace('settings.qiospayMerchantCode', 'settings.klikqrisMerchantId')
    new_line = new_line.replace('settings.qiospayApiKey', 'settings.klikqrisApiKey')
    new_line = new_line.replace('settings.qiospaySecretKey', '')
    new_line = new_line.replace('settings.qiospayMerchantName', '')
    
    # Jika masih ada settings.qiospay*, skip baris
    if 'settings.qiospay' in new_line:
        continue
    
    # Ganti process.env.QIOSPAY_* 
    new_line = new_line.replace('process.env.QIOSPAY_MERCHANT_CODE', 'process.env.KLIKQRIS_MERCHANT_ID')
    new_line = new_line.replace('process.env.QIOSPAY_API_KEY', 'process.env.KLIKQRIS_API_KEY')
    new_line = new_line.replace('process.env.QIOSPAY_SECRET_KEY', '')
    new_line = new_line.replace('process.env.QIOSPAY_NMID', '')
    new_line = new_line.replace('process.env.QIOSPAY_QRIS_STRING', 'process.env.KLIKQRIS_QR_STRING')
    
    # Skip env update code untuk QIOSPAY
    if 'QIOSPAY_MERCHANT_CODE=' in new_line or 'QIOSPAY_API_KEY=' in new_line:
        continue
    if 'QIOSPAY_SECRET_KEY=' in new_line or 'QIOSPAY_NMID=' in new_line:
        continue
    if 'QIOSPAY_QRIS_STRING=' in new_line:
        continue
    
    # Ganti settings.qiospayNmid dan qiospayQrString
    new_line = new_line.replace('settings.qiospayNmid', 'settings.klikqrisNmid')
    new_line = new_line.replace('settings.qiospayQrString', 'settings.klikqrisQrString')
    new_line = new_line.replace('settings.staticQrisString', 'settings.klikqrisQrString')
    
    # Ganti migration note dan log
    if 'QIOSPAY' in new_line and ('migration' in new_line.lower() or 'migrasi' in new_line.lower()):
        new_line = new_line.replace('QIOSPAY', 'KLIKQRIS')
    if 'console.log' in new_line and 'QIOSPAY' in new_line:
        new_line = new_line.replace('QIOSPAY', 'KLIKQRIS')
    
    # Ganti database references
    new_line = new_line.replace('qiospay_events', 'gateway_events')
    new_line = new_line.replace('qiospayEvent', 'gatewayEvent')
    new_line = new_line.replace('qiospayEvents', 'gatewayEvents')
    new_line = new_line.replace('public.qiospay_events', 'public.gateway_events')
    new_line = new_line.replace('idx_qiospay_received', 'idx_gateway_received')
    new_line = re.sub(r'ADD COLUMN IF NOT EXISTS "?qiospay(\w+)"?', r'ADD COLUMN IF NOT EXISTS "\1"', new_line)
    new_line = re.sub(r'ADD COLUMN IF NOT EXISTS qiospay_(\w+)', r'ADD COLUMN IF NOT EXISTS \1', new_line)
    
    # Ganti string literal QIOSPAY
    new_line = new_line.replace("'QIOSPAY'", "'KLIKQRIS'")
    new_line = new_line.replace('"QIOSPAY"', '"KLIKQRIS"')
    
    # Ganti message error yang spesifik
    new_line = new_line.replace(
        'VA H2H belum aktif: isi QIOSPAY_H2H_USERNAME & QIOSPAY_H2H_PIN setelah disetujui di dashboard Qiospay.',
        'VA H2H belum aktif: konfigurasi username & pin belum lengkap.'
    )
    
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

print(f"Selesai - QIOSPAY: {content.count('QIOSPAY')}, qiospay: {content.lower().count('qiospay')}")
