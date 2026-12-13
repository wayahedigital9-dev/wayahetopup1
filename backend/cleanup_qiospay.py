#!/usr/bin/env python3
"""
Membersihkan semua referensi Qiospay dari codebase
"""
import re

files_to_fix = {
    'src/index.ts': {
        'old_imports': """import { qiospayService } from './services/qiospay.js';
import { klikqrisService } from './services/klikqris.js';""",
        'new_imports': """import { klikqrisService } from './services/klikqris.js';""",
        'config_import': """import {
  validateApiKeys,
  DIGIFLAZZ_CONFIG,
  QIOSPAY_CONFIG,
  KLIKQRIS_CONFIG,
  KIPAY_CONFIG,""",
        'new_config_import': """import {
  validateApiKeys,
  DIGIFLAZZ_CONFIG,
  KLIKQRIS_CONFIG,
  KIPAY_CONFIG,""",
    },
    'src/services/paymentRouter.ts': {
        'old_imports': """import { QIOSPAY_CONFIG } from '../config/apikeys.js';
import { qiospayService } from './qiospay.js';""",
        'new_imports': """import { KLIKQRIS_CONFIG } from '../config/apikeys.js';""",
        'service_call': """import { klikqrisService } from './klikqris.js';
import { kipayService } from './kipay.js';
import { mongoDbService } from './mongodbService.js';""",
        'new_service_call': """import { KLIKQRIS_CONFIG } from '../config/apikeys.js';
import { klikqrisService } from './klikqris.js';
import { kipayService } from './kipay.js';
import { mongoDbService } from './mongodbService.js';""",
    },
}

# ========== Fix index.ts ==========
print("1. Fix src/index.ts...")
with open('src/index.ts', 'r') as f:
    content = f.read()

# Remove qiospayService import
if 'import { qiospayService } from' in content:
    content = re.sub(r'import \{ qiospayService \} from \'./services/qiospay\.js\';\n', '', content)
    print("   ✅ Hapus import qiospayService")

# Fix QIOSPAY_CONFIG → KLIKQRIS_CONFIG in config import
if 'QIOSPAY_CONFIG,' in content:
    content = content.replace('QIOSPAY_CONFIG,\n', '')
    print("   ✅ Hapus QIOSPAY_CONFIG dari config import")

# Replace all QIOSPAY_CONFIG references
content = content.replace('QIOSPAY_CONFIG.', 'KLIKQRIS_CONFIG.')

# Replace QIOSPAY specific properties with equivalents
prop_replacements = {
    'MERCHANT_CODE': 'MERCHANT_ID',
    'SECRET_KEY': '""',  # Not needed
    'CALLBACK_SECRET': '""',
    'NMID': '""',
    'QRIS_STRING': '""',
    'QR_STRING': '""',
    'EXPECTED_NMID': '""',
    'ADMIN_TOKEN': '""',
}
for old, new in prop_replacements.items():
    content = content.replace(f'KLIKQRIS_CONFIG.{old}', new)

# Fix H2H references (use env directly)
content = content.replace('KLIKQRIS_CONFIG.H2H_USERNAME', 'process.env.H2H_USERNAME')
content = content.replace('KLIKQRIS_CONFIG.H2H_PIN', 'process.env.H2H_PIN')

with open('src/index.ts', 'w') as f:
    f.write(content)
print(f"   ✅ index.ts: QIOSPAY={content.count('QIOSPAY')}, qiospay={content.lower().count('qiospay')}")

# ========== Fix paymentRouter.ts ==========
print("\n2. Fix src/services/paymentRouter.ts...")
with open('src/services/paymentRouter.ts', 'r') as f:
    content = f.read()

# Remove QIOSPAY_CONFIG and qiospayService imports
if 'import { QIOSPAY_CONFIG }' in content:
    content = re.sub(r'import \{ QIOSPAY_CONFIG \} from \'\.\./config/apikeys\.js\';\n', '', content)
if 'import { qiospayService }' in content:
    content = re.sub(r'import \{ qiospayService \} from \'\./qiospay\.js\';\n', '', content)
print("   ✅ Hapus import QIOSPAY_CONFIG dan qiospayService")

# Add KLIKQRIS_CONFIG import if not present
if 'import { KLIKQRIS_CONFIG }' not in content:
    content = content.replace(
        "import { klikqrisService } from './klikqris.js';",
        "import { KLIKQRIS_CONFIG } from '../config/apikeys.js';\nimport { klikqrisService } from './klikqris.js';"
    )
    print("   ✅ Tambah import KLIKQRIS_CONFIG")

# Replace QIOSPAY_CONFIG with KLIKQRIS_CONFIG
content = content.replace('QIOSPAY_CONFIG.', 'KLIKQRIS_CONFIG.')
content = content.replace('qiospayService.', 'klikqrisService.')

# Fix property names
for old, new in prop_replacements.items():
    content = content.replace(f'KLIKQRIS_CONFIG.{old}', new)

# Fix H2H references
content = content.replace('KLIKQRIS_CONFIG.H2H_USERNAME', 'process.env.H2H_USERNAME')
content = content.replace('KLIKQRIS_CONFIG.H2H_PIN', 'process.env.H2H_PIN')

# Fix comment
content = content.replace('(QIOSPAY / KLIKQRIS / KIPAY)', '(KLIKQRIS / KIPAY)')

with open('src/services/paymentRouter.ts', 'w') as f:
    f.write(content)
print(f"   ✅ paymentRouter.ts: QIOSPAY={content.count('QIOSPAY')}, qiospay={content.lower().count('qiospay')}")

# ========== Fix ngrok.ts ==========
print("\n3. Fix src/services/ngrok.ts...")
try:
    with open('src/services/ngrok.ts', 'r') as f:
        content = f.read()
    
    # Replace QIOSPAY_CONFIG references
    content = content.replace('QIOSPAY_CONFIG.', 'KLIKQRIS_CONFIG.')
    content = content.replace('KLIKQRIS_CONFIG.CALLBACK_SECRET', '""')
    content = content.replace('KLIKQRIS_CONFIG.SECRET_KEY', '""')
    
    with open('src/services/ngrok.ts', 'w') as f:
        f.write(content)
    print(f"   ✅ ngrok.ts: QIOSPAY={content.count('QIOSPAY')}")
except FileNotFoundError:
    print("   ⚠️  ngrok.ts tidak ditemukan")

# ========== Fix worker.ts ==========
print("\n4. Fix src/worker.ts...")
try:
    with open('src/worker.ts', 'r') as f:
        content = f.read()
    
    # Remove qiospay comments
    content = content.replace('// Qiospay reconciliation', '// Reconciliation')
    content = content.replace('qiospay', '')
    
    # Replace property references  
    content = content.replace('KLIKQRIS_CONFIG.MERCHANT_CODE', 'KLIKQRIS_CONFIG.MERCHANT_ID')
    
    with open('src/worker.ts', 'w') as f:
        f.write(content)
    print(f"   ✅ worker.ts: QIOSPAY={content.count('QIOSPAY')}, qiospay={content.lower().count('qiospay')}")
except FileNotFoundError:
    print("   ⚠️  worker.ts tidak ditemukan")

# ========== Delete test files ==========
print("\n5. Hapus test files...")
import os
for f in ['src/test-qiospay.ts', 'src/test-create-qris.ts', 'src/test-qris-validator.ts']:
    if os.path.exists(f):
        os.remove(f)
        print(f"   ✅ Hapus {f}")

print("\n✅ Selesai! Jalankan 'npm run build' untuk verifikasi.")
