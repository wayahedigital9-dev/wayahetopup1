#!/usr/bin/env python3
"""
Bersihkan semua QIOSPAY dari source secara komprehensif
"""
import os
import re

def remove_qiospay_from_file(filepath):
    """Remove all QIOSPAY references from a file"""
    if not os.path.exists(filepath):
        return False, 0
    
    with open(filepath, 'r') as f:
        content = f.read()
    
    original_count = content.count('QIOSPAY') + content.lower().count('qiospay')
    
    # 1. Remove import statements for qiospay services
    lines = content.split('\n')
    new_lines = []
    
    skip_next = 0
    for i, line in enumerate(lines):
        if skip_next > 0:
            skip_next -= 1
            continue
            
        # Skip import lines for qiospay
        if ('import' in line and 
            ('qiospayService' in line or 'QIOSPAY_CONFIG' in line or 
             './qiospay' in line or './services/qiospay' in line)):
            continue
        
        # Skip lines that are only QIOSPAY_CONFIG references in imports
        if re.match(r'^\s*(QIOSPAY_CONFIG|nagiostepSettings|ngrok),?\s*$', line):
            continue
            
        new_lines.append(line)
    
    content = '\n'.join(new_lines)
    
    # 2. Replace QIOSPAY_CONFIG references
    content = re.sub(r'QIOSPAY_CONFIG\.', '', content)
    content = re.sub(r'\(QIOSPAY_CONFIG as any\)\.', '', content)
    
    # 3. Replace type declarations
    content = re.sub(r"export type ActiveGateway = 'QIOSPAY'\s*\|?\s*", 
                     "export type ActiveGateway = 'KLIKQRIS' | ", content)
    content = re.sub(r"\|\s*'QIOSPAY'\s*\|?\s*", "", content)
    
    # 4. Replace gateway checks
    content = re.sub(r"===\s*'QIOSPAY'", "=== 'KLIKQRIS'", content)
    content = re.sub(r'=== "QIOSPAY"', '=== "KLIKQRIS"', content)
    
    # 5. Remove qiospayService calls
    content = re.sub(r'qiospayService\.', '', content)
    
    # 6. Remove isQiospayActive function calls (replace with false)
    content = re.sub(r'isQiospayActive\(\)', 'false', content)
    
    # 7. Remove qiospayVaMatch references
    content = re.sub(r'qiospayVaMatch', 'false', content)
    
    # 8. Remove qiospayRefid, qiospayNmid, etc.
    content = re.sub(r'qiospayRefid', 'gatewayRefId', content)
    content = re.sub(r'qiospayNmid', 'gatewayNmid', content)
    content = re.sub(r'qiospayIssuer', 'gatewayIssuer', content)
    content = re.sub(r'qiospayPaidAt', 'gatewayPaidAt', content)
    content = re.sub(r'qiospayEvent', 'gatewayEvent', content)
    content = re.sub(r'qiospayEvents', 'gatewayEvents', content)
    
    # 9. Remove QIOSPAY database columns
    content = re.sub(r'qiospay_', 'gateway_', content)
    content = re.sub(r'qiospayEvents', 'gatewayEvents', content)
    
    # 10. Remove qiospay events table creation
    content = re.sub(r'CREATE TABLE IF NOT EXISTS public\.qiospay_events', 
                     'CREATE TABLE IF NOT EXISTS public.gateway_events', content)
    content = re.sub(r'idx_qiospay_received', 'idx_gateway_received', content)
    content = re.sub(r'ALTER TABLE public\.qiospay_events', 
                     'ALTER TABLE public.gateway_events', content)
    
    # 11. Remove qiospayConfig environment variables
    content = re.sub(r'process\.env\.QIOSPAY_', 'process.env.KLIKQRIS_', content)
    
    # 12. Remove qiospay from comments
    content = re.sub(r'channel VA Qiospay', 'channel VA', content)
    content = re.sub(r'QRIS \(semua e-wallet & m-banking\)', '', content)
    
    # 13. Remove gateway 'QIOSPAY' references
    content = re.sub(r"gateway:\s*'QIOSPAY'", "gateway: 'KLIKQRIS'", content)
    
    # 14. Clean up empty objects that were qiospay
    content = re.sub(r',?\s*\{\s*\}\s*,?', ',', content)
    
    # 15. Remove remaining QIOSPAY references
    content = re.sub(r'\bQIOSPAY\b', 'KLIKQRIS', content)
    
    # Write back if changed
    new_count = content.count('QIOSPAY') + content.lower().count('qiospay')
    
    if original_count != new_count:
        with open(filepath, 'w') as f:
            f.write(content)
        return True, new_count
    
    return False, new_count

# Files to process
files_to_process = [
    'src/index.ts',
    'src/services/paymentRouter.ts',
    'src/services/ngrok.ts',
    'src/services/supabaseService.ts',
    'src/services/fulfillment.ts',
    'src/config/index.ts',
    'src/config/apikeys.ts',
    'src/utils/qris.ts',
    'src/db/client.ts',
    'src/db/seed.ts',
    'src/worker.ts',
    'src/config/console.ts',
]

print("🔧 Membersihkan QIOSPAY dari source...\n")

total_removed = 0
for filepath in files_to_process:
    changed, remaining = remove_qiospay_from_file(filepath)
    if changed:
        print(f"   ✅ {filepath}")
    total_removed += remaining

print(f"\n📊 Sisa QIOSPAY/qiospay: {total_removed}")

# Check for any remaining
print("\n🔍 Cek sisa:")
os.system("grep -rn 'qiospay\\|QIOSPAY' src/ 2>/dev/null | head -20 || echo '   ✅ Bersih!'")
