#!/usr/bin/env python3
with open('src/index.ts', 'r') as f:
    content = f.read()

old = """      if (KLIKQRIS_CONFIG.MERCHANT_CODE && KLIKQRIS_CONFIG.API_KEY) {
      }
    try {
    } catch (e: any) {
      // background silent catch
    }
"""

new = """      if (KLIKQRIS_CONFIG.MERCHANT_CODE && KLIKQRIS_CONFIG.API_KEY) {
      }
"""

if old in content:
    content = content.replace(old, new)
    print("   ✅ Struktur dihapus")
else:
    print("   ⚠️  Struktur tidak ditemukan")

with open('src/index.ts', 'w') as f:
    f.write(content)
