const { Pool } = require('pg');
require('dotenv').config({ path: 'backend/.env' });

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
});

async function test() {
    try {
        const userId = 3; // Jane Telecaller

        console.log('--- Testing getTelecallerConvertedLeads logic ---');
        const q1 = `
      SELECT DISTINCT l.id, l.id as lead_id, l.name, l.phone, l.status, l.source,
             COALESCE(sa.name, 'Pending Assignment') as assigned_to_name, 
             sa.phone as assigned_to_phone,
             la_past.completed_at as transferred_at
      FROM lead_assignments la_past
      JOIN leads l ON la_past.lead_id = l.id
      LEFT JOIN lead_assignments la_current ON l.id = la_current.lead_id AND la_current.is_active = true
      LEFT JOIN users sa ON la_current.user_id = sa.id
      WHERE CAST(la_past.user_id AS TEXT) = $1::TEXT
      AND la_past.status_after IN ('HOT', 'BOOKED')
      ORDER BY la_past.completed_at DESC NULLS LAST
    `;
        const res1 = await pool.query(q1, [userId]);
        console.log('Converted leads found:', res1.rows.length);

        console.log('\n--- Testing getReminders logic ---');
        const q2 = `
      SELECT cl.*, l.id as id, l.id as lead_id, l.name as lead_name, l.phone as lead_phone
       FROM call_logs cl
       JOIN leads l ON cl.lead_id = l.id
       WHERE CAST(cl.user_id AS TEXT) = $1::TEXT 
       AND (cl.call_date > CURRENT_DATE OR (cl.call_date = CURRENT_DATE AND cl.call_time >= CURRENT_TIME))
       ORDER BY cl.call_date ASC, cl.call_time ASC
    `;
        const res2 = await pool.query(q2, [userId]);
        console.log('Reminders found:', res2.rows.length);

        console.log('\n--- Testing callHistory logic from dashboard ---');
        const q3 = `
      SELECT 
        l.id as id,
        l.id as lead_id,
        la.id as assignment_id,
        la.assigned_at,
        la.completed_at,
        la.status_before,
        la.status_after,
        la.notes,
        l.name as lead_name,
        l.phone as lead_phone,
        l.email as lead_email,
        l.session_count
      FROM lead_assignments la
      JOIN leads l ON la.lead_id = l.id
      WHERE CAST(la.user_id AS TEXT) = $1::TEXT AND la.is_active = false
      ORDER BY la.completed_at DESC
      LIMIT 20
    `;
        const res3 = await pool.query(q3, [userId]);
        console.log('Call history items:', res3.rows.length);
        if (res3.rows.length > 0) {
            console.log('Sample item (check id/lead_id):', {
                id: res3.rows[0].id,
                lead_id: res3.rows[0].lead_id,
                assignment_id: res3.rows[0].assignment_id
            });
        }

        console.log('\n✅ ALL SQL TESTS PASSED');
    } catch (err) {
        console.error('\n❌ SQL TEST FAILED:', err.message);
    } finally {
        await pool.end();
    }
}
test();
