#!/usr/bin/env python3
import re

print("=== MEMBERSIHKAN index.ts ===\n")

with open('src/index.ts', 'r') as f:
    content = f.read()

# 1. Hapus import qiospayService yang tersisa
if 'import { qiospayService }' in content:
    content = re.sub(r'import \{ qiospayService \} from [\'"][^\'"]+[\'"];\n', '', content)
    print("✅ Hapus import qiospayService")

# 2. Ganti semua MERCHANT_ID yang seharusnya KLIKQRIS_CONFIG.MERCHANT_ID
# Cari pola di mana MERCHANT_ID digunakan tanpa KLIKQRIS_CONFIG prefix
# Tetapi hati-hati, ada variable lokal bernama merchantId

# Ganti KLIKQRIS_CONFIG.MERCHANT_ID (sudah benar) - pastikan tidak diganti
# Ganti MERCHANT_ID yang standalone (salah)

lines = content.split('\n')
new_lines = []
for line in lines:
    stripped = line.strip()
    
    # Skip jika line mengandung MERCHANT_ID tapi bukan bagian dari KLIKQRIS_CONFIG
    # atau jika MERCHANT_ID tidak dipakai dengan benar
    
    # Pola: MERCHANT_ID tanpa KLIKQRIS_CONFIG. sebelum nya
    if re.search(r'MERCHANT_ID', stripped):
        # Cek apakah ini KLIKQRIS_CONFIG.MERCHANT_ID (sudah benar)
        if 'KLIKQRIS_CONFIG.MERCHANT_ID' in stripped:
            new_lines.append(line)
            continue
        
        # Jika MERCHANT_ID muncul di konteks yang salah, laporkan
        if 'qiospayService' in stripped or '|| MERCHANT_ID' in stripped:
            # Ganti dengan yang benar atau hapus
            line = line.replace('|| MERCHANT_ID', '|| ""')
            line = line.replace('MERCHANT_ID', '""')
    
    new_lines.append(line)

content = '\n'.join(new_lines)

# 3. Hapus sisa reference qiospayService
content = content.replace('qiospayService.', 'klikqrisService.')
content = content.replace('qiospayService', 'klikqrisService')

# 4. Hapus/konversi reference ke properti Qiospay yang tidak ada
bad_props = [
    'NMID', 'QRIS_STRING', 'QR_STRING', 'EXPECTED_NMID',
    'SECRET_KEY', 'CALLBACK_SECRET', 'ADMIN_TOKEN',
]
for prop in bad_props:
    content = content.replace(f'KLIKQRIS_CONFIG.{prop}', '""')

# 5. Fix H2H references
content = content.replace('KLIKQRIS_CONFIG.H2H_USERNAME', 'process.env.H2H_USERNAME')
content = content.replace('KLIKQRIS_CONFIG.H2H_PIN', 'process.env.H2H_PIN')

# 6. Hapus compare-qris.ts reference jika ada
content = content.replace("import { compareQris } from './compare-qris.js';", '')
content = content.replace("import { compareQris } from './compare-qris';", '')

# 7. Bersihkan baris kosong berlebihan
lines = content.split('\n')
final_lines = []
prev_empty = False
for line in lines:
    is_empty = line.strip() == ''
    if is_empty and prev_empty:
        continue
    prev_empty = is_empty
    final_lines.append(line)
content = '\n'.join(final_lines)

# 8. Hapus baris yang hanya berisi komentar qiospay
lines = content.split('\n')
cleaned = []
for line in lines:
    if '// Qiospay' in line or '// qiospay' in line:
        continue
    cleaned.append(line)
content = '\n'.join(cleaned)

with open('src/index.ts', 'w') as f:
    f.write(content)

print(f"\n✅ index.ts selesai")
print(f"   QIOSPAY: {content.count('QIOSPAY')}")  
print(f"   qiospay: {content.lower().count('qiospay')}")
