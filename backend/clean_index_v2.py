#!/usr/bin/env python3
"""
Bersihkan QIOSPAY dari index.ts - versi lebih hati-hati
Fokus: jangan merusak struktur kode
"""
import re

with open('src/index.ts', 'r') as f:
    content = f.read()

original = content

# 1. Hapus blok if QIOSPAY gateway check (hati-hati dengan struktur)
# Pattern: if (String(activeGateway).toUpperCase() === 'QIOSPAY') { ... }
old_gateway_check = """    if (String(activeGateway).toUpperCase() === 'QIOSPAY') {
      const usedPendingAmounts = new Set(
        (Array.isArray(state?.orders) ? state.orders : Object.values(state?.orders || {}))
          .filter((order: any) => ['PENDING', 'UNPAID', 'EXPIRED'].includes(order.paymentStatus))
          .map((order: any) => Number(order.totalAmount || 0))
      );
      for (let candidate = 1; candidate <= 999; candidate++) {
        if (!usedPendingAmounts.has(baseAmount + candidate)) {
          paymentReferenceFee = candidate;
          totalAmount = baseAmount + candidate;
          break;
        }
      }
    }
"""
content = content.replace(old_gateway_check, "")

# 2. Hapus QIOSPAY_CALLBACK_RECEIVER section (hati-hati)
# Cari dan hapus dari "// 5e. QIOSPAY CALLBACK RECEIVER" sampai "// GET /api/payment/methods"
pattern = r'// 5e\. QIOSPAY CALLBACK RECEIVER.*?// GET /api/payment/methods'
content = re.sub(pattern, '// GET /api/payment/methods', content, flags=re.DOTALL)

# 3. Hapus Callback Virtual Account Qiospay section
pattern = r'// ── Callback Virtual Account Qiospay.*?// ──'
content = re.sub(pattern, '// ──', content, flags=re.DOTALL)

# 4. Hapus semua endpoint definition yang mengandung /qiospay
lines = content.split('\n')
new_lines = []
skip_next = 0

for line in lines:
    if skip_next > 0:
        skip_next -= 1
        continue
    
    # Skip endpoint definition yang mengandung /qiospay
    if re.search(r"app\.(get|post|put|delete)\([^)]*['\"][^'\"]*qiospay[^'\"]*['\"]", line):
        # Hitung brace untuk skip seluruh fungsi
        if '{' in line:
            brace_count = line.count('{') - line.count('}')
            while brace_count > 0 and skip_next == 0:
                skip_next += 1
                # Baca next line untuk hitung brace
            continue
    
    # Skip baris yang hanya mengandung qiospay di URL
    if '/qiospay' in line and ('app.get' in line or 'app.post' in line):
        continue
    
    new_lines.append(line)

content = '\n'.join(new_lines)

# 5. Hapus fungsi handleQiospayCallback dan handleQiospayVaCallback
# Cari fungsi dan hapus
pattern = r'function handleQiospayCallback\s*\([^)]*\)\s*\{[^}]*\};?'
content = re.sub(pattern, '', content, flags=re.DOTALL)

pattern = r'function handleQiospayVaCallback\s*\([^)]*\)\s*\{[^}]*\};?'
content = re.sub(pattern, '', content, flags=re.DOTALL)

# 6. Ganti semua reference qiospayService (yang tidak ada) jadi kode dummy
content = content.replace('qiospayService.checkAndReconcileOrderStatus', '/* qiospayService removed */')
content = content.replace('qiospayService.isVaConfigured()', 'false')
content = content.replace('qiospayService.listVaBanks()', '[]')
content = content.replace('qiospayService.getAdminEvents', '/* removed */')
content = content.replace('qiospayService.syncAllPendingOrders', '/* removed */')
content = content.replace('qiospayService.createVirtualAccount', '/* removed */')
content = content.replace('qiospayService.createPaymentQris', '/* removed */')

# 7. Hapus response objects dengan property qiospay
# Hapus baris yang berisi "qiospay: {"
lines = content.split('\n')
new_lines = []
for line in lines:
    if re.match(r'^\s*qiospay:\s*\{', line):
        continue
    new_lines.append(line)
content = '\n'.join(new_lines)

# 8. Hapus QIOSPAY_CONFIG references
content = re.sub(r'QIOSPAY_CONFIG\.', '', content)
content = re.sub(r'\(QIOSPAY_CONFIG as any\)\.', '', content)

# 9. Ganti QIOSPAY dengan KLIKQRIS di context yang tepat
content = re.sub(r"==='QIOSPAY'", "==='KLIKQRIS'", content)
content = re.sub(r'==="QIOSPAY"', '==="KLIKQRIS"', content)
content = re.sub(r"gateway:\s*'QIOSPAY'", "gateway: 'KLIKQRIS'", content)
content = re.sub(r"paymentGatewayProvider.*'QIOSPAY'", "paymentGatewayProvider: 'KLIKQRIS'", content)

# 10. Hapus env update code untuk QIOSPAY
content = re.sub(r"settings\.qiospayMerchantCode", 'settings.klikqrisMerchantId', content)
content = re.sub(r"settings\.qiospayApiKey", 'settings.klikqrisApiKey', content)
content = re.sub(r"settings\.qiospaySecretKey", '', content)
content = re.sub(r"settings\.qiospayMerchantName", '', content)

# 11. Hapus env variable updates untuk QIOSPAY
lines = content.split('\n')
new_lines = []
for line in lines:
    # Skip env update lines untuk QIOSPAY
    if any(x in line for x in [
        "process.env.QIOSPAY_", 
        'QIOSPAY_MERCHANT_CODE=', 
        'QIOSPAY_API_KEY=',
        'QIOSPAY_SECRET_KEY=',
        'QIOSPAY_NMID=',
        'QIOSPAY_QRIS_STRING='
    ]):
        continue
    new_lines.append(line)
content = '\n'.join(new_lines)

# 12. Bersihkan baris kosong berlebih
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

# Write back
with open('src/index.ts', 'w') as f:
    f.write(content)

print(f"✅ index.ts dibersihkan")
print(f"   Sisa QIOSPAY: {content.count('QIOSPAY')}")
print(f"   Sisa qiospay: {content.lower().count('qiospay')}")
print(f"   Perubahan: {len(original) != len(content)}")
