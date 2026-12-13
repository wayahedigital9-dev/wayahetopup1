#!/usr/bin/env python3
with open('src/services/paymentRouter.ts', 'r') as f:
    content = f.read()

# Perbaiki imports - ganti qiospayService dengan KLIKQRIS_CONFIG
old_imports = """import { qiospayService } from './qiospay.js';
import { klikqrisService } from './klikqris.js';
import { kipayService } from './kipay.js';
import { mongoDbService } from './mongodbService.js';"""

new_imports = """import { KLIKQRIS_CONFIG } from '../config/apikeys.js';
import { klikqrisService } from './klikqris.js';
import { kipayService } from './kipay.js';
import { mongoDbService } from './mongodbService.js';"""

if old_imports in content:
    content = content.replace(old_imports, new_imports)
    print("✅ Imports diFix")
else:
    print("⚠️  Imports pattern tidak ditemukan")
    print(f"   Garis 1-4: {content.split(chr(10))[:4]}")

# Hapus blok VA yang tidak perlu (karena array kosong)
old_va_loop = """  for (const bank of Array.from({length: 0}).forEach) {
      channels.push({
        id: `klikqris_va_${bank.code}`,
        gateway: 'KLIKQRIS',
        kind: 'VA',
        label: `Virtual Account ${bank.name}`,
        bankName: bank.name,
        bankCode: bank.code,
        method: `va:${bank.code}`,
        minAmount: 10000,
        unavailable: !vaReady,
        unavailableReason: vaReady ? undefined : 'VA KlikQRIS belum diaktifkan/kredensial belum diisi',
      });
    }
  }"""

# Ganti dengan blok yang lebih sederhana (tanpa VA karena tidak tersedia)
new_va_loop = """  // VA tidak tersedia pada KlikQRIS saat ini
  }"""

if old_va_loop in content:
    content = content.replace(old_va_loop, new_va_loop)
    print("✅ VA loop diFix")
else:
    print("⚠️  VA loop tidak ditemukan, mencari pattern lain...")
    # Cari dan hapus manual
    import re
    # Cari blok for yang merujuk ke bank.code
    pattern = r'for \(const bank of Array\.from\(\{length: 0\}\)\.forEach\)\s*\{[^}]+?bank\.code[^}]+?\n    \}\n  \}'
    match = re.search(pattern, content)
    if match:
        print(f"   Ditemukan: {match.group()[:50]}...")
        content = content[:match.start()] + '  }' + content[match.end():]

with open('src/services/paymentRouter.ts', 'w') as f:
    f.write(content)

print("✅ Selesai")
