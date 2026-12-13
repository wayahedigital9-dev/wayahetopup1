#!/usr/bin/env python3
"""
Bersihkan QIOSPAY dari index.ts - pendekatan BENAR
Menghapus seluruh statement, bukan hanya komen
"""
import re

with open('src/index.ts', 'r') as f:
    content = f.read()

# === FAZ 1: HAPUS HANDLER FUNCTIONS + ROUTES SECARA BERSAMAAN ===

# 1a. Hapus handleQiospayVaCallback function 정의가含む seluruh blok
content = re.sub(
    r'//.Endpoint Virtual Account Qiospay.*?\n'
    r'const handleQiospayVaCallback.*?\}\s*\n',
    '',
    content,
    flags=re.DOTALL
)

# 1b. Hapus handleQiospayCallback function
content = re.sub(
    r'//\s*Callback / Webhook Receiver Endpoint.*?\n'
    r'const handleQiospayCallback.*?\}\s*\n',
    '',
    content,
    flags=re.DOTALL
)

# 1c. Hapus readQiospayMutasi function
content = re.sub(
    r'async function readQiospayMutasi.*?\}\s*\n',
    '',
    content,
    flags=re.DOTALL
)

# 1d. Hapus syncQiospayPayment function
content = re.sub(
    r'async function syncQiospayPayment.*?\}\s*\n',
    '',
    content,
    flags=re.DOTALL
)

# === FAZ 2: HAPUS ROUTE REGISTRATIONS ===
# Hapus semua route yang menggunakan handler Qiospay
content = re.sub(
    r"app\.get\('/api/callback/accept/:key'.*\n",
    '',
    content
)
content = re.sub(
    r"app\.get\('/api/callback/accept'.*\n",
    '',
    content
)
content = re.sub(
    r"app\.post\('/api/callback/accept/:key'.*\n",
    '',
    content
)
content = re.sub(
    r"app\.post\('/api/callback/accept'.*\n",
    '',
    content
)
content = re.sub(
    r"app\.post\('/api/payment/webhook'.*\n",
    '',
    content
)
content = re.sub(
    r"app\.post\('/api/payment/notification'.*\n",
    '',
    content
)

# === FAZ 3: HAPUS GATEWAY CHECK BLOCK ===
content = re.sub(
    r"if \(String\(activeGateway\)\.toUpperCase\(\) === 'QIOSPAY'\).*?\n    \}\n",
    '',
    content,
    flags=re.DOTALL
)

# === FAZ 4: HAPUS IMPORT LINES ===
lines = content.split('\n')
new_lines = []

for line in lines:
    # Skip import lines
    if 'import' in line and ('qiospay' in line.lower() or 'QIOSPAY_CONFIG' in line):
        continue
    new_lines.append(line)

content = '\n'.join(new_lines)

# === FAZ 5: REPLACE REFERENCE VALUES ===
# Ganti isQiospayActive() dengan false
content = content.replace('isQiospayActive()', 'false')

# Ganti reference field (bukan function call)
content = content.replace('order.qiospayRefid', 'order.gatewayRefId')
content = content.replace('o.qiospayRefid', 'o.gatewayRefId')
content = content.replace('qiospayIssuer', 'gatewayIssuer')
content = content.replace('qiospayPaidAt', 'gatewayPaidAt')
content = content.replace('paymentPatch.qiospayRefid', 'paymentPatch.gatewayRefId')

# Ganti string literal QIOSPAY dengan KLIKQRIS atau teks umum
content = content.replace("'QIOSPAY'", "'KLIKQRIS'")
content = content.replace('"QIOSPAY"', '"KLIKQRIS"')
content = content.replace('QIOSPAY_CONFIG', 'KLIKQRIS_CONFIG')
content = content.replace('QIOSPAY_H2H_USERNAME', 'H2H_USERNAME')
content = content.replace('QIOSPAY_H2H_PIN', 'H2H_PIN')

# Ganti diagnostic codes
content = content.replace("'QIOSPAY_CONFIG_INCOMPLETE'", "'KLIKQRIS_CONFIG_INCOMPLETE'")
content = content.replace('"QIOSPAY_CONFIG_INCOMPLETE"', '"KLIKQRIS_CONFIG_INCOMPLETE"')

# Ganti kondisi gateway
content = content.replace("=== 'QIOSPAY'", "=== 'KLIKQRIS'")
content = content.replace('=== "QIOSPAY"', '=== "KLIKQRIS"')
content = content.replace("gateway: 'QIOSPAY'", "gateway: 'KLIKQRIS'")

# Ganti settings references ke yang ada atau hapus
content = content.replace('settings.qiospayMerchantCode', 'settings.klikqrisMerchantId')
content = content.replace('settings.qiospayApiKey', 'settings.klikqrisApiKey')
content = content.replace('settings.qiospaySecretKey', '')
content = content.replace('settings.qiospayMerchantName', '')

# Hapus baris yang hanya mengandung settings.qiospay* yang tidak bisa diganti
lines = content.split('\n')
filtered_lines = []
for line in lines:
    if 'settings.qiospay' in line and 'settings.klikqris' not in line:
        continue  # Skip baris yang masih punya settings.qiospay
    filtered_lines.append(line)
content = '\n'.join(filtered_lines)

# Ganti process.env references
content = content.replace('process.env.QIOSPAY_MERCHANT_CODE', 'process.env.KLIKQRIS_MERCHANT_ID')
content = content.replace('process.env.QIOSPAY_API_KEY', 'process.env.KLIKQRIS_API_KEY')
content = content.replace('process.env.QIOSPAY_SECRET_KEY', '')
content = content.replace('process.env.QIOSPAY_NMID', '')
content = content.replace('process.env.QIOSPAY_QRIS_STRING', 'process.env.KLIKQRIS_QR_STRING')

# Hapus baris env update untuk QIOSPAY
lines = content.split('\n')
filtered_lines = []
for line in lines:
    if re.search(r'QIOSPAY_MERCHANT_CODE=|QIOSPAY_API_KEY=|QIOSPAY_SECRET_KEY=|QIOSPAY_NMID=|QIOSPAY_QRIS_STRING=', line):
        continue
    filtered_lines.append(line)
content = '\n'.join(filtered_lines)

# Ganti message error dan log
content = content.replace(
    'VA H2H belum aktif: isi QIOSPAY_H2H_USERNAME & QIOSPAY_H2H_PIN setelah disetujui di dashboard Qiospay.',
    'VA H2H belum aktif: konfigurasi username & pin belum lengkap.'
)
content = content.replace('Qiospay callback endpoint active', 'callback endpoint active')
content = content.replace(
    'Simpan Merchant Code dan API Key Qiospay lengkap di pengaturan database sebelum membaca mutasi.',
    'Simpan Merchant Code dan API Key lengkap di pengaturan database sebelum membaca mutasi.'
)
content = content.replace(
    'Database konfigurasi Qiospay tidak tersedia.',
    'Database konfigurasi tidak tersedia.'
)
content = content.replace(
    'Simpan Merchant Code dan API Key Qiospay lengkap di pengaturan database sebelum sinkronisasi.',
    'Simpan Merchant Code dan API Key lengkap di pengaturan database sebelum sinkronisasi.'
)
content = content.replace(
    'Sinkronisasi Qiospay tidak tersedia; status pesanan tidak dikonfirmasi.',
    'Sinkronisasi tidak tersedia; status pesanan tidak dikonfirmasi.'
)

# Ganti console.error tags
content = content.replace('[Qiospay VA Callback Error]', '[Payment Callback Error]')
content = content.replace('[Qiospay Callback Handler Error]', '[Payment Callback Error]')

# Ganti database references
content = content.replace('qiospay_events', 'gateway_events')
content = content.replace('qiospayEvent', 'gatewayEvent')
content = content.replace('qiospayEvents', 'gatewayEvents')
content = content.replace('public.qiospay_events', 'public.gateway_events')
content = content.replace('idx_qiospay_received', 'idx_gateway_received')

# Hapus komentar yang mengandung Qiospay
lines = content.split('\n')
filtered_lines = []
for line in lines:
    if 'Qiospay Payment Health Check' in line:
        continue
    if 'channel VA Qiospay hanya muncul' in line:
        continue
    if 'Callback Virtual Account Qiospay' in line:
        continue
    if 'Qiospay mengirim POST' in line:
        continue
    if 'POST callback & webhook routes for Qiospay' in line:
        continue
    if 'Update Memory & .env untuk Qiospay' in line:
        continue
    filtered_lines.append(line)
content = '\n'.join(filtered_lines)

# Bersihkan extra blank lines
final_lines = []
prev_empty = False
for line in filtered_lines:
    is_empty = line.strip() == ''
    if is_empty and prev_empty:
        continue
    prev_empty = is_empty
    final_lines.append(line)

content = '\n'.join(final_lines)

with open('src/index.ts', 'w') as f:
    f.write(content)

print(f"Selesai - QIOSPAY: {content.count('QIOSPAY')}, qiospay: {content.lower().count('qiospay')}")
