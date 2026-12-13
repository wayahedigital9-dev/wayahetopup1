#!/usr/bin/env python3
"""
Bersihkan semua QIOSPAY dari source code
"""
import os
import re

SRC_DIR = 'src'

# File yang akan dihapus sepenuhnya
FILES_TO_DELETE = [
    'src/services/qiospay.ts',
    'src/services/qiospaySettings.ts',
    'src/services/qiospayRuntime.ts',
    'src/test-qiospay.ts',
]

# Files to process
FILES_TO_PROCESS = [
    'src/index.ts',
    'src/services/paymentRouter.ts',
    'src/services/ngrok.ts',
    'src/services/supabaseService.ts',
    'src/config/index.ts',
    'src/utils/qris.ts',
    'src/db/client.ts',
    'src/db/seed.ts',
    'src/worker.ts',
    'src/config/apikeys.ts',
]

# Pattern yang akan dihapus
PATTERNS_TO_REMOVE = [
    # Import statements
    (r"import\s*\{?\s*QIOSPAY_CONFIG\s*\}?\s*from\s*['\"]\.\./config/apikeys\.js['\"]", ''),
    (r"import\s*\{?\s*qiospayService\s*\}?\s*from\s*['\"]\./qiospay\.js['\"]", ''),
    (r"import\s*\{?\s*qiospayService\s*\}?\s*from\s*['\"]\./services/qiospay\.js['\"]", ''),
    (r"import\s*\{?\s*QIOSPAY_CONFIG\s*\}?\s*from\s*['\"]\.\./config/apikeys\.js['\"]", ''),
    (r"import\s*\{?\s*NGROK_CONFIG\s*,\s*QIOSPAY_CONFIG\s*\}?\s*from", 'import { NGROK_CONFIG } from'),
    
    # Type exports
    (r"export\s+type\s+ActiveGateway\s*=\s*'QIOSPAY'\s*\|\s*", "export type ActiveGateway = 'KLIKQRIS' | "),
    (r"\|\s*'QIOSPAY'\s*\|?\s*", ""),
    
    # References to qiospayService
    (r"qiospayService\.", ''),
    (r"isQiospayActive\(\)", 'false'),
    
    # References to QIOSPAY_CONFIG
    (r"QIOSPAY_CONFIG\.", ''),
    
    # Gateway references
    (r"===\s*'QIOSPAY'", "=== 'KLIKQRIS'"),
    (r"=== 'QIOSPAY'", "=== 'KLIKQRIS'"),
    (r"=== \"QIOSPAY\"", '=== "KLIKQRIS"'),
    
    # Variable references
    (r"qiospayVaMatch", 'false'),
    (r"qiospayQrString", 'staticQrisString'),
    (r"qiospayRefid", 'gatewayRefId'),
    (r"qiospayNmid", 'gatewayNmid'),
    (r"qiospayIssuer", 'gatewayIssuer'),
    (r"qiospayPaidAt", 'gatewayPaidAt'),
    (r"qiospayEvent", 'gatewayEvent'),
    (r"qiospayEvents", 'gatewayEvents'),
    
    # Database columns
    (r"ALTER TABLE public\.orders ADD COLUMN IF NOT EXISTS qiospay_", 'ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS gateway_'),
    (r"CREATE TABLE IF NOT EXISTS public\.qiospay_events", 'CREATE TABLE IF NOT EXISTS public.gateway_events'),
    (r"idx_qiospay_received", 'idx_gateway_received'),
    
    # Environment variables
    (r"process\.env\.QIOSPAY_", 'process.env.KLIKQRIS_'),
    (r"'qiospay", "'klikqris"),
    (r'"qiospay', '"klikqris'),
    
    # Value helpers
    (r"value\('qiospay", "value('klikqris"),
    
    # Ngrok webhook
    (r"qiospay:\s*null", 'qiospay: null'),
    (r"`/api/callback/accept/\${QIOSPAY_CONFIG\.", '`/api/callback/accept/${KLIKQRIS_CONFIG.'),
    
    # Comments
    (r'PAYMENT GATEWAY ROUTER \(QIOSPAY', 'PAYMENT GATEWAY ROUTER (KLIKQRIS'),
    
    # Diagnostic codes
    (r"'QIOSPAY'", "'KLIKQRIS'"),
    (r'"QIOSPAY"', '"KLIKQRIS"'),
    
    # Active gateway check
    (r"activeGateway.*QIOSPAY", "activeGateway"),
]

# Lines to remove entirely
LINES_TO_REMOVE = [
    'Qiospay',
    'QIOSPAY_CONFIG',
    'qiospayService',
]

def clean_file(filepath):
    """Clean a single file"""
    if not os.path.exists(filepath):
        return False
    
    with open(filepath, 'r') as f:
        content = f.read()
    
    original_content = content
    
    # Remove import lines
    lines = content.split('\n')
    new_lines = []
    
    for line in lines:
        # Skip lines that import qiospay
        if 'import' in line and ('qiospay' in line.lower() or 'QIOSPAY_CONFIG' in line):
            continue
        
        new_lines.append(line)
    
    content = '\n'.join(new_lines)
    
    # Apply pattern replacements
    for pattern, replacement in PATTERNS_TO_REMOVE:
        content = re.sub(pattern, replacement, content)
    
    # Remove empty lines from removed code
    lines = content.split('\n')
    final_lines = []
    for line in lines:
        stripped = line.strip()
        if stripped and (stripped.startswith('import') and 'from' in stripped and 
                         ('qiospay' in stripped.lower() or 'QIOSPAY' in stripped)):
            continue
        final_lines.append(line)
    
    content = '\n'.join(final_lines)
    
    if content != original_content:
        with open(filepath, 'w') as f:
            f.write(content)
        return True
    return False

# Delete files
for filepath in FILES_TO_DELETE:
    if os.path.exists(filepath):
        os.remove(filepath)
        print(f"   🗑️  {filepath}")

# Process files
print("\n🔧 Membersihkan file:")
for filepath in FILES_TO_PROCESS:
    if clean_file(filepath):
        print(f"   ✅ {filepath}")

# Summary
print("\n📊 Ringkasan:")
total_qiospay = 0
total_qiospay_config = 0

for root, dirs, files in os.walk(SRC_DIR):
    for file in files:
        if file.endswith('.ts'):
            filepath = os.path.join(root, file)
            with open(filepath, 'r') as f:
                content = f.read()
                total_qiospay += content.lower().count('qiospay')
                total_qiospay_config += content.count('QIOSPAY_CONFIG')

print(f"   Sisa 'qiospay': {total_qiospay}")
print(f"   Sisa 'QIOSPAY_CONFIG': {total_qiospay_config}")
