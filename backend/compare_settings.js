import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { MongoClient } from 'mongodb';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });

async function compareSettings() {
  const uri = process.env.MONGODB_URI || '';
  const dbName = 'wayahetopup1';
  
  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db(dbName);
  
  const mongoSettings = await db.collection('settings').findOne({ _id: 'app_settings' });
  const mongoData = mongoSettings?.data || {};
  
  console.log('=== API Settings Comparison ===\n');
  
  console.log('--- Qiospay ---');
  console.log('MongoDB merchantCode:', mongoData.qiospayMerchantCode || 'EMPTY');
  console.log('.env merchantCode:', process.env.QIOSPAY_MERCHANT_CODE || 'EMPTY');
  console.log('MongoDB apiKey:', mongoData.qiospayApiKey ? '[SET]' : '[EMPTY]');
  console.log('.env apiKey:', process.env.QIOSPAY_API_KEY ? '[SET]' : '[EMPTY]');
  console.log('MongoDB merchantName:', mongoData.qiospayMerchantName || 'EMPTY');
  console.log('.env merchantName:', process.env.QIOSPAY_MERCHANT_NAME || 'EMPTY');
  
  console.log('\n--- Digiflazz ---');
  console.log('MongoDB username:', mongoData.digiflazzUsername || 'EMPTY');
  console.log('.env username:', process.env.DIGIFLAZZ_USERNAME || 'EMPTY');
  console.log('MongoDB apiKey:', mongoData.digiflazzApiKey ? '[SET]' : '[EMPTY]');
  console.log('.env apiKey:', process.env.DIGIFLAZZ_API_KEY ? '[SET]' : '[EMPTY]');
  
  console.log('\n--- Pakasir ---');
  console.log('MongoDB baseUrl:', mongoData.pakasirBaseUrl || 'EMPTY');
  console.log('.env baseUrl:', process.env.PAKASIR_BASE_URL || 'EMPTY');
  console.log('MongoDB apiKey:', mongoData.pakasirApiKey ? '[SET]' : '[EMPTY]');
  console.log('.env apiKey:', process.env.PAKASIR_API_KEY ? '[SET]' : '[EMPTY]');
  console.log('MongoDB merchantName:', mongoData.pakasirMerchantName || 'EMPTY');
  console.log('.env merchantName:', process.env.PAKASIR_MERCHANT_NAME || 'EMPTY');
  
  await client.close();
}

compareSettings();
