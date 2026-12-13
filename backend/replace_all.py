#!/usr/bin/env python3
"""
Replace references Qiospay dan hapus sisa kode
"""
import re

with open('src/index.ts', 'r') as f:
    content = f.read()

lines = content.split('\n')
new_lines = []

for i, line in enumerate(lines):
    new_line = line
    
    # === HAPUS KOMENTAR ===
    if '// 5e. QIOSPAY CALLBACK RECEIVER' in line:
        continue
    if '// 1b. Qiospay Payment Health Check' in line:
        continue
    if '// UI tidak boleh menebak daftar channel: channel VA Qiospay' in line:
        continue
    if '// ── Callback Virtual Account Qiospay' in line:
        continue
    if '// Qiospay mengirim POST' in line:
        continue
    if '// POST /webhook/:secret/qiospay' in line:
        continue
    if '// WAJIB dibalas HTTP 200. Pencocokan memakai partner_reff' in line:
        continue
    if 'POST callback & webhook routes for Qiospay' in line:
        continue
    
    # === HAPUS LINE DENGAN qiospayService.xxx() ===
    if 'qiospayService.' in line and ('await' in line or '=' in line):
        if re.match(r'\s*(const|let|var)\s+\w+\s*=\s*await\s+qiospayService\.', line):
            continue  # Hapus seluruh statement
        if re.match(r'\s+await\s+qiospayService\.', line):
            continue  # Hapus seluruh statement
    
    # === HAPUS RESPONSE OBJECTS ===
    if re.match(r'\s*qiospay:\s*\{', line):
        # Skip until closing brace
        brace_count = 0
        j = i
        while j < len(lines):
            brace_count += lines[j].count('{') - lines[j].count('}')
            if brace_count == 0 and '{' in lines[i]:
                break
            j += 1
        continue
    
    # === REPLACE VALUE ===
    new_line = new_line.replace('qiospayService.isVaConfigured()', 'false')
    new_line = new_line.replace('qiospayService.listVaBanks()', '[]')
    new_line = new_line.replace('qiospayService.checkAndReconcileOrderStatus', '')
    new_line = new_line.replace('qiospayService.processVaCallback', '')
    new_line = new_line.replace('qiospayService.processCallback', '')
    new_line = new_line.replace('qiospayService.getAdminEvents', '')
    new_line = new_line.replace('qiospayService.getMutasi', '')
    new_line = new_line.replace('qiospayService.syncAllPendingOrders', '')
    new_line = new_line.replace('qiospayService.isConfigured', '')
    
    # Hapus baris yang hanya mengandung function call yang sudah dihapus
    if new_line.strip() == '' or new_line.strip().startswith('//'):
        new_lines.append(new_line)
        continue
    
    # Ganti reference field
    new_line = new_line.replace('order.qiospayRefid', 'order.gatewayRefId')
    new_line = new_line.replace('o.qiospayRefid', 'o.gatewayRefId')
    new_line = new_line.replace('qiospayIssuer', 'gatewayIssuer')
    new_line = new_line.replace('qiospayPaidAt', 'gatewayPaidAt')
    new_line = new_line.replace('paymentPatch.qiospayRefid', 'paymentPatch.gatewayRefId')
    
    # Ganti string literal
    new_line = new_line.replace("'QIOSPAY'", "'KLIKQRIS'")
    new_line = new_line.replace('"QIOSPAY"', '"KLIKQRIS"')
    new_line = new_line.replace('QIOSPAY_CONFIG', 'KLIKQRIS_CONFIG')
    new_line = new_line.replace('QIOSPAY_H2H_USERNAME', 'H2H_USERNAME')
    new_line = new_line.replace('QIOSPAY_H2H_PIN', 'H2H_PIN')
    new_line = new_line.replace("'QIOSPAY_CONFIG_INCOMPLETE'", "'KLIKQRIS_CONFIG_INCOMPLETE'")
    new_line = new_line.replace('"QIOSPAY_CONFIG_INCOMPLETE"', '"KLIKQRIS_CONFIG_INCOMPLETE"')
    
    # Ganti kondisi
    new_line = new_line.replace("=== 'QIOSPAY'", "=== 'KLIKQRIS'")
    new_line = new_line.replace('=== "QIOSPAY"', '=== "KLIKQRIS"')
    new_line = new_line.replace("gateway: 'QIOSPAY'", "gateway: 'KLIKQRIS'")
    
    # Ganti settings references
    new_line = new_line.replace('settings.qiospayMerchantCode', 'settings.klikqrisMerchantId')
    new_line = new_line.replace('settings.qiospayApiKey', 'settings.klikqrisApiKey')
    new_line = new_line.replace('settings.qiospaySecretKey', '')
    new_line = new_line.replace('settings.qiospayMerchantName', '')
    new_line = new_line.replace('settings.qiospayNmid', 'settings.klikqrisNmid')
    new_line = new_line.replace('settings.qiospayQrString', 'settings.klikqrisQrString')
    new_line = new_line.replace('settings.staticQrisString', 'settings.klikqrisQrString')
    
    # Hapus baris dengan settings.qiospay yang tidak bisa diganti
    if 'settings.qiospay' in new_line and 'settings.klikqris' not in new_line:
        continue
    
    # Ganti process.env
    new_line = new_line.replace('process.env.QIOSPAY_MERCHANT_CODE', 'process.env.KLIKQRIS_MERCHANT_ID')
    new_line = new_line.replace('process.env.QIOSPAY_API_KEY', 'process.env.KLIKQRIS_API_KEY')
    new_line = new_line.replace('process.env.QIOSPAY_SECRET_KEY', '')
    new_line = new_line.replace('process.env.QIOSPAY_NMID', '')
    new_line = new_line.replace('process.env.QIOSPAY_QRIS_STRING', 'process.env.KLIKQRIS_QR_STRING')
    
    # Hapus baris env update untuk QIOSPAY
    if re.search(r'QIOSPAY_MERCHANT_CODE=|QIOSPAY_API_KEY=|QIOSPAY_SECRET_KEY=|QIOSPAY_NMID=|QIOSPAY_QRIS_STRING=', new_line):
        continue
    
    # Ganti message
    new_line = new_line.replace(
        'VA H2H belum aktif: isi H2H_USERNAME & H2H_PIN setelah disetujui di dashboard pembayaran.',
        'VA H2H belum aktif: konfigurasi username & pin belum lengkap.'
    )
    new_line = new_line.replace('Qiospay callback endpoint active', 'callback endpoint active')
    new_line = new_line.replace('Qiospay VA webhook endpoint active', 'webhook endpoint active')
    new_line = new_line.replace('Qiospay webhook endpoint active', 'webhook endpoint active')
    new_line = new_line.replace(
        'Simpan Merchant Code dan API Key Qiospay lengkap di pengaturan database sebelum membaca mutasi.',
        'Simpan Merchant Code dan API Key lengkap di pengaturan database sebelum membaca mutasi.'
    )
    new_line = new_line.replace(
        'Database konfigurasi Qiospay tidak tersedia.',
        'Database konfigurasi tidak tersedia.'
    )
    new_line = new_line.replace(
        'Simpan Merchant Code dan API Key Qiospay lengkap di pengaturan database sebelum sinkronisasi.',
        'Simpan Merchant Code dan API Key lengkap di pengaturan database sebelum sinkronisasi.'
    )
    new_line = new_line.replace(
        'Sinkronisasi Qiospay tidak tersedia; status pesanan tidak dikonfirmasi.',
        'Sinkronisasi tidak tersedia; status pesanan tidak dikonfirmasi.'
    )
    new_line = new_line.replace(
        'Gunakan endpoint mutasi dengan konfigurasi server.',
        'Endpoint tidak tersedia.'
    )
    
    # Ganti console.error
    new_line = new_line.replace('[Qiospay VA Callback Error]', '[Payment Callback Error]')
    new_line = new_line.replace('[Qiospay Callback Handler Error]', '[Payment Callback Error]')
    
    # Ganti database references
    new_line = new_line.replace('qiospay_events', 'gateway_events')
    new_line = new_line.replace('qiospayEvent', 'gatewayEvent')
    new_line = new_line.replace('qiospayEvents', 'gatewayEvents')
    new_line = new_line.replace('public.qiospay_events', 'public.gateway_events')
    new_line = new_line.replace('idx_qiospay_received', 'idx_gateway_received')
    
    # Ganti migration log
    new_line = new_line.replace('MIGRATION] Key pakasir* dibersihkan', 'MIGRATION] Key dibersihkan')
    new_line = new_line.replace('diatur ke QIOSPAY', 'diatur ke KLIKQRIS')
    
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
