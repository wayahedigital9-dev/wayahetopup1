import { Product } from '../../types';

export const OPERATOR_PREFIXES: Record<string, string> = {
  Telkomsel: '0812',
  Indosat: '0857',
  XL: '0878',
  Tri: '0896',
  Smartfren: '0881',
  Axis: '0838',
};

export const PREMIUM_CATEGORY_PILLS = [
  'Semua',
  'Streaming',
  'Musik',
  'Design & Editing',
  'Aplikasi & Tools',
  'AI & Bot',
  'VPN & Security',
  'Lainnya',
];

export const matchesPremiumCategory = (product: Product, selectedCat: string): boolean => {
  if (!selectedCat || selectedCat === 'Semua') return true;

  const prodCat = (product.digiflazzCategory || (product as any).category || '').toLowerCase();
  const prodName = (product.name || '').toLowerCase();
  const prodDesc = (product.description || '').toLowerCase();
  const prodProvider = (product.provider || '').toLowerCase();
  const fullText = `${prodCat} ${prodName} ${prodDesc} ${prodProvider}`;

  switch (selectedCat) {
    case 'Streaming':
      return /stream|netflix|disney|viu|vidio|youtube|iqiyi|wetv|prime|hbo|loklok|crunchyroll/.test(fullText);
    case 'Musik':
      return /musik|music|spotify|apple music|joox|resso|tidal/.test(fullText);
    case 'Design & Editing':
      return /design|edit|canva|capcut|lightroom|adobe|photoshop|picsart|remini|alight/.test(fullText);
    case 'AI & Bot':
      return /\bai\b|gpt|chatgpt|claude|gemini|midjourney|perplexity|copilot|bot/.test(fullText);
    case 'VPN & Security':
      return /vpn|nord|express|surfshark|antivirus|security/.test(fullText);
    case 'Aplikasi & Tools':
      return /office|microsoft|google|drive|zoom|grammarly|duolingo|tools|aplikasi/.test(fullText);
    case 'Lainnya':
      return !/stream|netflix|disney|viu|vidio|youtube|musik|spotify|canva|capcut|vpn|gpt|chatgpt/.test(fullText);
    default:
      return fullText.includes(selectedCat.toLowerCase());
  }
};
