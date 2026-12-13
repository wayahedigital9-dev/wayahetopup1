import { MongoClient } from 'mongodb';
import bcrypt from 'bcryptjs';

async function updateAdminInSettingsData() {
  console.log('=== Update Admin Settings (move to data object) ===\n');
  
  const client = new MongoClient('mongodb://127.0.0.1:27017/wayahetopup1');
  await client.connect();
  const db = client.db('wayahetopup1');
  
  // Hash password
  const adminPassword = 'ulum123';
  const hashedPassword = await bcrypt.hash(adminPassword, 10);
  
  // Get current settings
  const settings = await db.collection('settings').findOne({ _id: 'app_settings' });
  
  if (settings) {
    // Put admin credentials INSIDE data object
    const data = settings.data || {};
    
    data.adminUsername = 'ulum';
    data.adminPassword = hashedPassword;
    data.adminName = 'ulum';
    
    // Update the document
    await db.collection('settings').updateOne(
      { _id: 'app_settings' },
      { $set: { data: data, updatedAt: new Date() } }
    );
    
    console.log('✅ Admin credentials moved to settings.data');
    
    // Verify
    const updated = await db.collection('settings').findOne({ _id: 'app_settings' });
    console.log('\n=== Verify ===');
    console.log('data.adminUsername:', updated?.data?.adminUsername);
    console.log('data.adminName:', updated?.data?.adminName);
    console.log('data.adminPassword:', updated?.data?.adminPassword ? '(hashed)' : '(NOT SET)');
    
    const isValid = await bcrypt.compare('ulum123', updated?.data?.adminPassword || '');
    console.log('Password valid:', isValid);
  }
  
  await client.close();
}

updateAdminInSettingsData().catch(console.error);
