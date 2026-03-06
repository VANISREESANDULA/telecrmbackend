const { Pool } = require('pg');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, 'backend/.env') });

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
});

async function test() {
    try {
        const res = await pool.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'lead_assignments'");
        console.log('Columns in lead_assignments:', res.rows.map(r => r.column_name).join(', '));

        const res2 = await pool.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'leads'");
        console.log('Columns in leads:', res2.rows.map(r => r.column_name).join(', '));
    } catch (err) {
        console.error('FAILED:', err.message);
    } finally {
        await pool.end();
    }
}

test();
