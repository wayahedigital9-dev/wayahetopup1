#!/usr/bin/env python3
with open('src/index.ts', 'r') as f:
    content = f.read()

# Fix broken ternary
old = """    virtual_account: {
        ? 'VA H2H aktif'
        : 'VA H2H belum aktif: isi QIOSPAY_H2H_USERNAME & QIOSPAY_H2H_PIN setelah disetujui di dashboard Qiospay.',
    },"""

new = """    virtual_account: {
      KLIKQRIS_CONFIG.H2H_USERNAME && KLIKQRIS_CONFIG.H2H_PIN
        ? 'VA H2H aktif'
        : 'VA H2H belum aktif: isi H2H_USERNAME & H2H_PIN setelah disetujui di dashboard pembayaran.',
    },"""

if old in content:
    content = content.replace(old, new)
    print("✅ Ternary diFix")
else:
    print("⚠️  Pattern tidak ditemukan")

# Also fix other QIOSPAY_H2H references
content = content.replace('QIOSPAY_H2H_USERNAME', 'H2H_USERNAME')
content = content.replace('QIOSPAY_H2H_PIN', 'H2H_PIN')
content = content.replace('dashboard Qiospay', 'dashboard pembayaran')

with open('src/index.ts', 'w') as f:
    f.write(content)

print("✅ Selesai")
