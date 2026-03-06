const { Pool } = require('pg');
const fs = require('fs');
require('dotenv').config();

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
});

async function run() {
    let output = '';
    const log = (msg) => { console.log(msg); output += msg + '\n'; };
    try {
        const countRes = await pool.query('SELECT COUNT(*) FROM leads');
        log('TOTAL LEADS: ' + countRes.rows[0].count);

        const recent = await pool.query('SELECT name, phone, status, created_at FROM leads ORDER BY created_at DESC LIMIT 50');
        log('RECENT 50:');
        recent.rows.forEach((r, i) => log(`${i + 1}. ${r.name} (${r.phone}) Status: ${r.status} Created: ${r.created_at}`));
    } catch (err) {
        log('ERROR: ' + err.message);
    } finally {
        fs.writeFileSync('diag_result.txt', output);
        await pool.end();
    }
}
run();
