#!/usr/bin/env python3
with open('src/services/paymentRouter.ts', 'r') as f:
    content = f.read()

# Hapus blok Qiospay VA yang rusak (lines ~184-200)
old_va_block = """  if (qiospayVaMatch) {
    const bankCode = qiospayVaMatch[1];
    if (vaRes.status !== 'success' || !vaRes.virtualAccount) {
      throw new Error(vaRes.message || 'Virtual Account Qiospay gagal dibuat. Silakan pilih QRIS atau coba lagi.');
    }
    return {
      gateway: 'KLIKQRIS',
      token: vaRes.partnerReff,
      partnerReff: vaRes.partnerReff,
      vaNumber: vaRes.virtualAccount,
      vaBankCode: vaRes.bankCode,
      vaBankName: vaRes.bankName,
      fee: vaRes.additionalfee || 0,
      totalPayment: vaRes.amount || dynamicAmount,
      isDynamic: true,
    };
  }"""

# Ganti dengan error untuk VA request yang tidak didukung
new_va_block = """  if (requestedMethod.startsWith('va:')) {
    throw new Error('Virtual Account tidak tersedia. Silakan gunakan QRIS atau coba lagi.');
  }"""

if old_va_block in content:
    content = content.replace(old_va_block, new_va_block)
    print("✅ VA block diFix")
else:
    print("⚠️  VA block tidak ditemukan")

# Hapus blok Qiospay QRIS yang rusak (lines ~202-214)
old_qris_block = """  const depositId = `QP-${params.orderId.replace(/[^a-zA-Z0-9]/g, '')}`;
  const savedSettings = await mongoDbService.getSettingsFromDatabase();
  const staticQrString = String(savedSettings.qiospayQrString || savedSettings.staticQrisString || '').trim();
  if (!staticQrString) throw new Error('QRIS Qiospay asli belum tersimpan di dashboard admin.');

  return {
    gateway: gateway === 'KLIKQRIS' || isKlikqrisActive() ? 'KLIKQRIS' : 'QRIS',
    token: depositId,
    qrString: qrisRes.qrString,
    qrImage: qrisRes.qrImage,
    totalPayment: dynamicAmount,
    isDynamic: qrisRes.isDynamic,
  };
}"""

# Ganti dengan KlikQRIS QRIS creation sebagai fallback
new_qris_block = """  // Fallback: menggunakan KlikQRIS untuk QRIS
  if (klikqrisService.isConfigured()) {
    const klikRes = await klikqrisService.createTransaction({
      orderId: params.orderId,
      amount: dynamicAmount,
      customerName: params.customerName,
    });
    return {
      gateway: 'KLIKQRIS',
      token: klikRes.orderId,
      redirectUrl: klikRes.redirectUrl,
      qrImage: klikRes.qrImage,
      fee: klikRes.uniqueAmount,
      totalPayment: klikRes.totalAmount,
      expiredAt: klikRes.expiredAt,
      isDynamic: true,
      isSandbox: klikRes.isSandbox,
    };
  }

  throw new Error('QRIS tidak tersedia. Silakan hubungi admin.');
}
"""

if old_qris_block in content:
    content = content.replace(old_qris_block, new_qris_block)
    print("✅ QRIS block diFix")
else:
    print("⚠️  QRIS block tidak ditemukan")

# Rename variabel qiospayVaMatch
content = content.replace('qiospayVaMatch', 'vaMatch')

# Fix logGatewayStatus
content = content.replace('✅ Qiospay QRIS — Gateway Live Terhubung', 
                          '✅ KlikQRIS — Gateway Live Terhubung')

with open('src/services/paymentRouter.ts', 'w') as f:
    f.write(content)

print("✅ paymentRouter.ts selesai")
print(f"   QIOSPAY: {content.count('QIOSPAY')}")
print(f"   qiospay: {content.lower().count('qiospay')}")
