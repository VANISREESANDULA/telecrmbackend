const { query, transaction } = require('./config/database');
const fs = require('fs');

async function test() {
    try {
        const leadId = 31; // Integer
        const userId = 2; // Integer
        const status = 'WARM';
        const notes = 'test notes';

        console.log('Testing specific query causing error...');

        await transaction(async (client) => {
            const q = `UPDATE lead_assignments 
           SET status_after = $1::text, notes = COALESCE($2::text, notes), 
               completed_at = CASE WHEN $1::text IN ('HOT', 'COLD', 'BOOKED') THEN CURRENT_TIMESTAMP ELSE completed_at END
           WHERE lead_id = $3::integer AND user_id = $4::integer AND is_active = true`;
            const res = await client.query(q, [status, notes, leadId, userId]);
            console.log('Update Success!', res.rowCount);
        });

        fs.writeFileSync('err.txt', 'REPRODUCTION OK');
    } catch (err) {
        console.error('FAILED:', err);
        fs.writeFileSync('err.txt', 'ERROR: ' + err.message + '\n' + err.stack);
    } finally {
        process.exit(0);
    }
}

test();
