import { MongoClient } from 'mongodb';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || '';
const SUPABASE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/wayahetopup1';
const DB_NAME = 'wayahetopup1';

async function migrateSupabaseToMongo() {
  console.log('=== Migrate Supabase to MongoDB ===\n');
  
  // Connect to Supabase
  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
  
  // Connect to MongoDB
  const mongoClient = new MongoClient(MONGODB_URI);
  await mongoClient.connect();
  const db = mongoClient.db(DB_NAME);
  
  // 1. Get all tables from Supabase
  console.log('1. Getting tables from Supabase...');
  const { data: tables, error } = await supabase
    .from('information_schema.tables')
    .select("table_name")
    .eq('table_schema', 'public');
  
  if (error) {
    console.error('Error getting tables:', error.message);
    return;
  }
  
  const tableNames = tables?.map(t => t.table_name).filter(t => !t.startsWith('_')) || [];
  console.log(`   Found ${tableNames.length} tables: ${tableNames.join(', ')}`);
  
  // 2. Migrate each table
  for (const tableName of tableNames) {
    console.log(`\n2. Migrating table: ${tableName}`);
    
    // Get count from Supabase
    const { count, error: countError } = await supabase
      .from(tableName)
      .select('*', { count: 'exact', head: true });
    
    if (countError) {
      console.log(`   ❌ Error counting: ${countError.message}`);
      continue;
    }
    
    console.log(`   Supabase records: ${count || 0}`);
    
    // Get all data from Supabase
    const { data: records, error: dataError } = await supabase
      .from(tableName)
      .select('*')
      .limit(1000); // Limit for safety
    
    if (dataError) {
      console.log(`   ❌ Error fetching: ${dataError.message}`);
      continue;
    }
    
    if (!records || records.length === 0) {
      console.log(`   ✓ No records to migrate`);
      continue;
    }
    
    console.log(`   Records to migrate: ${records.length}`);
    
    // Transform and insert to MongoDB
    const mongoRecords = records.map(r => ({
      ...r,
      _supabase_table: tableName,
      _migrated_at: new Date()
    }));
    
    try {
      if (mongoRecords.length > 0) {
        // Use table name as collection name
        const collectionName = tableName.toLowerCase();
        await db.collection(collectionName).insertMany(mongoRecords, { ordered: false });
        const mongoCount = await db.collection(collectionName).countDocuments();
        console.log(`   ✅ Migrated to MongoDB ${collectionName}: ${mongoCount} records`);
      }
    } catch (e) {
      console.log(`   ❌ Error: ${e.message.substring(0, 100)}`);
    }
  }
  
  console.log('\n=== Migration Complete ===');
  
  // Summary
  const collections = await db.listCollections().toArray();
  console.log('\nMongoDB collections after migration:');
  for (const coll of collections) {
    const count = await db.collection(coll.name).countDocuments();
    console.log(`   ${coll.name}: ${count}`);
  }
  
  await mongoClient.close();
}

migrateSupabaseToMongo().catch(console.error);
