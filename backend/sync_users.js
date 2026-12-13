import { PrismaClient } from '@prisma/client';
import { MongoClient } from 'mongodb';

const prisma = new PrismaClient();
const mongoUri = 'mongodb://127.0.0.1:27017/wayahetopup1';
const mongoClient = new MongoClient(mongoUri);

async function syncUsers() {
  console.log('=== Sync Users ===');
  
  await mongoClient.connect();
  const db = mongoClient.db('wayahetopup1');
  
  const users = await db.collection('users').find().toArray();
  console.log(`Total: ${users.length}`);
  
  // Track duplicates
  const phoneCount = {};
  for (const u of users) {
    const ph = u.phone || '';
    phoneCount[ph] = (phoneCount[ph] || 0) + 1;
  }
  
  let ok = 0, err = 0;
  
  for (const u of users) {
    try {
      let phone = u.phone || '';
      let email = u.email || '';
      
      // Handle duplicate phones
      if (phoneCount[phone] > 1) {
        const suffix = u.id.replace(/[^a-zA-Z0-9]/g, '').slice(-4);
        phone = phone + suffix;
        email = email.replace('@', `_${suffix}@`);
      }
      
      // Ensure email is unique too
      if (!email) {
        email = `user_${u.id}@local`;
      }
      
      await prisma.user.upsert({
        where: { phone },
        update: {
          name: u.name || 'User',
          email: email,
          phone: phone,
          role: u.role === 'ADMIN' ? 'ADMIN' : 'CUSTOMER',
        },
        create: {
          id: u.id,
          name: u.name || 'User',
          email: email,
          phone: phone,
          role: u.role === 'ADMIN' ? 'ADMIN' : 'CUSTOMER',
        },
      });
      ok++;
      console.log(`   ✅ ${u.id}: ${phone}`);
    } catch (e) {
      err++;
      console.log(`   ❌ ${u.id}: ${e.message.substring(0, 80)}`);
    }
  }
  
  console.log(`\n✅ Berhasil: ${ok}, Gagal: ${err}`);
  
  await mongoClient.close();
  await prisma.$disconnect();
}

syncUsers().catch(console.error);
