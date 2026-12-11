import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  parseCellularProduct,
  groupCellular,
  detectCellularOperator,
} from '../backend/src/services/cellularCatalog.ts';

const rawCache = JSON.parse(fs.readFileSync('backend/data/digiflazz-pricelist-cache.json', 'utf8'));
const cacheProducts: any[] = Array.isArray(rawCache) ? rawCache : rawCache.products || rawCache.data || [];

test('parseCellularProduct parses Indosat Freedom Internet 10 GB 28 Hari', () => {
  const sample = cacheProducts.find((p) => (p.product_name || p.name) === 'Indosat Freedom Internet 10 GB 28 Hari');
  assert.ok(sample, 'sample Indosat 10 GB must exist in cache');
  const parsed = parseCellularProduct(sample);
  assert.ok(parsed);
  assert.equal(parsed.provider, 'indosat');
  assert.equal(parsed.kind, 'kuota');
  assert.equal(parsed.series, 'Freedom Internet');
  assert.equal(parsed.quotaLabel, '10 GB');
  assert.equal(parsed.quotaMb, 10240);
  assert.equal(parsed.days, 28);
});

test('parseCellularProduct parses Axis Data BRONET 100 GB 28 Hari', () => {
  const sample = cacheProducts.find((p) => (p.product_name || p.name) === 'Axis Data BRONET 100 GB 28 Hari');
  assert.ok(sample, 'sample Axis 100 GB must exist in cache');
  const parsed = parseCellularProduct(sample);
  assert.ok(parsed);
  assert.equal(parsed.provider, 'axis');
  assert.equal(parsed.quotaLabel, '100 GB');
  assert.equal(parsed.quotaMb, 102400);
});

test('XL Data Akrab M has no GB and sorts after Akrab S', () => {
  const groups = groupCellular(cacheProducts, 'kuota');
  const xl = groups.find((g) => g.key === 'xl');
  assert.ok(xl, 'XL group must exist');
  const idxS = xl.items.findIndex((i) => i.name.includes('Akrab S'));
  const idxM = xl.items.findIndex((i) => i.name.includes('Akrab M'));
  if (idxS !== -1 && idxM !== -1) {
    assert.ok(xl.items[idxM].quotaMb === undefined);
    assert.ok(xl.items[idxM].quotaLabel.includes('Akrab M'));
    assert.ok(idxS < idxM, 'Akrab S must sort before Akrab M');
  }
});

test('Telkomsel Cek Sisa Paket Kuota is marked isCheckOnly and excluded from buy list', () => {
  const cek = cacheProducts.find((p) => /cek.*paket/i.test(p.product_name || p.name || ''));
  if (cek) {
    const parsed = parseCellularProduct(cek);
    assert.ok(parsed);
    assert.equal(parsed.isCheckOnly, true);
  }
  const groups = groupCellular(cacheProducts, 'kuota');
  for (const g of groups) {
    assert.equal(g.items.some((i) => i.isCheckOnly), false);
  }
});

test('by.U 10.000 is grouped under byu (separate from telkomsel) with nominal 10000', () => {
  const byu10k = cacheProducts.find((p) => /by\.?u/i.test(p.brand || p.provider || '') && /10\.?000/.test(p.product_name || p.name || ''));
  assert.ok(byu10k, 'by.U 10.000 must exist in cache');
  const parsed = parseCellularProduct(byu10k);
  assert.ok(parsed);
  assert.equal(parsed.provider, 'byu');
  assert.equal(parsed.kind, 'pulsa');
  assert.equal(parsed.nominal, 10000);

  const pulsaGroups = groupCellular(cacheProducts, 'pulsa');
  assert.ok(pulsaGroups.some((g) => g.key === 'byu'));
  assert.ok(pulsaGroups.some((g) => g.key === 'telkomsel'));
});

test('Tri kuota sorts numerically by GB: 10 GB < 11 GB < 130 GB', () => {
  const groups = groupCellular(cacheProducts, 'kuota');
  const tri = groups.find((g) => g.key === 'tri');
  assert.ok(tri);
  const gbItems = tri.items.filter((i) => i.quotaMb !== undefined && i.isActive);
  for (let i = 1; i < gbItems.length; i++) {
    assert.ok((gbItems[i - 1].quotaMb ?? 0) <= (gbItems[i].quotaMb ?? 0), 'Tri kuota must be sorted by GB ascending');
  }
});

test('Telkomsel pulsa sorts by ascending nominal', () => {
  const groups = groupCellular(cacheProducts, 'pulsa');
  const tsel = groups.find((g) => g.key === 'telkomsel');
  assert.ok(tsel);
  const active = tsel.items.filter((i) => i.isActive);
  for (let i = 1; i < active.length; i++) {
    assert.ok((active[i - 1].nominal ?? 0) <= (active[i].nominal ?? 0));
  }
});

test('detectCellularOperator detects all 6 prefixes and normalizes +628', () => {
  assert.equal(detectCellularOperator('081234567890'), 'telkomsel');
  assert.equal(detectCellularOperator('+6285712345678'), 'indosat');
  assert.equal(detectCellularOperator('087812345678'), 'xl');
  assert.equal(detectCellularOperator('083812345678'), 'axis');
  assert.equal(detectCellularOperator('089612345678'), 'tri');
  assert.equal(detectCellularOperator('088112345678'), 'smartfren');
});

test('all active Data products in cache belong to a valid provider group', () => {
  const groups = groupCellular(cacheProducts, 'kuota');
  const totalGroupedNames = new Set(groups.flatMap((g) => g.items.map((i) => i.name.toLowerCase().trim())));
  const activeData = cacheProducts.filter(
    (p) =>
      (p.category || p.digiflazzCategory) === 'Data' &&
      p.buyer_product_status !== false &&
      p.seller_product_status !== false &&
      (p.type || p.digiflazzType) !== 'Cek Paket'
  );
  for (const d of activeData) {
    const nm = String(d.product_name || d.name || '').toLowerCase().replace(/\s+/g, ' ').trim();
    assert.ok(totalGroupedNames.has(nm), `Active Data product missing from groups: ${nm}`);
  }
});
