import { MongoClient } from 'mongodb';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/wayahetopup1';
const DB_NAME = 'wayahetopup1';

async function updateAdminSettings() {
  console.log('=== Update Admin Settings (for /api/admin/login) ===\n');
  
  const client = new MongoClient(MONGODB_URI);
  await client.connect();
  const db = client.db(DB_NAME);
  
  // Hash password
  const adminPassword = 'ulum123';
  const hashedPassword = await bcrypt.hash(adminPassword, 10);
  
  // Update settings
  const result = await db.collection('settings').updateOne(
    { _id: 'app_settings' },
    {
      $set: {
        adminUsername: 'ulum',
        adminPassword: hashedPassword,
        adminName: 'ulum',
        updatedAt: new Date()
      }
    },
    { upsert: true }
  );
  
  console.log(`Settings updated: ${result.upsertedCount > 0 ? 'inserted' : 'modified'}`);
  
  // Verify
  const settings = await db.collection('settings').findOne({ _id: 'app_settings' });
  if (settings?.data) {
    console.log('\n=== Admin Settings ===');
    console.log('adminUsername: ' + settings.data.adminUsername);
    console.log('adminName: ' + settings.data.adminName);
    console.log('Password hash: ' + settings.data.adminPassword.substring(0, 30) + '...');
    
    // Test
    const isValid = await bcrypt.compare('ulum123', settings.data.adminPassword);
    console.log('\nPassword "ulum123" valid: ' + isValid);
  }
  
  await client.close();
  console.log('\n✅ Admin settings updated!');
  console.log('\nNow you can login with:');
  console.log('  Username: ulum');
  console.log('  Password: ulum123');
}

updateAdminSettings().catch(console.error);
