const { query, pool } = require('./config/database');

async function run() {
    try {
        console.log('--- Lead Statistics ---');
        const counts = await query('SELECT status, COUNT(*) FROM leads GROUP BY status');
        console.log('Leads by Status:', counts.rows);

        const total = await query('SELECT COUNT(*) FROM leads');
        console.log('Total Leads (All Time):', total.rows[0].count);

        const recent = await query('SELECT name, status, created_at FROM leads ORDER BY id DESC LIMIT 10');
        console.log('Recent 10 Leads:', JSON.stringify(recent.rows, null, 2));

        const assignments = await query('SELECT l.name, la.is_active FROM lead_assignments la JOIN leads l ON la.lead_id = l.id WHERE l.status = \'NEW\'');
        console.log('Assignments for NEW leads:', assignments.rows);

        const newLeadsCount = await query(`
            SELECT COUNT(*) FROM leads 
            WHERE TRIM(UPPER(status)) = 'NEW' 
            AND NOT EXISTS (SELECT 1 FROM lead_assignments la WHERE la.lead_id = leads.id AND la.is_active = true)
        `);
        console.log('Unassigned NEW Leads Count:', newLeadsCount.rows[0].count);

    } catch (e) {
        console.error('ERROR:', e.message);
    } finally {
        await pool.end();
    }
}
run();
