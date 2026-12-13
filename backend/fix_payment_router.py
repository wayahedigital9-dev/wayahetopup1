#!/usr/bin/env python3
with open('src/services/paymentRouter.ts', 'r') as f:
    content = f.read()

# Fix duplicate KLIKQRIS in type
old = "export type ActiveGateway = 'KLIKQRIS' | 'KLIKQRIS' | 'KIPAY' | 'QRIS' | 'NONE';"
new = "export type ActiveGateway = 'KLIKQRIS' | 'KIPAY' | 'QRIS' | 'NONE';"

if old in content:
    content = content.replace(old, new)
    print("✅ Duplicate type diFix")
else:
    print("⚠️  Pattern tidak ditemukan")

# Fix comment
content = content.replace('PAYMENT GATEWAY ROUTER (QIOSPAY / KLIKQRIS / KIPAY)', 
                          'PAYMENT GATEWAY ROUTER (KLIKQRIS / KIPAY)')
content = content.replace('Qiospay QRIS', 'KlikQRIS')
content = content.replace('Qiospay', 'KlikQRIS')

with open('src/services/paymentRouter.ts', 'w') as f:
    f.write(content)

print("✅ Selesai")
