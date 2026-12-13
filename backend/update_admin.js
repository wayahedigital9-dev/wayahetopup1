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

async function updateAdminCredentials() {
  console.log('=== Update Admin Dashboard Credentials ===\n');
  
  const client = new MongoClient(MONGODB_URI);
  await client.connect();
  const db = client.db(DB_NAME);
  
  // Hash password
  const newPassword = 'ulum123';
  const hashedPassword = await bcrypt.hash(newPassword, 10);
  console.log('New password hashed (bcrypt)');
  
  // Update admin user
  const result = await db.collection('users').updateOne(
    { id: 'usr-admin-01' },
    {
      $set: {
        email: 'ulum',
        name: 'ulum',
        password: hashedPassword,
        updatedAt: new Date()
      }
    }
  );
  
  console.log(`Update result: ${result.modifiedCount} document(s) modified`);
  
  // Verify
  const updatedAdmin = await db.collection('users').findOne({ id: 'usr-admin-01' });
  console.log('\n=== Admin User After Update ===');
  console.log('ID: ' + updatedAdmin.id);
  console.log('Name: ' + updatedAdmin.name);
  console.log('Email: ' + updatedAdmin.email);
  console.log('Role: ' + updatedAdmin.role);
  console.log('Password hash: ' + updatedAdmin.password.substring(0, 20) + '...');
  
  // Test login
  const isMatch = await bcrypt.compare('ulum123', updatedAdmin.password);
  console.log('\n=== Login Test ===');
  console.log('Password "ulum123" valid: ' + isMatch);
  
  await client.close();
  console.log('\n✅ Admin credentials updated!');
}

updateAdminCredentials().catch(console.error);
