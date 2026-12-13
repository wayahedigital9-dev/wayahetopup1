#!/usr/bin/env python3
with open('src/services/paymentRouter.ts', 'r') as f:
    content = f.read()

# 1. Ganti isQiospayActive() dengan isKlikqrisActive()
content = content.replace('isQiospayActive()', 'isKlikqrisActive()')

# 2. Ganti qiospayService calls
content = content.replace('qiospayService.isVaConfigured()', 'false')
content = content.replace('qiospayService.listVaBanks()', '[]')
content = content.replace('await qiospayService.listVaBanks()', '[]')
content = content.replace('qiospayService.listVaBanks().forEach', 'Array.from({length: 0}).forEach')

# 3. Ganti string literals
content = content.replace("'QIOSPAY'", "'KLIKQRIS'")
content = content.replace('"QIOSPAY"', '"KLIKQRIS"')

# 4. Ganti field references
content = content.replace('qiospayRefid', 'gatewayRefId')
content = content.replace('qiospay_nmid', 'gateway_nmid')
content = content.replace('qiospay_issuer', 'gateway_issuer')
content = content.replace('qiospay_paid_at', 'gateway_paid_at')
content = content.replace('qiospay_merchant_code', 'gateway_merchant_code')
content = content.replace('qiospay_api_key', 'gateway_api_key')

# 5. Hapus sisa function call yang tidak bisa diganti
import re
lines = content.split('\n')
new_lines = []
skip_until = None

for i, line in enumerate(lines):
    if skip_until is not None:
        if i < skip_until:
            continue
        skip_until = None
    
    # Skip baris dengan qiospayService.xxx() yang tersisa
    if re.search(r'qiospayService\.\w+\(', line) and 'KLIKQRIS' not in line:
        # Skip sampai akhir statement
        j = i
        while j < len(lines) and ';' not in lines[j]:
            j += 1
        skip_until = j + 1
        continue
    
    new_lines.append(line)

content = '\n'.join(new_lines)

# 6. Bersihkan extra blank lines
lines = content.split('\n')
final_lines = []
prev_empty = False
for line in lines:
    is_empty = line.strip() == ''
    if is_empty and prev_empty:
        continue
    prev_empty = is_empty
    final_lines.append(line)

content = '\n'.join(final_lines)

with open('src/services/paymentRouter.ts', 'w') as f:
    f.write(content)

print("✅ paymentRouter.ts bersih")
print(f"   QIOSPAY: {content.count('QIOSPAY')}")  
print(f"   qiospay: {content.lower().count('qiospay')}")
