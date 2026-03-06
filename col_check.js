const { Pool } = require('pg');
require('dotenv').config({ path: 'backend/.env' });

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
});

async function run() {
    try {
        const res = await pool.query("SELECT * FROM lead_assignments LIMIT 1");
        console.log('Columns in lead_assignments:', Object.keys(res.rows[0] || {}).join(', '));

        // Test the converted leads query
        const userId = 2; // dummy
        const queryStr = `
      SELECT la_past.completed_at
      FROM lead_assignments la_past
      LIMIT 1
    `;
        await pool.query(queryStr);
        console.log('SQL Check: completed_at exists');
    } catch (err) {
        console.error('ERROR:', err.message);
    } finally {
        await pool.end();
    }
}
run();
