import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import QRCode from 'qrcode';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export type InvoiceImageVariant = 'paid' | 'success' | 'qris';
export type InvoiceImageAudience = 'buyer' | 'public';

export interface RenderInvoiceImageOptions {
  variant: InvoiceImageVariant;
  audience: InvoiceImageAudience;
  botUsername?: string;
  siteName?: string;
  qrString?: string;
}

const imageCache = new Map<string, Buffer>();

function loadFontData(filename: string): Buffer {
  const candidates = [
    path.resolve(__dirname, '../../assets/fonts', filename),
    path.resolve(process.cwd(), 'backend/assets/fonts', filename),
    path.resolve(process.cwd(), 'assets/fonts', filename),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return fs.readFileSync(p);
  }
  throw new Error(`Font file not found: ${filename}`);
}

let cachedFonts: { regular: Buffer; bold: Buffer } | null = null;
function getFonts() {
  if (!cachedFonts) {
    cachedFonts = {
      regular: loadFontData('PlusJakartaSans-Regular.ttf'),
      bold: loadFontData('PlusJakartaSans-Bold.ttf'),
    };
  }
  return cachedFonts;
}

export function maskTargetForPublic(target?: string): string {
  const raw = String(target || '').trim();
  if (!raw) return '****';
  if (raw.length <= 4) return '****';
  if (raw.length <= 8) return `${raw.slice(0, 2)}****${raw.slice(-2)}`;
  return `${raw.slice(0, 4)}****${raw.slice(-4)}`;
}

export function maskInvoiceForPublic(invoice?: string): string {
  const raw = String(invoice || '').trim();
  if (!raw) return 'INV/…';
  const parts = raw.split('/');
  const tail = parts[parts.length - 1] || raw.slice(-4);
  return `INV/…/${tail}`;
}

export function maskNameForPublic(name?: string): string {
  const raw = String(name || 'Pelanggan').trim();
  if (!raw) return 'P***';
  return raw
    .split(/\s+/)
    .map((part) => (part.length <= 1 ? '*' : `${part[0]}${'*'.repeat(Math.min(3, part.length - 1))}`))
    .join(' ');
}

function formatRupiah(n: number): string {
  return 'Rp ' + Math.round(Number(n || 0)).toLocaleString('id-ID');
}

function formatWib(iso?: string): string {
  try {
    const d = iso ? new Date(iso) : new Date();
    return (
      new Intl.DateTimeFormat('id-ID', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Jakarta',
      }).format(d) + ' WIB'
    );
  } catch {
    return String(iso || '');
  }
}

function h(type: string, props: Record<string, any> | null, ...children: any[]) {
  const flatChildren = children.flat().filter((c) => c !== null && c !== undefined && c !== false);
  return {
    type,
    props: {
      ...(props || {}),
      children: flatChildren.length === 1 ? flatChildren[0] : flatChildren.length > 1 ? flatChildren : undefined,
    },
  };
}

export async function renderInvoiceImage(order: any, opts: RenderInvoiceImageOptions): Promise<Buffer> {
  const variant = opts.variant;
  const audience = opts.audience;
  const cacheKey = `${order?.id || order?.invoiceNumber}:${variant}:${audience}:${order?.serialNumber || ''}:${order?.voucherCode || ''}`;
  const hit = imageCache.get(cacheKey);
  if (hit) return hit;

  const isPublic = audience === 'public';
  const siteName = opts.siteName || 'Wayahe Digital';
  const botHandle = opts.botUsername ? `@${String(opts.botUsername).replace(/^@/, '')}` : '@WayaheDigitalBot';
  const firstItem = Array.isArray(order?.items) && order.items.length > 0 ? order.items[0] : null;
  const productName = String(order?.productName || firstItem?.productName || 'Produk Digital');
  const category = String(order?.category || firstItem?.category || 'TOP UP').toUpperCase();
  const invoiceText = isPublic ? maskInvoiceForPublic(order?.invoiceNumber) : String(order?.invoiceNumber || order?.id || '');
  const targetText = isPublic ? maskTargetForPublic(order?.targetDestination) : String(order?.targetDestination || '-');
  const buyerText = isPublic ? maskNameForPublic(order?.customerName) : String(order?.customerName || 'Pelanggan');
  const totalAmount = Number(order?.totalPayment ?? order?.totalAmount ?? 0);
  const subtotal = Number(order?.subtotal ?? totalAmount);
  const discount = Number(order?.discount ?? 0);
  const snValue = !isPublic ? String(order?.serialNumber || order?.voucherCode || '').trim() : '';

  const stampLabel = variant === 'qris' ? 'MENUNGGU BAYAR' : variant === 'paid' ? 'LUNAS' : 'SUKSES';
  const stampColor = variant === 'qris' ? '#E7C66B' : variant === 'paid' ? '#34D399' : '#F3DFA2';

  let qrDataUrl = '';
  if (variant === 'qris') {
    const qrPayload = String(opts.qrString || order?.qrString || '').trim();
    if (qrPayload) {
      qrDataUrl = await QRCode.toDataURL(qrPayload, {
        width: 460,
        margin: 2,
        color: { dark: '#07080D', light: '#FFFFFF' },
      });
    }
  }

  const row = (label: string, value: string, highlight = false) =>
    h(
      'div',
      {
        style: {
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '18px 0',
          borderBottom: '1px solid #2A2F45',
        },
      },
      h('span', { style: { fontSize: '24px', color: '#A3A7B8' } }, label),
      h(
        'span',
        {
          style: {
            fontSize: '26px',
            fontWeight: 700,
            color: highlight ? '#F3DFA2' : '#F4F1EA',
            maxWidth: '580px',
            textAlign: 'right',
          },
        },
        value
      )
    );

  const tree = h(
    'div',
    {
      style: {
        width: '1080px',
        height: '1350px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        background: 'linear-gradient(155deg, #07080D 0%, #0E1220 55%, #161325 100%)',
        color: '#F4F1EA',
        padding: '56px',
        fontFamily: 'PlusJakartaSans',
      },
    },
    // Top Header
    h(
      'div',
      { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
      h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', gap: '8px' } },
        h('span', { style: { fontSize: '20px', color: '#D4A94A', letterSpacing: '4px', fontWeight: 700 } }, 'OFFICIAL RECEIPT'),
        h('span', { style: { fontSize: '44px', fontWeight: 700, color: '#F4F1EA' } }, siteName)
      ),
      h(
        'div',
        {
          style: {
            display: 'flex',
            padding: '14px 32px',
            borderRadius: '20px',
            border: `3px solid ${stampColor}`,
            color: stampColor,
            fontSize: '30px',
            fontWeight: 700,
            letterSpacing: '3px',
            backgroundColor: 'rgba(255,255,255,0.03)',
          },
        },
        stampLabel
      )
    ),

    // Main Card
    h(
      'div',
      {
        style: {
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: '#141724',
          border: '2px solid rgba(212,169,74,0.45)',
          borderRadius: '32px',
          padding: '44px',
          gap: '12px',
        },
      },
      variant === 'qris' && qrDataUrl
        ? h(
            'div',
            {
              style: {
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '20px',
                paddingBottom: '20px',
                borderBottom: '1px solid #2A2F45',
              },
            },
            h(
              'div',
              {
                style: {
                  display: 'flex',
                  padding: '20px',
                  backgroundColor: '#FFFFFF',
                  borderRadius: '28px',
                  border: '4px solid #D4A94A',
                },
              },
              h('img', { src: qrDataUrl, width: 380, height: 380 })
            ),
            h('span', { style: { fontSize: '24px', color: '#E7C66B', fontWeight: 700 } }, 'SCAN QRIS (SEMUA E-WALLET & M-BANKING)')
          )
        : null,

      row('No. Invoice', invoiceText),
      row('Tanggal', formatWib(order?.paidAt || order?.createdAt)),
      row('Kategori', category),
      row('Produk', productName, true),
      row('Tujuan', targetText),
      row('Pembeli', buyerText),
      row('Metode Bayar', String(order?.paymentMethod || 'QRIS')),
      discount > 0 ? row('Subtotal', formatRupiah(subtotal)) : null,
      discount > 0 ? row('Diskon', `-${formatRupiah(discount)}`) : null,

      // Total Block
      h(
        'div',
        {
          style: {
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            paddingTop: '24px',
            marginTop: '8px',
          },
        },
        h('span', { style: { fontSize: '28px', fontWeight: 700, color: '#A3A7B8' } }, 'TOTAL PEMBAYARAN'),
        h('span', { style: { fontSize: '48px', fontWeight: 700, color: '#F3DFA2' } }, formatRupiah(totalAmount))
      ),

      snValue
        ? h(
            'div',
            {
              style: {
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                marginTop: '18px',
                padding: '22px 26px',
                borderRadius: '20px',
                backgroundColor: '#0C0E16',
                border: '1px solid rgba(52, 211, 153, 0.45)',
              },
            },
            h('span', { style: { fontSize: '20px', color: '#34D399', fontWeight: 700 } }, 'SERIAL NUMBER / KODE VOUCHER'),
            h('span', { style: { fontSize: '28px', color: '#F4F1EA', fontWeight: 700 } }, snValue)
          )
        : null
    ),

    // Footer
    h(
      'div',
      {
        style: {
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingTop: '16px',
          borderTop: '1px solid #1E2233',
        },
      },
      h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
        h('span', { style: { fontSize: '24px', fontWeight: 700, color: '#F4F1EA' } }, `Terima kasih telah belanja di ${siteName}`),
        h('span', { style: { fontSize: '20px', color: '#A3A7B8' } }, `Transaksi otomatis 24/7 • ${botHandle}`)
      ),
      h(
        'span',
        {
          style: {
            fontSize: '20px',
            fontWeight: 700,
            color: '#D4A94A',
            padding: '10px 20px',
            borderRadius: '14px',
            border: '1px solid rgba(212,169,74,0.35)',
          },
        },
        'TERVERIFIKASI'
      )
    )
  );

  const fonts = getFonts();
  const svg = await satori(tree as any, {
    width: 1080,
    height: 1350,
    fonts: [
      { name: 'PlusJakartaSans', data: fonts.regular, weight: 400, style: 'normal' },
      { name: 'PlusJakartaSans', data: fonts.bold, weight: 700, style: 'normal' },
    ],
  });

  const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: 1080 } });
  const pngBuffer = resvg.render().asPng();

  if (imageCache.size > 150) {
    const firstKey = imageCache.keys().next().value;
    if (firstKey) imageCache.delete(firstKey);
  }
  imageCache.set(cacheKey, pngBuffer);
  return pngBuffer;
}
