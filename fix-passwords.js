const bcrypt = require('bcryptjs');
const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { 
    rejectUnauthorized: false,
    checkServerIdentity: () => undefined 
  },
});

async function updatePasswords() {
  try {
    console.log('🔐 Updating user passwords...\n');

    // Hash the password 'password123'
    const hashedPassword = await bcrypt.hash('password123', 10);
    console.log('Generated hash for password123:', hashedPassword);

    // Update all users
    const result = await pool.query(
      'UPDATE users SET password = $1',
      [hashedPassword]
    );

    console.log(`\n✅ Updated ${result.rowCount} users with new password`);
    console.log('\n📝 All users now have password: password123\n');

    // Show all users
    const users = await pool.query('SELECT id, name, email, role FROM users ORDER BY id');
    
    console.log('Current users:');
    console.log('─────────────────────────────────────────────────────────');
    users.rows.forEach(user => {
      console.log(`${user.id}. ${user.name.padEnd(20)} | ${user.email.padEnd(30)} | ${user.role}`);
    });
    console.log('─────────────────────────────────────────────────────────\n');

    await pool.end();
    process.exit(0);
  } catch (error) {
    console.error('❌ Error:', error);
    await pool.end();
    process.exit(1);
  }
}

updatePasswords();