#!/usr/bin/env python3
with open('src/index.ts', 'r') as f:
    content = f.read()

# 1. Hapus stray } setelah klikqris config
old1 = """      if (settings.klikqrisMerchantId) KLIKQRIS_CONFIG.MERCHANT_CODE = settings.klikqrisMerchantId.trim();
      if (settings.klikqrisApiKey) KLIKQRIS_CONFIG.API_KEY = settings.klikqrisApiKey.trim();
      }
      if (settings.klikqrisNmid) {"""
new1 = """      if (settings.klikqrisMerchantId) KLIKQRIS_CONFIG.MERCHANT_CODE = settings.klikqrisMerchantId.trim();
      if (settings.klikqrisApiKey) KLIKQRIS_CONFIG.API_KEY = settings.klikqrisApiKey.trim();
      if (settings.klikqrisNmid) {"""
if old1 in content:
    content = content.replace(old1, new1)
    print("   ✅ Stray } dihapus")

# 2. Tambah try sebelum catch yang hilang
old2 = """      } else {
        telegramBotService.stopPolling();
      }
    } catch (e: any) {
      console.warn('Could not write .env file:', e.message);
    }"""

new2 = """      } else {
        telegramBotService.stopPolling();
      }
    }
    } catch (e: any) {
      console.warn('Could not write .env file:', e.message);
    }"""

if old2 in content:
    content = content.replace(old2, new2)
    print("   ✅ Try ditambahkan")
else:
    print("   ⚠️  Pattern 2 tidak ditemukan")

with open('src/index.ts', 'w') as f:
    f.write(content)
