export type ProviderKey = 'telkomsel' | 'indosat' | 'xl' | 'axis' | 'tri' | 'smartfren' | 'byu';

export function normalizePhoneTo08(phone: string): string {
  let clean = String(phone || '').replace(/[^0-9]/g, '');
  if (clean.startsWith('62')) {
    clean = '0' + clean.slice(2);
  }
  return clean;
}

export function detectProviderKey(phone: string): ProviderKey | null {
  const clean = normalizePhoneTo08(phone);
  if (clean.length < 4) return null;
  const prefix = clean.substring(0, 4);

  if (['0811', '0812', '0813', '0821', '0822', '0823', '0851', '0852', '0853'].includes(prefix)) {
    return 'telkomsel';
  }
  if (['0814', '0815', '0816', '0855', '0856', '0857', '0858'].includes(prefix)) {
    return 'indosat';
  }
  if (['0817', '0818', '0819', '0859', '0877', '0878'].includes(prefix)) {
    return 'xl';
  }
  if (['0831', '0832', '0833', '0838'].includes(prefix)) {
    return 'axis';
  }
  if (['0895', '0896', '0897', '0898', '0899'].includes(prefix)) {
    return 'tri';
  }
  if (['0881', '0882', '0883', '0884', '0885', '0886', '0887', '0888', '0889'].includes(prefix)) {
    return 'smartfren';
  }
  return null;
}

export function detectOperator(phone: string): string | null {
  const key = detectProviderKey(phone);
  if (!key) return null;
  const map: Record<ProviderKey, string> = {
    telkomsel: 'Telkomsel',
    indosat: 'Indosat',
    xl: 'XL',
    axis: 'AXIS',
    tri: 'Tri',
    smartfren: 'Smartfren',
    byu: 'by.U',
  };
  return map[key];
}

export function formatRupiah(amount: number): string {
  return 'Rp ' + amount.toLocaleString('id-ID');
}

export function formatDateWIB(isoDate: string): string {
  try {
    const d = new Date(isoDate);
    return (
      new Intl.DateTimeFormat('id-ID', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Jakarta',
      }).format(d) + ' WIB'
    );
  } catch {
    return isoDate;
  }
}

export const OPERATORS = ['Telkomsel', 'Indosat', 'XL', 'AXIS', 'Tri', 'Smartfren', 'by.U'];
