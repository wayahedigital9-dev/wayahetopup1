#!/usr/bin/env python3
import re

with open('src/index.ts', 'r') as f:
    content = f.read()

lines = content.split('\n')
new_lines = []
i = 0

while i < len(lines):
    line = lines[i]
    
    # === HAPUS KOMENTAR ===
    if '// 5e. QIOSPAY CALLBACK RECEIVER' in line: i += 1; continue
    if '// 1b. Qiospay Payment Health Check' in line: i += 1; continue
    if '// UI tidak boleh menebak daftar channel: channel VA Qiospay' in line: i += 1; continue
    if '// ── Callback Virtual Account Qiospay' in line: i += 1; continue
    if '// Qiospay mengirim POST' in line: i += 1; continue
    if '// POST /webhook/:secret/qiospay' in line: i += 1; continue
    if '// WAJIB dibalas HTTP 200. Pencocokan memakai partner_reff' in line: i += 1; continue
    if 'POST callback & webhook routes for Qiospay' in line: i += 1; continue
    if '// Migrasi sekali jalan: bersihkan key pakasir* dan pastikan gateway = QIOSPAY' in line: i += 1; continue
    if '// Update Memory & .env untuk Qiospay' in line: i += 1; continue
    
    # === HAPUS LINE DENGAN qiospayService.xxx() ===
    if 'qiospayService.' in line and not 'KLIKQRIS' in line:
        if re.match(r'\s*(const|let|var)\s+\w+\s*=\s*await\s+qiospayService\.', line): i += 1; continue
        if re.match(r'\s+await\s+qiospayService\.', line): i += 1; continue
    
    # === HAPUS RESPONSE OBJECTS ===
    if re.match(r'\s*qiospay:\s*\{', line): i += 1; continue
    
    # === GANTI REFERENCE ===
    line = line.replace('order.qiospayRefid', 'order.gatewayRefId')
    line = line.replace('o.qiospayRefid', 'o.gatewayRefId')
    line = line.replace('qiospayIssuer', 'gatewayIssuer')
    line = line.replace('qiospayPaidAt', 'gatewayPaidAt')
    line = line.replace('paymentPatch.qiospayRefid', 'paymentPatch.gatewayRefId')
    line = line.replace("'QIOSPAY'", "'KLIKQRIS'")
    line = line.replace('"QIOSPAY"', '"KLIKQRIS"')
    line = line.replace('QIOSPAY_CONFIG', 'KLIKQRIS_CONFIG')
    line = line.replace('QIOSPAY_H2H_USERNAME', 'H2H_USERNAME')
    line = line.replace('QIOSPAY_H2H_PIN', 'H2H_PIN')
    line = line.replace("'QIOSPAY_CONFIG_INCOMPLETE'", "'KLIKQRIS_CONFIG_INCOMPLETE'")
    line = line.replace('"QIOSPAY_CONFIG_INCOMPLETE"', '"KLIKQRIS_CONFIG_INCOMPLETE"')
    line = line.replace("=== 'QIOSPAY'", "=== 'KLIKQRIS'")
    line = line.replace('=== "QIOSPAY"', '=== "KLIKQRIS"')
    line = line.replace("gateway: 'QIOSPAY'", "gateway: 'KLIKQRIS'")
    line = line.replace('settings.qiospayMerchantCode', 'settings.klikqrisMerchantId')
    line = line.replace('settings.qiospayApiKey', 'settings.klikqrisApiKey')
    line = line.replace('settings.qiospayNmid', 'settings.klikqrisNmid')
    line = line.replace('settings.qiospayQrString', 'settings.klikqrisQrString')
    line = line.replace('settings.staticQrisString', 'settings.klikqrisQrString')
    line = line.replace('process.env.QIOSPAY_MERCHANT_CODE', 'process.env.KLIKQRIS_MERCHANT_ID')
    line = line.replace('process.env.QIOSPAY_API_KEY', 'process.env.KLIKQRIS_API_KEY')
    line = line.replace('process.env.QIOSPAY_QRIS_STRING', 'process.env.KLIKQRIS_QR_STRING')
    line = line.replace('[Qiospay VA Callback Error]', '[Payment Callback Error]')
    line = line.replace('[Qiospay Callback Handler Error]', '[Payment Callback Error]')
    line = line.replace('qiospay_events', 'gateway_events')
    line = line.replace('qiospayEvent', 'gatewayEvent')
    line = line.replace('qiospayEvents', 'gatewayEvents')
    line = line.replace('public.qiospay_events', 'public.gateway_events')
    line = line.replace('idx_qiospay_received', 'idx_gateway_received')
    line = line.replace('MIGRATION] Key pakasir* dibersihkan', 'MIGRATION] Key dibersihkan')
    line = line.replace('diatur ke QIOSPAY', 'diatur ke KLIKQRIS')
    line = line.replace('Qiospay callback endpoint active', 'callback endpoint active')
    line = line.replace('Qiospay VA webhook endpoint active', 'webhook endpoint active')
    line = line.replace('Qiospay webhook endpoint active', 'webhook endpoint active')
    line = line.replace(
        'Simpan Merchant Code dan API Key Qiospay lengkap di pengaturan database sebelum membaca mutasi.',
        'Simpan Merchant Code dan API Key lengkap di pengaturan database sebelum membaca mutasi.')
    line = line.replace(
        'Database konfigurasi Qiospay tidak tersedia.',
        'Database konfigurasi tidak tersedia.')
    line = line.replace(
        'Simpan Merchant Code dan API Key Qiospay lengkap di pengaturan database sebelum sinkronisasi.',
        'Simpan Merchant Code dan API Key lengkap di pengaturan database sebelum sinkronisasi.')
    line = line.replace(
        'Sinkronisasi Qiospay tidak tersedia; status pesanan tidak dikonfirmasi.',
        'Sinkronisasi tidak tersedia; status pesanan tidak dikonfirmasi.')
    line = line.replace(
        'Qiospay hanya menerima callback & webhook di channel ini.',
        'Hanya menerima callback & webhook di channel ini.')
    line = line.replace(
        'Gunakan endpoint mutasi dengan konfigurasi server.',
        'Endpoint tidak tersedia.')
    line = line.replace(
        'VA H2H belum aktif: isi H2H_USERNAME & H2H_PIN setelah disetujui di dashboard pembayaran.',
        'VA H2H belum aktif: konfigurasi username & pin belum lengkap.')
    line = line.replace(
        'VA H2H Qris belum aktif: isi H2H_USERNAME & H2H_PIN setelah disetujui di dashboard pembayaran.',
        'VA H2H Qris belum aktif: konfigurasi username & pin belum lengkap.')
    
    # Hapus baris yang masih punya qiospay reference yang tidak bisa diganti
    if 'settings.qiospay' in line and 'settings.klikqris' not in line:
        i += 1; continue
    if re.search(r'QIOSPAY_MERCHANT_CODE=|QIOSPAY_API_KEY=|QIOSPAY_QRIS_STRING=', line):
        i += 1; continue
    
    # Hapus function calls yang tidak bisa diganti
    if 'qiospayService.checkAndReconcileOrderStatus' in line and 'KLIKQRIS' not in line:
        line = line.replace('await qiospayService.checkAndReconcileOrderStatus(', '').rstrip()
        if line.strip() == '': i += 1; continue
    if 'qiospayService.processVaCallback' in line and 'KLIKQRIS' not in line:
        line = line.replace('await qiospayService.processVaCallback(', '').rstrip()
        if line.strip() == '': i += 1; continue
    if 'qiospayService.processCallback' in line and 'KLIKQRIS' not in line:
        line = line.replace('await qiospayService.processCallback(', '').rstrip()
        if line.strip() == '': i += 1; continue
    if 'qiospayService.getAdminEvents' in line and 'KLIKQRIS' not in line:
        line = line.replace('await qiospayService.getAdminEvents(', '').rstrip()
        if line.strip() == '': i += 1; continue
    if 'qiospayService.getMutasi' in line and 'KLIKQRIS' not in line:
        line = line.replace('await qiospayService.getMutasi(', '').rstrip()
        if line.strip() == '': i += 1; continue
    if 'qiospayService.syncAllPendingOrders' in line and 'KLIKQRIS' not in line:
        line = line.replace('await qiospayService.syncAllPendingOrders(', '').rstrip()
        if line.strip() == '': i += 1; continue
    if 'qiospayService.isConfigured' in line and 'KLIKQRIS' not in line:
        line = line.replace('qiospayService.isConfigured', '').rstrip()
        if line.strip() == '': i += 1; continue
    
    new_lines.append(line)
    i += 1

# Bersihkan extra blank lines
final_lines = []
prev_empty = False
for line in new_lines:
    is_empty = line.strip() == ''
    if is_empty and prev_empty: continue
    prev_empty = is_empty
    final_lines.append(line)

content = '\n'.join(final_lines)

with open('src/index.ts', 'w') as f:
    f.write(content)

print(f"✅ Selesai - QIOSPAY: {content.count('QIOSPAY')}, qiospay: {content.lower().count('qiospay')}")
