const { Pool } = require('pg');
require('dotenv').config({ path: 'backend/.env' });

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
});

pool.query('SELECT COUNT(*) FROM leads', (err, res) => {
    if (err) console.error('Error:', err);
    else console.log('Total leads:', res.rows[0].count);
    pool.end();
});
