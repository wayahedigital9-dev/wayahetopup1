#!/usr/bin/env python3
with open('src/index.ts', 'r') as f:
    content = f.read()

# Fix virtual_account - should be an object, not a ternary expression
old = """    virtual_account: {
      KLIKQRIS_CONFIG.H2H_USERNAME && KLIKQRIS_CONFIG.H2H_PIN
        ? 'VA H2H aktif'
        : 'VA H2H belum aktif: isi H2H_USERNAME & H2H_PIN setelah disetujui di dashboard pembayaran.',
    },"""

new = """    virtual_account: {
      enabled: KLIKQRIS_CONFIG.H2H_USERNAME && KLIKQRIS_CONFIG.H2H_PIN,
      note: KLIKQRIS_CONFIG.H2H_USERNAME && KLIKQRIS_CONFIG.H2H_PIN
        ? 'VA H2H aktif'
        : 'VA H2H belum aktif: isi H2H_USERNAME & H2H_PIN setelah disetujui di dashboard pembayaran.',
    },"""

if old in content:
    content = content.replace(old, new)
    print("✅ virtual_account diFix")
else:
    print("⚠️  Pattern tidak ditemukan")
    # Coba cari versi yang lebih longgar
    import re
    pattern = r'virtual_account:\s*\{[^}]+\}'
    match = re.search(pattern, content)
    if match:
        print(f"   Ditemukan: {match.group()[:100]}...")

with open('src/index.ts', 'w') as f:
    f.write(content)
