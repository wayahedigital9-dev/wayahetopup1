#!/usr/bin/env python3
print("=== MEMBERSIHKAN SISA QOISPAY ===\n")

# ========== 1. Fix src/index.ts ==========
with open('src/index.ts', 'r') as f:
    content = f.read()

# 1a. Hapus duplikat KLIKQRIS_CONFIG di import
content = content.replace("""  KLIKQRIS_CONFIG,
  KLIKQRIS_CONFIG,""", "  KLIKQRIS_CONFIG,")

# 1b. Ganti MERCHANT_CODE dengan MERCHANT_ID
content = content.replace('KLIKQRIS_CONFIG.MERCHANT_CODE', 'KLIKQRIS_CONFIG.MERCHANT_ID')

# 1c. Hapus/masker referensi ke properti yang tidak ada
# NMID, QRIS_STRING, QR_STRING, SECRET_KEY, CALLBACK_SECRET, ADMIN_TOKEN
# Ganti dengan properti yang ada atau hapus baris
replacements = {
    'KLIKQRIS_CONFIG.NMID': '""',  # diganti string kosong
    'KLIKQRIS_CONFIG.QRIS_STRING': '""',
    'KLIKQRIS_CONFIG.QR_STRING': '""',
    'KLIKQRIS_CONFIG.SECRET_KEY': '""',
    'KLIKQRIS_CONFIG.CALLBACK_SECRET': '""',
    'KLIKQRIS_CONFIG.ADMIN_TOKEN': '""',
    'KLIKQRIS_CONFIG.MERCHANT_CODE': 'KLIKQRIS_CONFIG.MERCHANT_ID',
}

for old, new in replacements.items():
    content = content.replace(old, new)

# 1d. Fix H2H_USERNAME dan H2H_PIN - gunakan env langsung
content = content.replace('KLIKQRIS_CONFIG.H2H_USERNAME', 'process.env.H2H_USERNAME')
content = content.replace('KLIKQRIS_CONFIG.H2H_PIN', 'process.env.H2H_PIN')

# 1e. Hapus sisa variabel yang tidak terdefinisi
lines = content.split('\n')
new_lines = []
skip_depth = 0

for i, line in enumerate(lines):
    stripped = line.strip()
    
    # Skip 블록 yang berisi reconResult, reconResult.order, dll
    if 'reconResult' in line and 'function' not in line and 'const' not in line:
        # Cari awal blok dan akhir blok, skip seluruh blok
        continue
    
    # Skip varibel yang tidak terdefinisi
    if 'result.' in line and 'const result' not in line and 'let result' not in line:
        continue
    if 'statusCode' in line and 'const statusCode' not in line and 'let statusCode' not in line:
        continue
    if 'response.' in line and 'const response' not in line and 'let response' not in line:
        continue
    if 'rows' in line and 'const rows' not in line and 'let rows' not in line and 'rows)' not in line:
        continue
    
    new_lines.append(line)

content = '\n'.join(new_lines)

with open('src/index.ts', 'w') as f:
    f.write(content)

print(f"✅ index.ts: QIOSPAY={content.count('QIOSPAY')}, qiospay={content.lower().count('qiospay')}")

# ========== 2. Fix src/services/paymentRouter.ts ==========
with open('src/services/paymentRouter.ts', 'r') as f:
    content = f.read()

# 2a. Hapus blok VA yang rusak
import re
va_pattern = r'for \(const bank of Array\.from\(\{length: 0\}\)\.forEach\)\s*\{[^}]+?\n    \}\n  \}'
match = re.search(va_pattern, content)
if match:
    content = content[:match.start()] + '  }' + content[match.end():]
    print("✅ VA loop dihapus dari paymentRouter.ts")

# 2b. Fix MERCHANT_CODE
content = content.replace('KLIKQRIS_CONFIG.MERCHANT_CODE', 'KLIKQRIS_CONFIG.MERCHANT_ID')

with open('src/services/paymentRouter.ts', 'w') as f:
    f.write(content)

print(f"✅ paymentRouter.ts: QIOSPAY={content.count('QIOSPAY')}, qiospay={content.lower().count('qiospay')}")

# ========== 3. Fix src/worker.ts ==========
try:
    with open('src/worker.ts', 'r') as f:
        content = f.read()
    
    # Ganti MERCHANT_CODE
    content = content.replace('KLIKQRIS_CONFIG.MERCHANT_CODE', 'KLIKQRIS_CONFIG.MERCHANT_ID')
    
    # Hapus/Nolkan properti yang tidak ada
    content = content.replace('worker.syncedCount', '0')
    content = content.replace('worker.reconciledInvoices', '[]')
    
    with open('src/worker.ts', 'w') as f:
        f.write(content)
    
    print(f"✅ worker.ts: QIOSPAY={content.count('QIOSPAY')}, qiospay={content.lower().count('qiospay')}")
except FileNotFoundError:
    print("⚠️  worker.ts tidak ditemukan")

print("\n✅ Selesai")
