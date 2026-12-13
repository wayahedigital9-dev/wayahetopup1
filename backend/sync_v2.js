import { PrismaClient } from '@prisma/client';
import { MongoClient } from 'mongodb';

const prisma = new PrismaClient();
const mongoUri = 'mongodb://127.0.0.1:27017/wayahetopup1';
const mongoClient = new MongoClient(mongoUri);

// Map category string to enum
function mapCategory(cat) {
  if (!cat) return 'PULSA';
  const c = cat.toLowerCase();
  if (c.includes('pulsa')) return 'PULSA';
  if (c.includes('kuota') || c.includes('data') || c.includes('internet')) return 'KUOTA';
  if (c.includes('wifi') || c.includes('hotspot')) return 'WIFI';
  if (c.includes('prem') || c.includes('prm') || c.includes('netflix') || c.includes('disney') || c.includes('spotify')) return 'PREMIUM';
  return 'PULSA';
}

// Map delivery method string to enum
function mapDelivery(method) {
  if (!method) return 'AUTOMATIC';
  const m = method.toUpperCase();
  if (m === 'MANUAL' || m === 'MANUAL_CUSTOM') return 'MANUAL';
  return 'AUTOMATIC';
}

async function syncData() {
  console.log('=== Sync MongoDB ke PostgreSQL (V2) ===\n');
  
  await mongoClient.connect();
  const db = mongoClient.db('wayahetopup1');
  
  // Sync Products
  console.log('1. Sync Products...');
  const products = await db.collection('products').find().toArray();
  console.log(`   Total: ${products.length}`);
  
  let ok = 0, err = 0;
  
  for (const p of products) {
    try {
      await prisma.product.upsert({
        where: { sku: p.sku || p.id },
        update: {
          name: p.name || '',
          provider: p.provider || '',
          categoryId: mapCategory(p.categoryId),
          description: p.description || '',
          supplierPrice: p.supplierPrice || p.basePrice || 0,
          sellingPrice: p.sellingPrice || 0,
          discountPrice: p.discountPrice || p.promoPrice || 0,
          quotaDetails: p.quotaDetails || p.description || null,
          duration: p.duration || null,
          speed: p.speed || null,
          networkLocation: p.networkLocation || null,
          deliveryMethod: mapDelivery(p.deliveryMethod),
          isActive: p.isActive ?? true,
          stock: p.stock ?? 0,
          badge: p.badge || null,
        },
        create: {
          id: p.id,
          sku: p.sku || p.id,
          name: p.name || '',
          provider: p.provider || '',
          categoryId: mapCategory(p.categoryId),
          description: p.description || '',
          supplierPrice: p.supplierPrice || p.basePrice || 0,
          sellingPrice: p.sellingPrice || 0,
          discountPrice: p.discountPrice || p.promoPrice || 0,
          quotaDetails: p.quotaDetails || p.description || null,
          duration: p.duration || null,
          speed: p.speed || null,
          networkLocation: p.networkLocation || null,
          deliveryMethod: mapDelivery(p.deliveryMethod),
          isActive: p.isActive ?? true,
          stock: p.stock ?? 0,
          badge: p.badge || null,
        },
      });
      ok++;
    } catch (e) {
      err++;
      if (err <= 3) console.log(`   ❌ ${p.id}: ${e.message.substring(0, 80)}`);
    }
  }
  console.log(`   ✅ Berhasil: ${ok}, Gagal: ${err}`);
  
  // Sync Users
  console.log('\n2. Sync Users...');
  const users = await db.collection('users').find().toArray();
  console.log(`   Total: ${users.length}`);
  
  let uOk = 0, uErr = 0;
  for (const u of users) {
    try {
      await prisma.user.upsert({
        where: { id: u.id },
        update: {
          name: u.name || '',
          email: u.email || '',
          phone: u.phone || '',
          role: u.role === 'ADMIN' ? 'ADMIN' : 'CUSTOMER',
          balance: u.balance || 0,
          isActive: u.isActive ?? true,
          telegramId: u.telegramId || null,
          lastLoginAt: u.lastLoginAt || null,
        },
        create: {
          id: u.id,
          name: u.name || '',
          email: u.email || '',
          phone: u.phone || '',
          role: u.role === 'ADMIN' ? 'ADMIN' : 'CUSTOMER',
          balance: u.balance || 0,
          isActive: u.isActive ?? true,
          telegramId: u.telegramId || null,
          lastLoginAt: u.lastLoginAt || null,
        },
      });
      uOk++;
    } catch (e) {
      uErr++;
      if (uErr <= 3) console.log(`   ❌ ${u.id}: ${e.message.substring(0, 80)}`);
    }
  }
  console.log(`   ✅ Berhasil: ${uOk}, Gagal: ${uErr}`);
  
  // Sync Orders
  console.log('\n3. Sync Orders...');
  const orders = await db.collection('orders').find().toArray();
  console.log(`   Total: ${orders.length}`);
  
  let oOk = 0, oErr = 0;
  for (const o of orders) {
    try {
      await prisma.order.upsert({
        where: { id: o.id },
        update: {
          invoiceNumber: o.invoiceNumber || o.id,
          userId: o.userId || null,
          customerName: o.customerName || null,
          customerEmail: o.customerEmail || null,
          customerPhone: o.customerPhone || null,
          targetDestination: o.targetDestination || '',
          category: mapCategory(o.category),
          subtotal: o.subtotal || 0,
          adminFee: o.adminFee || 0,
          discount: o.discount || 0,
          promoCode: o.promoCode || null,
          totalAmount: o.totalAmount || 0,
          paymentStatus: o.paymentStatus === 'PAID' ? 'PAID' : 'UNPAID',
          fulfillmentStatus: o.fulfillmentStatus === 'FULFILLED' ? 'FULFILLED' : 'NOT_STARTED',
          paymentMethod: o.paymentMethod || null,
          deliveryMethod: mapDelivery(o.deliveryMethod),
          guestAccessToken: o.guestAccessToken || o.id,
          idempotencyKey: o.idempotencyKey || o.id,
          gatewayRefId: o.gatewayRefId || null,
          vaNumber: o.vaNumber || null,
          vaBankCode: o.vaBankCode || null,
          vaBankName: o.vaBankName || null,
          paidAt: o.paidAt || null,
          fulfilledAt: o.fulfilledAt || null,
          createdAt: o.createdAt || new Date(),
          updatedAt: o.updatedAt || new Date(),
        },
        create: {
          id: o.id,
          invoiceNumber: o.invoiceNumber || o.id,
          userId: o.userId || null,
          customerName: o.customerName || null,
          customerEmail: o.customerEmail || null,
          customerPhone: o.customerPhone || null,
          targetDestination: o.targetDestination || '',
          category: mapCategory(o.category),
          subtotal: o.subtotal || 0,
          adminFee: o.adminFee || 0,
          discount: o.discount || 0,
          promoCode: o.promoCode || null,
          totalAmount: o.totalAmount || 0,
          paymentStatus: o.paymentStatus === 'PAID' ? 'PAID' : 'UNPAID',
          fulfillmentStatus: o.fulfillmentStatus === 'FULFILLED' ? 'FULFILLED' : 'NOT_STARTED',
          paymentMethod: o.paymentMethod || null,
          deliveryMethod: mapDelivery(o.deliveryMethod),
          guestAccessToken: o.guestAccessToken || o.id,
          idempotencyKey: o.idempotencyKey || o.id,
          gatewayRefId: o.gatewayRefId || null,
          vaNumber: o.vaNumber || null,
          vaBankCode: o.vaBankCode || null,
          vaBankName: o.vaBankName || null,
          paidAt: o.paidAt || null,
          fulfilledAt: o.fulfilledAt || null,
          createdAt: o.createdAt || new Date(),
          updatedAt: o.updatedAt || new Date(),
        },
      });
      oOk++;
    } catch (e) {
      oErr++;
      if (oErr <= 3) console.log(`   ❌ ${o.id}: ${e.message.substring(0, 80)}`);
    }
  }
  console.log(`   ✅ Berhasil: ${oOk}, Gagal: ${oErr}`);
  
  console.log('\n=== Selesai ===');
  console.log(`Products: ${await prisma.product.count()}`);
  console.log(`Users: ${await prisma.user.count()}`);
  console.log(`Orders: ${await prisma.order.count()}`);
  
  await mongoClient.close();
  await prisma.$disconnect();
}

syncData().catch(console.error);
