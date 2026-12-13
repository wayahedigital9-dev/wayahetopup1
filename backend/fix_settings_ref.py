#!/usr/bin/env python3
with open('src/index.ts', 'r') as f:
    content = f.read()

# Fix broken settings reference
old = """      if (settings.) {
        KLIKQRIS_CONFIG.SECRET_KEY = settings..trim();
        KLIKQRIS_CONFIG.CALLBACK_SECRET = settings..trim();
      }"""

new = """      if (settings.klikqrisSecretKey) {
        KLIKQRIS_CONFIG.SECRET_KEY = settings.klikqrisSecretKey.trim();
        KLIKQRIS_CONFIG.CALLBACK_SECRET = settings.klikqrisSecretKey.trim();
      }"""

if old in content:
    content = content.replace(old, new)
    print("✅ Kode yang rusak diFix")
else:
    print("⚠️  Pattern tidak ditemukan")

# Also fix other qiospayMerchantCode references that should become klikqrisMerchantCode
content = content.replace('settings.qiospayMerchantCode', 'settings.klikqrisMerchantCode')
content = content.replace('settings.qiospayApiKey', 'settings.klikqrisApiKey')
content = content.replace('settings.qiospayMerchantName', 'settings.klikqrisMerchantName')
content = content.replace('settings.qiospayQrString', 'settings.klikqrisQrString')
content = content.replace('settings.staticQrisString', 'settings.klikqrisQrString')
content = content.replace('settings.qiospayNmid', 'settings.klikqrisNmid')

with open('src/index.ts', 'w') as f:
    f.write(content)

print("✅ Selesai")
