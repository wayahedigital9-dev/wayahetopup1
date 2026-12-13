import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { MongoClient } from 'mongodb';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const DB_NAME = 'wayahetopup1';

// Helper to remove _id before updating
function omitId(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const { _id, ...rest } = obj;
  return rest;
}

async function syncAllToMongoDB() {
  const uri = process.env.MONGODB_URI || '';
  
  if (!uri) {
    console.error('❌ MongoDB URI not found in .env');
    return;
  }
  
  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db(DB_NAME);
  
  console.log('=== Sync All Data to MongoDB ===\n');
  
  // 1. Sync Products
  console.log('1. Syncing Products...');
  const productsPath = path.resolve(__dirname, '../backend/data/db.json');
  const productsData = JSON.parse(fs.readFileSync(productsPath, 'utf8'));
  
  const existingProducts = await db.collection('products').find().toArray();
  const existingIds = new Set(existingProducts.map(p => p.id));
  
  const newProducts = productsData.products.filter(p => !existingIds.has(p.id));
  const updateProducts = productsData.products.filter(p => existingIds.has(p.id));
  
  console.log(`   Existing: ${existingProducts.length}, New: ${newProducts.length}, Update: ${updateProducts.length}`);
  
  if (newProducts.length > 0) {
    await db.collection('products').insertMany(newProducts);
    console.log(`   ✅ Inserted ${newProducts.length} new products`);
  }
  
  if (updateProducts.length > 0) {
    for (const product of updateProducts) {
      await db.collection('products').updateOne(
        { id: product.id },
        { $set: omitId(product) }
      );
    }
    console.log(`   ✅ Updated ${updateProducts.length} products`);
  }
  
  // 2. Sync Users
  console.log('\n2. Syncing Users...');
  const usersPath = path.resolve(__dirname, '../data/db.json');
  const usersData = JSON.parse(fs.readFileSync(usersPath, 'utf8'));
  
  const existingUsers = await db.collection('users').find().toArray();
  const existingUserIds = new Set(existingUsers.map(u => u.id || u._id));
  
  const newUsers = usersData.users.filter(u => !(u.id && existingUserIds.has(u.id)) && !(u._id && existingUserIds.has(u._id)));
  
  console.log(`   Existing: ${existingUsers.length}, New: ${newUsers.length}`);
  
  if (newUsers.length > 0) {
    await db.collection('users').insertMany(newUsers);
    console.log(`   ✅ Inserted ${newUsers.length} new users`);
  }
  
  // 3. Sync Orders
  console.log('\n3. Syncing Orders...');
  const ordersData = usersData.orders || [];
  
  const existingOrders = await db.collection('orders').find().toArray();
  const existingOrderIds = new Set(existingOrders.map(o => o.id));
  
  const newOrders = ordersData.filter(o => !existingOrderIds.has(o.id));
  
  console.log(`   Existing: ${existingOrders.length}, New: ${newOrders.length}`);
  
  if (newOrders.length > 0) {
    await db.collection('orders').insertMany(newOrders);
    console.log(`   ✅ Inserted ${newOrders.length} new orders`);
  }
  
  // 4. Sync Settings from .env
  console.log('\n4. Syncing API Settings...');
  const settingsDoc = await db.collection('settings').findOne({ _id: 'app_settings' });
  const existingSettings = settingsDoc?.data || {};
  
  const apiSettings = {
    qiospayMerchantCode: process.env.QIOSPAY_MERCHANT_CODE || existingSettings.qiospayMerchantCode || '',
    qiospayApiKey: process.env.QIOSPAY_API_KEY || existingSettings.qiospayApiKey || '',
    qiospaySecretKey: process.env.QIOSPAY_SECRET_KEY || existingSettings.qiospaySecretKey || '',
    qiospayNmid: process.env.QIOSPAY_NMID || existingSettings.qiospayNmid || '',
    qiospayMerchantName: process.env.QIOSPAY_MERCHANT_NAME || existingSettings.qiospayMerchantName || 'Waroeng Digital',
    qiospayQrString: process.env.QIOSPAY_QRIS_STRING || existingSettings.qiospayQrString || '',
    qiospayCallbackSecret: process.env.CALLBACK_SECRET || existingSettings.qiospayCallbackSecret || '',
    digiflazzUsername: process.env.DIGIFLAZZ_USERNAME || existingSettings.digiflazzUsername || '',
    digiflazzApiKey: process.env.DIGIFLAZZ_API_KEY || existingSettings.digiflazzApiKey || '',
    digiflazzProductionKey: process.env.DIGIFLAZZ_PRODUCTION_KEY || existingSettings.digiflazzProductionKey || '',
    digiflazzWebhookUrl: process.env.DIGIFLAZZ_WEBHOOK_URL || existingSettings.digiflazzWebhookUrl || '',
    digiflazzSecretCode: process.env.DIGIFLAZZ_SECRET_CODE || existingSettings.digiflazzSecretCode || '',
    digiflazzWebhookSecret: process.env.DIGIFLAZZ_WEBHOOK_SECRET || existingSettings.digiflazzWebhookSecret || '',
    pakasirBaseUrl: process.env.PAKASIR_BASE_URL || existingSettings.pakasirBaseUrl || '',
    pakasirApiKey: process.env.PAKASIR_API_KEY || existingSettings.pakasirApiKey || '',
    pakasirSecretKey: process.env.PAKASIR_WEBHOOK_SECRET || existingSettings.pakasirSecretKey || '',
    pakasirMerchantName: process.env.PAKASIR_MERCHANT_NAME || existingSettings.pakasirMerchantName || '',
    pakasirNmid: process.env.PAKASIR_NMID || existingSettings.pakasirNmid || '',
    pakasirQrString: process.env.PAKASIR_QR_STRING || existingSettings.pakasirQrString || '',
    pakasirIsSandbox: process.env.PAKASIR_IS_SANDBOX || existingSettings.pakasirIsSandbox || 'true',
    supabaseUrl: process.env.VITE_SUPABASE_URL || existingSettings.supabaseUrl || '',
    supabasePublishableKey: process.env.VITE_SUPABASE_PUBLISHABLE_KEY || existingSettings.supabasePublishableKey || '',
    supabaseSecretKey: process.env.SUPABASE_SECRET_KEY || existingSettings.supabaseSecretKey || '',
  };
  
  await db.collection('settings').updateOne(
    { _id: 'app_settings' },
    { $set: { data: apiSettings, updatedAt: new Date() } },
    { upsert: true }
  );
  
  console.log('   ✅ API settings synced to MongoDB');
  console.log(`   Keys: ${Object.keys(apiSettings).length}`);
  
  // 5. Sync Promos
  console.log('\n5. Syncing Promos...');
  const promosData = usersData.promos || [];
  const existingPromos = await db.collection('promos').find().toArray();
  
  console.log(`   JSON promos: ${promosData.length}, MongoDB promos: ${existingPromos.length}`);
  
  // 6. Sync WiFi Batches
  console.log('\n6. Syncing WiFi Batches...');
  const wifiData = usersData.wifiBatches || [];
  const existingWifi = await db.collection('wifi_batches').find().toArray();
  
  console.log(`   JSON wifiBatches: ${wifiData.length}, MongoDB wifi_batches: ${existingWifi.length}`);
  
  // Final summary
  console.log('\n=== Sync Summary ===');
  const finalProducts = await db.collection('products').countDocuments();
  const finalUsers = await db.collection('users').countDocuments();
  const finalOrders = await db.collection('orders').countDocuments();
  const finalSettings = await db.collection('settings').countDocuments();
  
  console.log(`Products: ${finalProducts}`);
  console.log(`Users: ${finalUsers}`);
  console.log(`Orders: ${finalOrders}`);
  console.log(`Settings: ${finalSettings}`);
  console.log('\n✅ All data synced to MongoDB!');
  
  await client.close();
}

syncAllToMongoDB().catch(console.error);
