const { Pool } = require('pg');
const path = require('path');
// Load .env from backend directory explicitly
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false,
  },
});

const migrate = async () => {
  const client = await pool.connect();
  try {
    console.log('🚀 Starting migration...');

    await client.query('BEGIN');

    // 1. Create Call Logs Table
    await client.query(`
      CREATE TABLE IF NOT EXISTS call_logs (
        id SERIAL PRIMARY KEY,
        lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        lead_name VARCHAR(255),
        user_name VARCHAR(255),
        status_before VARCHAR(50),
        status_after VARCHAR(50) NOT NULL,
        notes TEXT NOT NULL,
        call_date DATE DEFAULT CURRENT_DATE,
        call_time TIME DEFAULT CURRENT_TIME,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('✅ Created call_logs table');

    // 2. Create Bookings Table
    await client.query(`
      CREATE TABLE IF NOT EXISTS bookings (
        id SERIAL PRIMARY KEY,
        lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        booking_date DATE NOT NULL,
        booking_time TIME NOT NULL,
        location VARCHAR(255),
        notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('✅ Created bookings table');

    // 3. Add missing columns to Users (using simpler error handling blocks for existing columns)
    const alterUsers = [
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS experience_level INTEGER DEFAULT 0",
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS performance_score INTEGER DEFAULT 0",
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS capacity INTEGER DEFAULT 10"
    ];

    for (const query of alterUsers) {
      await client.query(query);
    }
    console.log('✅ Updated users table columns');

    // 4. Add missing columns to Lead Assignments
    const alterAssignments = [
      "ALTER TABLE lead_assignments ADD COLUMN IF NOT EXISTS status_before VARCHAR(50)",
      "ALTER TABLE lead_assignments ADD COLUMN IF NOT EXISTS status_after VARCHAR(50)",
      "ALTER TABLE lead_assignments ADD COLUMN IF NOT EXISTS notes TEXT",
      "ALTER TABLE lead_assignments ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE",
      "ALTER TABLE lead_assignments ADD COLUMN IF NOT EXISTS completed_at TIMESTAMP"
    ];

    for (const query of alterAssignments) {
      await client.query(query);
    }
    console.log('✅ Updated lead_assignments table columns');

    // 5. Add missing columns to Leads
    await client.query("ALTER TABLE leads ADD COLUMN IF NOT EXISTS session_count INTEGER DEFAULT 0");
    console.log('✅ Updated leads table columns');

    await client.query('COMMIT');
    console.log('✅ Migration completed successfully');
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Migration failed:', error);
  } finally {
    client.release();
    await pool.end();
  }
};

migrate();
