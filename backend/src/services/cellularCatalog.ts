export type ProviderKey = 'telkomsel' | 'indosat' | 'xl' | 'axis' | 'tri' | 'smartfren' | 'byu';

export type CellularKind = 'pulsa' | 'kuota' | 'masa_aktif' | 'telpon_sms';

export interface CellularItem {
  id: string;
  sku: string;
  provider: ProviderKey;
  kind: CellularKind;
  series: string;
  nominal?: number;
  quotaMb?: number;
  quotaLabel: string;
  days?: number;
  isUnlimited: boolean;
  isCheckOnly: boolean;
  sizeRank?: number;
  name: string;
  description: string;
  price: number;
  isActive: boolean;
  statusNote?: string;
}

export interface CellularGroup {
  key: ProviderKey;
  label: string;
  logo: string;
  count: number;
  activeCount: number;
  series: string[];
  items: CellularItem[];
}

export const PROVIDER_ORDER: ProviderKey[] = [
  'telkomsel',
  'indosat',
  'xl',
  'axis',
  'tri',
  'smartfren',
  'byu',
];

export const PROVIDER_LABELS: Record<ProviderKey, string> = {
  telkomsel: 'Telkomsel',
  indosat: 'Indosat',
  xl: 'XL',
  axis: 'AXIS',
  tri: 'Tri',
  smartfren: 'Smartfren',
  byu: 'by.U',
};

export const RANGE_OPTIONS = [
  { code: 'lt5', label: '< 5 GB' },
  { code: '5-20', label: '5–20 GB' },
  { code: '21-50', label: '21–50 GB' },
  { code: 'gt50', label: '> 50 GB' },
  { code: 'unl', label: 'Unlimited' },
];

const LETTER_SIZE_RANKS: Record<string, number> = {
  XS: 1,
  S: 2,
  SM: 3,
  M: 4,
  L: 5,
  XL: 6,
  XXL: 7,
};

const PREFIX_TO_PROVIDER: Record<string, ProviderKey> = {
  '0811': 'telkomsel', '0812': 'telkomsel', '0813': 'telkomsel',
  '0821': 'telkomsel', '0822': 'telkomsel', '0823': 'telkomsel',
  '0851': 'telkomsel', '0852': 'telkomsel', '0853': 'telkomsel',
  '0814': 'indosat', '0815': 'indosat', '0816': 'indosat',
  '0855': 'indosat', '0856': 'indosat', '0857': 'indosat', '0858': 'indosat',
  '0817': 'xl', '0818': 'xl', '0819': 'xl', '0859': 'xl', '0877': 'xl', '0878': 'xl',
  '0831': 'axis', '0832': 'axis', '0833': 'axis', '0838': 'axis',
  '0895': 'tri', '0896': 'tri', '0897': 'tri', '0898': 'tri', '0899': 'tri',
  '0881': 'smartfren', '0882': 'smartfren', '0883': 'smartfren',
  '0884': 'smartfren', '0885': 'smartfren', '0886': 'smartfren',
  '0887': 'smartfren', '0888': 'smartfren', '0889': 'smartfren',
};

export function normalizePhoneTo08(phone: string): string {
  let clean = String(phone || '').replace(/[^0-9]/g, '');
  if (clean.startsWith('62')) clean = '0' + clean.slice(2);
  return clean;
}

export function detectCellularOperator(phone: string): ProviderKey | null {
  const clean = normalizePhoneTo08(phone);
  if (clean.length < 4) return null;
  return PREFIX_TO_PROVIDER[clean.slice(0, 4)] || null;
}

export function normalizeProvider(brand: string): ProviderKey | null {
  const raw = String(brand || '').trim().toUpperCase();
  if (!raw) return null;
  if (raw === 'BY.U' || raw === 'BYU' || raw.includes('BY.U') || raw.includes('BYU')) return 'byu';
  if (raw.includes('TELKOMSEL') || raw === 'TSEL') return 'telkomsel';
  if (raw.includes('INDOSAT') || raw.includes('IM3') || raw.includes('OOREDOO')) return 'indosat';
  if (raw === 'XL' || raw.startsWith('XL ')) return 'xl';
  if (raw.includes('AXIS')) return 'axis';
  if (raw === 'TRI' || raw === '3' || raw === 'THREE') return 'tri';
  if (raw.includes('SMARTFREN') || raw === 'SMART') return 'smartfren';
  return null;
}

function detectKind(product: any): CellularKind | null {
  const cat = String(product?.digiflazzCategory || product?.category || product?.categoryId || '').trim().toLowerCase();
  if (!cat) return null;
  if (cat === 'pulsa') return 'pulsa';
  if (cat === 'data' || cat === 'kuota') return 'kuota';
  if (cat.includes('masa aktif')) return 'masa_aktif';
  if (cat.includes('sms') || cat.includes('telpon') || cat.includes('telepon')) return 'telpon_sms';
  return null;
}

function formatGbLabel(mb: number): string {
  if (mb < 1024) return `${Math.round(mb)} MB`;
  const gb = mb / 1024;
  return `${Number.isInteger(gb) ? gb : Number(gb.toFixed(1))} GB`;
}

export function parseCellularProduct(product: any): CellularItem | null {
  if (!product) return null;
  const override = product.cellularOverride || {};
  const rawBrand = override.provider || product.brand || product.provider || '';
  const provider = normalizeProvider(rawBrand);
  if (!provider) return null;

  const kind = override.kind || detectKind(product);
  if (!kind) return null;

  const name = String(product.name || product.product_name || '').trim();
  const description = String(product.description || product.desc || '').trim();
  const sku = String(product.supplierSku || product.buyer_sku_code || product.sku || '').trim();
  const id = String(product.id || (sku ? `df-${sku}` : name)).trim();
  const price = Math.round(Number(product.sellingPrice ?? product.price ?? 0));

  const isSupplierActive =
    product.isActive !== false &&
    product.buyer_product_status !== false &&
    product.seller_product_status !== false &&
    product.sellerProductStatus !== false &&
    product.buyerProductStatus !== false &&
    !(product.unlimitedStock === false && typeof product.stock === 'number' && product.stock <= 0);

  const rawType = String(override.series || product.digiflazzType || product.type || '').trim();
  const isCheckOnly = rawType.toLowerCase() === 'cek paket' || /cek\s+(sisa\s+)?paket/i.test(name);

  // Extract days
  let days: number | undefined = override.days ? Number(override.days) : undefined;
  if (!days) {
    const dayMatch = `${name} ${description}`.match(/(\d+)\s*(?:Hari|hr|Days?)\b/i);
    if (dayMatch) days = Number(dayMatch[1]);
  }

  // Extract Pulsa nominal
  let nominal: number | undefined;
  if (kind === 'pulsa') {
    const nomMatch = name.match(/(\d{1,3}(?:[.,]\d{3})+|\b\d{4,7}\b)/);
    if (nomMatch) {
      nominal = Number(nomMatch[1].replace(/[.,]/g, ''));
    } else if (product.nominal && Number(product.nominal) > 0) {
      nominal = Number(product.nominal);
    } else {
      nominal = price;
    }
  }

  // Extract Kuota GB/MB
  let quotaMb: number | undefined = override.gb ? Number(override.gb) * 1024 : undefined;
  const isUnlimited = rawType.toLowerCase() === 'unlimited' || /\bunlimited\b/i.test(name);

  if (quotaMb === undefined && kind !== 'pulsa') {
    const quotaMatch = `${name} ${description}`.match(/(\d+(?:[.,]\d+)?)\s*(GB|MB)\b/i);
    if (quotaMatch) {
      const val = Number(quotaMatch[1].replace(',', '.'));
      const unit = quotaMatch[2].toUpperCase();
      quotaMb = unit === 'GB' ? Math.round(val * 1024) : Math.round(val);
    }
  }

  let sizeRank: number | undefined;
  let quotaLabel = '';
  if (kind === 'pulsa') {
    quotaLabel = (nominal || price).toLocaleString('id-ID');
  } else if (quotaMb !== undefined) {
    quotaLabel = formatGbLabel(quotaMb);
  } else if (isUnlimited) {
    quotaLabel = 'Unlimited';
  } else {
    // Package without GB (e.g. "XL Data Akrab M" -> "Akrab M")
    const stripped = name
      .replace(/^(telkomsel|indosat|xl|axis|tri|smartfren|by\.?u)\s+(data\s+)?/i, '')
      .replace(/\s+\d+\s*(?:Hari|hr|Days?)\b/i, '')
      .trim();
    quotaLabel = stripped || name;
    const sizeMatch = quotaLabel.match(/\b(XXL|XL|SM|XS|S|M|L)\b/i);
    if (sizeMatch) {
      sizeRank = LETTER_SIZE_RANKS[sizeMatch[1].toUpperCase()] ?? 99;
    }
  }

  const series = kind === 'pulsa' ? rawType || 'Reguler' : rawType || 'Umum';

  return {
    id,
    sku,
    provider,
    kind,
    series,
    nominal,
    quotaMb,
    quotaLabel,
    days,
    isUnlimited,
    isCheckOnly,
    sizeRank,
    name,
    description,
    price,
    isActive: isSupplierActive,
    statusNote: product.statusNote || (!isSupplierActive ? 'Gangguan / Stok Habis' : undefined),
  };
}

function compareCellularItems(a: CellularItem, b: CellularItem, sort = 'default'): number {
  // Active products always come before inactive products
  if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;

  if (sort === 'price') {
    return a.price - b.price;
  }
  if (sort === 'days') {
    const diff = (b.days ?? 0) - (a.days ?? 0);
    if (diff !== 0) return diff;
  }

  if (a.kind === 'pulsa' && b.kind === 'pulsa') {
    const diff = (a.nominal ?? a.price) - (b.nominal ?? b.price);
    return diff !== 0 ? diff : a.price - b.price;
  }

  // Kuota sorting: GB ascending -> Unlimited at end -> non-GB by sizeRank -> days -> price
  const rankBucket = (x: CellularItem) => (x.quotaMb !== undefined ? 0 : x.isUnlimited ? 1 : 2);
  const bucketDiff = rankBucket(a) - rankBucket(b);
  if (bucketDiff !== 0) return bucketDiff;

  if (a.quotaMb !== undefined && b.quotaMb !== undefined) {
    if (a.quotaMb !== b.quotaMb) return a.quotaMb - b.quotaMb;
  }

  if (a.sizeRank !== undefined && b.sizeRank !== undefined && a.sizeRank !== b.sizeRank) {
    return a.sizeRank - b.sizeRank;
  }

  const daysDiff = (a.days ?? 9999) - (b.days ?? 9999);
  if (daysDiff !== 0) return daysDiff;

  return a.price - b.price;
}

export function groupCellular(products: any[], kind: CellularKind): CellularGroup[] {
  const byProvider = new Map<ProviderKey, CellularItem[]>();

  for (const raw of products) {
    const item = parseCellularProduct(raw);
    if (!item || item.kind !== kind || item.isCheckOnly) continue;
    const list = byProvider.get(item.provider) || [];
    list.push(item);
    byProvider.set(item.provider, list);
  }

  const groups: CellularGroup[] = [];
  for (const key of PROVIDER_ORDER) {
    const rawList = byProvider.get(key) || [];
    if (rawList.length === 0) continue;

    // Deduplicate same name: keep active & cheapest
    const dedup = new Map<string, CellularItem>();
    for (const item of rawList) {
      const normName = item.name.toLowerCase().replace(/\s+/g, ' ').trim();
      const existing = dedup.get(normName);
      if (!existing) {
        dedup.set(normName, item);
      } else {
        const replace =
          (!existing.isActive && item.isActive) ||
          (existing.isActive === item.isActive && item.price < existing.price);
        if (replace) dedup.set(normName, item);
      }
    }

    const items = Array.from(dedup.values()).sort((a, b) => compareCellularItems(a, b));
    const activeCount = items.filter((i) => i.isActive).length;
    if (activeCount === 0) continue; // Hide providers with no active products

    const seriesSet = new Set<string>(['Semua']);
    for (const it of items) {
      if (it.series) seriesSet.add(it.series);
    }

    groups.push({
      key,
      label: PROVIDER_LABELS[key],
      logo: key,
      count: items.length,
      activeCount,
      series: Array.from(seriesSet),
      items,
    });
  }

  return groups;
}

export function filterCellularItems(
  items: CellularItem[],
  opts: { series?: string; range?: string; sort?: string } = {}
): CellularItem[] {
  const { series, range, sort = 'default' } = opts;
  const filtered = items.filter((item) => {
    if (series && series !== 'Semua' && item.series.toLowerCase() !== series.toLowerCase()) {
      return false;
    }
    if (range && range !== 'all' && range !== 'Semua') {
      const gb = item.quotaMb !== undefined ? item.quotaMb / 1024 : null;
      if (range === 'unl') return item.isUnlimited;
      if (range === 'lt5') return gb !== null && gb < 5;
      if (range === '5-20') return gb !== null && gb >= 5 && gb <= 20;
      if (range === '21-50') return gb !== null && gb > 20 && gb <= 50;
      if (range === 'gt50') return gb !== null && gb > 50;
    }
    return true;
  });
  return [...filtered].sort((a, b) => compareCellularItems(a, b, sort));
}

// 60-second response cache
const catalogCache = new Map<string, { expiresAt: number; payload: any }>();

export function invalidateCellularCache() {
  catalogCache.clear();
}

export function buildCellularResponse(
  products: any[],
  query: { kind?: string; provider?: string; series?: string; range?: string; sort?: string }
) {
  const kind = (['pulsa', 'kuota', 'masa_aktif', 'telpon_sms'].includes(String(query.kind || '').toLowerCase())
    ? String(query.kind).toLowerCase()
    : 'kuota') as CellularKind;

  const cacheKey = `${kind}:${query.provider || ''}:${query.series || ''}:${query.range || ''}:${query.sort || ''}:${products.length}`;
  const hit = catalogCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) return hit.payload;

  const groups = groupCellular(products, kind);
  const providers = groups.map((g) => ({
    key: g.key,
    label: g.label,
    count: g.activeCount,
    logo: g.logo,
  }));

  const targetGroup =
    (query.provider && groups.find((g) => g.key === String(query.provider).toLowerCase())) || groups[0] || null;

  const items = targetGroup
    ? filterCellularItems(targetGroup.items, {
        series: query.series,
        range: query.range,
        sort: query.sort,
      })
    : [];

  const payload = {
    providers,
    selectedProvider: targetGroup?.key || null,
    series: targetGroup?.series || ['Semua'],
    ranges: RANGE_OPTIONS,
    items,
  };

  catalogCache.set(cacheKey, { expiresAt: Date.now() + 60_000, payload });
  return payload;
}
