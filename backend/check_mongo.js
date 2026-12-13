import { MongoClient } from 'mongodb';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function checkMongoDB() {
  const uri = process.env.MONGODB_URI || '';
  const dbName = process.env.MONGODB_DBNAME || 'wayahetopup';
  
  console.log('MongoDB URI:', uri ? uri.substring(0, 30) + '...' : 'NOT SET');
  console.log('Database name:', dbName);
  
  try {
    const client = new MongoClient(uri);
    await client.connect();
    const db = client.db(dbName);
    
    const collections = await db.listCollections().toArray();
    console.log('\n=== Collections in MongoDB ===');
    for (const coll of collections) {
      const count = await db.collection(coll.name).countDocuments();
      console.log(`${coll.name}: ${count} documents`);
    }
    
    // Check settings
    const settings = await db.collection('settings').findOne({ _id: 'app_settings' });
    console.log('\n=== App Settings ===');
    if (settings) {
      console.log('Settings found:', Object.keys(settings.data || {}).length, 'keys');
      const keyKeys = Object.keys(settings.data || {}).filter(k => k.includes('qiospay') || k.includes('digiflazz') || k.includes('pakasir'));
      console.log('Payment keys:', keyKeys.join(', '));
    } else {
      console.log('No app_settings found!');
    }
    
    await client.close();
    console.log('\n=== MongoDB OK ===');
  } catch (error) {
    console.error('MongoDB Error:', error.message);
  }
}

checkMongoDB();
