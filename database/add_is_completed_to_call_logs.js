const { query } = require('../config/database');

async function migrate() {
    console.log('--- Starting Migration: Add is_completed to call_logs ---');
    try {
        await query(`
      ALTER TABLE call_logs 
      ADD COLUMN IF NOT EXISTS is_completed BOOLEAN DEFAULT false
    `);
        console.log('✅ Column is_completed added successfully (or already exists).');
    } catch (error) {
        console.error('❌ Migration failed:', error);
        process.exit(1);
    }
}

migrate().then(() => process.exit(0));
