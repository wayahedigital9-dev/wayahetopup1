import { PrismaClient } from '@prisma/client';
import { MongoClient } from 'mongodb';

const prisma = new PrismaClient();
const mongoUri = 'mongodb://127.0.0.1:27017/wayahetopup1';
const mongoClient = new MongoClient(mongoUri);

async function syncData() {
  console.log('=== Sync Data dari MongoDB ke PostgreSQL ===\n');
  
  await mongoClient.connect();
  const db = mongoClient.db('wayahetopup1');
  
  // 1. Sync Products
  console.log('1. Sync Products...');
  const mongoProducts = await db.collection('products').find().toArray();
  console.log(`   MongoDB products: ${mongoProducts.length}`);
  
  let synced = 0;
  let skipped = 0;
  
  for (const product of mongoProducts) {
    try {
      // Map MongoDB product to Prisma Product
      const variants = product.variants || [];
      
      await prisma.product.upsert({
        where: { id: product.id },
        update: {
          name: product.name,
          provider: product.provider,
          categoryId: product.categoryId,
          sku: product.sku,
          description: product.description,
          sellingPrice: product.sellingPrice,
          basePrice: product.basePrice || 0,
          supplierPrice: product.supplierPrice || 0,
          deliveryMethod: product.deliveryMethod || 'AUTOMATIC',
          isActive: product.isActive ?? true,
          stock: product.stock ?? 0,
          hasVariants: product.hasVariants ?? false,
          isManualCustom: product.isManualCustom ?? false,
          // Add new fields
          voucherCodes: product.voucherCodes || [],
          premiumType: product.premiumType || 'DIGITAL',
          voucherCode: product.voucherCode || null,
          voucherPassword: product.voucherPassword || null,
          serialNumber: product.serialNumber || null,
          targetDestination: product.targetDestination || null,
          networkLocation: product.networkLocation || null,
          customerNote: product.customerNote || null,
          promoCode: product.promoCode || null,
          promoPrice: product.promoPrice || 0,
          premiumNotes: product.premiumNotes || null,
          errorReason: product.errorReason || null,
          wifiSsid: product.wifiSsid || null,
          wifiLoginUrl: product.wifiLoginUrl || null,
        },
        create: {
          id: product.id,
          name: product.name,
          provider: product.provider,
          categoryId: product.categoryId,
          sku: product.sku,
          description: product.description,
          sellingPrice: product.sellingPrice,
          basePrice: product.basePrice || 0,
          supplierPrice: product.supplierPrice || 0,
          deliveryMethod: product.deliveryMethod || 'AUTOMATIC',
          isActive: product.isActive ?? true,
          stock: product.stock ?? 0,
          hasVariants: product.hasVariants ?? false,
          isManualCustom: product.isManualCustom ?? false,
          voucherCodes: product.voucherCodes || [],
          premiumType: product.premiumType || 'DIGITAL',
          voucherCode: product.voucherCode || null,
          voucherPassword: product.voucherPassword || null,
          serialNumber: product.serialNumber || null,
          targetDestination: product.targetDestination || null,
          networkLocation: product.networkLocation || null,
          customerNote: product.customerNote || null,
          promoCode: product.promoCode || null,
          promoPrice: product.promoPrice || 0,
          premiumNotes: product.premiumNotes || null,
          errorReason: product.errorReason || null,
          wifiSsid: product.wifiSsid || null,
          wifiLoginUrl: product.wifiLoginUrl || null,
        },
      });
      synced++;
    } catch (e) {
      console.log(`   ❌ Error product ${product.id}:`, e.message.substring(0, 50));
      skipped++;
    }
  }
  console.log(`   ✅ Synced: ${synced}, Skipped: ${skipped}`);
  
  // 2. Sync Users
  console.log('\n2. Sync Users...');
  const mongoUsers = await db.collection('users').find().toArray();
  console.log(`   MongoDB users: ${mongoUsers.length}`);
  
  let userSynced = 0;
  for (const user of mongoUsers) {
    try {
      await prisma.user.upsert({
        where: { id: user.id },
        update: {
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role || 'CUSTOMER',
          balance: user.balance || 0,
          isActive: user.isActive ?? true,
          telegramId: user.telegramId || null,
          lastLoginAt: user.lastLoginAt || null,
        },
        create: {
          id: user.id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role || 'CUSTOMER',
          balance: user.balance || 0,
          isActive: user.isActive ?? true,
          telegramId: user.telegramId || null,
          lastLoginAt: user.lastLoginAt || null,
        },
      });
      userSynced++;
    } catch (e) {
      console.log(`   ❌ Error user ${user.id}:`, e.message.substring(0, 50));
    }
  }
  console.log(`   ✅ Synced: ${userSynced}`);
  
  // 3. Sync Orders
  console.log('\n3. Sync Orders...');
  const mongoOrders = await db.collection('orders').find().toArray();
  console.log(`   MongoDB orders: ${mongoOrders.length}`);
  
  let orderSynced = 0;
  for (const order of mongoOrders) {
    try {
      await prisma.order.upsert({
        where: { id: order.id },
        update: {
          invoiceNumber: order.invoiceNumber,
          userId: order.userId,
          customerName: order.customerName,
          customerEmail: order.customerEmail,
          customerPhone: order.customerPhone,
          targetDestination: order.targetDestination,
          category: order.category,
          subtotal: order.subtotal,
          adminFee: order.adminFee || 0,
          discount: order.discount || 0,
          promoCode: order.promoCode,
          totalAmount: order.totalAmount,
          paymentStatus: order.paymentStatus,
          fulfillmentStatus: order.fulfillmentStatus,
          paymentMethod: order.paymentMethod,
          deliveryMethod: order.deliveryMethod || 'AUTOMATIC',
          guestAccessToken: order.guestAccessToken || order.id,
          idempotencyKey: order.idempotencyKey,
          gatewayRefId: order.gatewayRefId,
          vaNumber: order.vaNumber,
          vaBankCode: order.vaBankCode,
          vaBankName: order.vaBankName,
          vaPartnerReff: order.vaPartnerReff,
          paidAt: order.paidAt || null,
          fulfilledAt: order.fulfilledAt || null,
          createdAt: order.createdAt || new Date(),
          updatedAt: order.updatedAt || new Date(),
          paymentLink: order.paymentLink || null,
          qrString: order.qrString || null,
          fee: order.fee || 0,
          totalPayment: order.totalPayment || null,
          expiredAt: order.expiredAt || null,
          completedAt: order.completedAt || null,
          supplierRefId: order.supplierRefId || null,
          serialNumber: order.serialNumber || null,
          voucherCode: order.voucherCode || null,
          voucherPassword: order.voucherPassword || null,
          wifiSsid: order.wifiSsid || null,
          wifiLoginUrl: order.wifiLoginUrl || null,
          premiumNotes: order.premiumNotes || null,
          errorReason: order.errorReason || null,
        },
        create: {
          id: order.id,
          invoiceNumber: order.invoiceNumber,
          userId: order.userId,
          customerName: order.customerName,
          customerEmail: order.customerEmail,
          customerPhone: order.customerPhone,
          targetDestination: order.targetDestination,
          category: order.category,
          subtotal: order.subtotal,
          adminFee: order.adminFee || 0,
          discount: order.discount || 0,
          promoCode: order.promoCode,
          totalAmount: order.totalAmount,
          paymentStatus: order.paymentStatus,
          fulfillmentStatus: order.fulfillmentStatus,
          paymentMethod: order.paymentMethod,
          deliveryMethod: order.deliveryMethod || 'AUTOMATIC',
          guestAccessToken: order.guestAccessToken || order.id,
          idempotencyKey: order.idempotencyKey,
          gatewayRefId: order.gatewayRefId,
          vaNumber: order.vaNumber,
          vaBankCode: order.vaBankCode,
          vaBankName: order.vaBankName,
          vaPartnerReff: order.vaPartnerReff,
          paidAt: order.paidAt || null,
          fulfilledAt: order.fulfilledAt || null,
          createdAt: order.createdAt || new Date(),
          updatedAt: order.updatedAt || new Date(),
          paymentLink: order.paymentLink || null,
          qrString: order.qrString || null,
          fee: order.fee || 0,
          totalPayment: order.totalPayment || null,
          expiredAt: order.expiredAt || null,
          completedAt: order.completedAt || null,
          supplierRefId: order.supplierRefId || null,
          serialNumber: order.serialNumber || null,
          voucherCode: order.voucherCode || null,
          voucherPassword: order.voucherPassword || null,
          wifiSsid: order.wifiSsid || null,
          wifiLoginUrl: order.wifiLoginUrl || null,
          premiumNotes: order.premiumNotes || null,
          errorReason: order.errorReason || null,
        },
      });
      orderSynced++;
    } catch (e) {
      console.log(`   ❌ Error order ${order.id}:`, e.message.substring(0, 50));
    }
  }
  console.log(`   ✅ Synced: ${orderSynced}`);
  
  console.log('\n=== Sync Complete ===');
  const pgProducts = await prisma.product.count();
  const pgUsers = await prisma.user.count();
  const pgOrders = await prisma.order.count();
  
  console.log(`PostgreSQL products: ${pgProducts}`);
  console.log(`PostgreSQL users: ${pgUsers}`);
  console.log(`PostgreSQL orders: ${pgOrders}`);
  
  await mongoClient.close();
  await prisma.$disconnect();
}

syncData().catch(console.error);
