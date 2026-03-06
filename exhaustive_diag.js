const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
});

async function run() {
    try {
        console.log('--- DB Check ---');
        const u = await pool.query('SELECT * FROM leads WHERE phone = $1', ['8888888888']);
        console.log('Existing with 8888888888:', u.rows.length);

        console.log('--- Simulating createLead ---');
        const name = 'Manual Test ' + Date.now();
        const phone = '8888888888';

        // Check duplicate
        const duplicate = await pool.query(`SELECT * FROM leads WHERE phone = $1`, [phone]);
        if (duplicate.rows.length > 0) {
            console.log('Found duplicate, skipping insert');
        } else {
            const res = await pool.query(
                `INSERT INTO leads (name, phone, status) VALUES ($1, $2, 'NEW') RETURNING *`,
                [name, phone]
            );
            console.log('Inserted Manual ID:', res.rows[0].id);
        }

        console.log('--- Simulating getLeads ---');
        const whereClause = `
      FROM (
        SELECT DISTINCT ON (phone) *
        FROM leads
        ORDER BY phone, 
                 CASE 
                  WHEN status = 'BOOKED' THEN 1
                  WHEN status = 'HOT' THEN 2
                  WHEN status = 'WARM' THEN 3
                  WHEN status = 'COLD' THEN 4
                  ELSE 5 
                 END ASC,
                 updated_at DESC
      ) l
      WHERE 1=1
    `;
        const final = await pool.query(`
      SELECT l.*, 
             TO_CHAR(l.created_at, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as created_at,
             TO_CHAR(l.updated_at, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as updated_at
      ${whereClause} 
      ORDER BY l.created_at DESC 
      LIMIT 10 OFFSET 0
    `);
        console.log('Final query returned rows:', final.rows.length);
        final.rows.forEach(r => console.log(`- ${r.name} (${r.phone}) Status: ${r.status}`));

    } catch (err) {
        console.error('ERROR:', err);
    } finally {
        await pool.end();
    }
}
run();
