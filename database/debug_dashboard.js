const { Pool } = require('pg');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const test = async () => {
  const client = await pool.connect();
  try {
    console.log('🔍 Starting Deep Debug...');

    // 1. Recent Activities (JOINs)
    console.log('1. Testing Recent Activities JOIN...');
    await client.query(`
      SELECT 
        la.id, la.assigned_at, la.completed_at, la.status_before, la.status_after,
        l.name as lead_name, u.name as user_name
      FROM lead_assignments la
      JOIN leads l ON la.lead_id = l.id
      JOIN users u ON la.user_id = u.id
      LIMIT 1
    `);
    console.log('✅ Recent Activities OK');

    // 2. Conversion Funnel (Aggr)
    console.log('2. Testing Conversion Funnel...');
    await client.query(`
      SELECT 
        COUNT(*) FILTER (WHERE status = 'NEW') as new_leads,
        ROUND(CAST(COUNT(*) AS DECIMAL) * 100 / NULLIF(COUNT(*), 0), 2) as rate
      FROM leads
    `);
    console.log('✅ Conversion Funnel OK');

    // 4. List ALL leads
    console.log('4. ALL Leads in DB:');
    const leads = await client.query('SELECT name, phone, status, created_at FROM leads ORDER BY created_at DESC');
    leads.rows.forEach((r, i) => {
      console.log(`${i + 1}. ${r.name} | ${r.phone} | ${r.status} | ${r.created_at}`);
    });
    console.log('Total:', leads.rows.length);

    const count = await client.query('SELECT COUNT(*) FROM leads');
    console.log('Total leads count:', count.rows[0].count);

    // 4. Test getLeads SQL structure
    console.log('4. Testing getLeads SQL...');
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
    const countRes = await client.query(`SELECT COUNT(*) ${whereClause}`);
    console.log('Count from query:', countRes.rows[0].count);

    const dataRes = await client.query(`
      SELECT l.*, 
             TO_CHAR(l.created_at, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as created_at,
             TO_CHAR(l.updated_at, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as updated_at
      ${whereClause} 
      ORDER BY l.created_at DESC 
      LIMIT 10 OFFSET 0
    `);
    console.log('Data rows:', dataRes.rows.length);
    if (dataRes.rows.length > 0) {
      console.log('First row name:', dataRes.rows[0].name);
      console.log('First row created_at:', dataRes.rows[0].created_at);
    }

    // 5. Test manual insert
    console.log('5. Testing manual INSERT...');
    const testPhone = '9999999999';
    await client.query('DELETE FROM leads WHERE phone = $1', [testPhone]);
    const insertRes = await client.query(
      "INSERT INTO leads (name, phone, email, source, status) VALUES ('Test Lead', '9999999999', 'test@test.com', 'Debug', 'NEW') RETURNING *"
    );
    console.log('Insert result ID:', insertRes.rows[0].id);

    const verifyRes = await client.query('SELECT * FROM leads WHERE phone = $1', [testPhone]);
    console.log('Verify count:', verifyRes.rows.length);
    console.log('Verify created_at:', verifyRes.rows[0].created_at);

    console.log('🎉 ALL QUERIES PASSED. The DB schema is correct.');

  } catch (error) {
    console.error('❌ SQL ERROR:', error.message);
    console.error('Detail:', error);
  } finally {
    client.release();
    pool.end();
  }
};

test();
