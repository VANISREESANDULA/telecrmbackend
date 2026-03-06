const cron = require('node-cron');
const { query, transaction } = require('../config/database');

// Auto-delete leads that exceed session limit
const autoDeleteLeads = async () => {
  try {
    console.log('🔄 Running auto-delete leads job...');

    const sessionLimit = parseInt(process.env.AUTO_DELETE_SESSION_LIMIT || '3');

    const result = await query(
      `DELETE FROM leads 
       WHERE session_count >= $1 AND status IN ('COLD', 'WARM')
       RETURNING id, name, session_count, status`,
      [sessionLimit]
    );

    if (result.rows.length > 0) {
      console.log(`✅ Auto-deleted ${result.rows.length} leads:`);
      result.rows.forEach(lead => {
        console.log(`   - Lead #${lead.id}: ${lead.name} (${lead.status}, ${lead.session_count} sessions)`);
      });
    } else {
      console.log('   No leads to delete');
    }

    return result.rows;
  } catch (error) {
    console.error('❌ Auto-delete leads error:', error);
    throw error;
  }
};

// Auto-reassign WARM and COLD leads
const autoReassignLeads = async () => {
  try {
    console.log('🔄 Running auto-reassign leads job...');

    const reassignedLeads = [];

    await transaction(async (client) => {
      // Get all WARM and COLD leads that need reassignment
      const leadsResult = await client.query(
        `SELECT DISTINCT l.* 
         FROM leads l
         WHERE l.status IN ('WARM', 'COLD') 
         AND l.session_count < $1
         AND NOT EXISTS (
           SELECT 1 FROM lead_assignments 
           WHERE lead_id = l.id AND is_active = true
         )
         AND EXISTS (
           SELECT 1 FROM lead_assignments
           WHERE lead_id = l.id AND is_active = false
         )`,
        [parseInt(process.env.AUTO_DELETE_SESSION_LIMIT || '3')]
      );

      console.log(`   Found ${leadsResult.rows.length} leads for reassignment`);

      for (const lead of leadsResult.rows) {
        // Find best available telecaller who hasn't been assigned this lead
        const telecallerResult = await client.query(
          `SELECT u.* 
           FROM users u
           WHERE u.role = 'TELECALLER' 
           AND u.is_active = true
           AND u.id NOT IN (
             SELECT user_id FROM lead_assignments WHERE lead_id = $1
           )
           AND (
             SELECT COUNT(*) FROM lead_assignments 
             WHERE user_id = u.id AND is_active = true
           ) < u.capacity
           ORDER BY u.performance_score DESC, u.experience_level DESC
           LIMIT 1`,
          [lead.id]
        );

        if (telecallerResult.rows.length > 0) {
          const telecaller = telecallerResult.rows[0];

          // Create new assignment
          await client.query(
            `INSERT INTO lead_assignments (lead_id, user_id, status_before) 
             VALUES ($1, $2, $3)`,
            [lead.id, telecaller.id, lead.status]
          );

          reassignedLeads.push({
            lead_id: lead.id,
            lead_name: lead.name,
            status: lead.status,
            assigned_to: telecaller.name,
            assigned_to_id: telecaller.id,
          });

          console.log(`   ✓ Reassigned Lead #${lead.id} (${lead.name}) to ${telecaller.name}`);
        } else {
          console.log(`   ✗ No available telecaller for Lead #${lead.id} (${lead.name})`);
        }
      }
    });

    console.log(`✅ Auto-reassigned ${reassignedLeads.length} leads`);
    return reassignedLeads;
  } catch (error) {
    console.error('❌ Auto-reassign leads error:', error);
    throw error;
  }
};

// Auto-assign HOT leads to sales associates
const autoAssignHotLeads = async () => {
  try {
    console.log('🔄 Running auto-assign HOT leads job...');

    const assignedLeads = [];

    await transaction(async (client) => {
      // Get all HOT leads that are not assigned to any sales associate
      const hotLeadsResult = await client.query(
        `SELECT l.* 
         FROM leads l
         WHERE l.status = 'HOT'
         AND NOT EXISTS (
           SELECT 1 FROM lead_assignments la
           JOIN users u ON la.user_id = u.id
           WHERE la.lead_id = l.id 
           AND u.role = 'SALES_ASSOCIATE'
           AND la.is_active = true
         )`
      );

      console.log(`   Found ${hotLeadsResult.rows.length} HOT leads for assignment`);

      for (const lead of hotLeadsResult.rows) {
        // Find best available sales associate
        const salesResult = await client.query(
          `SELECT u.* 
           FROM users u
           WHERE u.role = 'SALES_ASSOCIATE' 
           AND u.is_active = true
           AND (
             SELECT COUNT(*) FROM lead_assignments 
             WHERE user_id = u.id AND is_active = true
           ) < u.capacity
           ORDER BY u.performance_score DESC, u.experience_level DESC
           LIMIT 1`
        );

        if (salesResult.rows.length > 0) {
          const salesAssociate = salesResult.rows[0];

          // Create new assignment
          await client.query(
            `INSERT INTO lead_assignments (lead_id, user_id, status_before) 
             VALUES ($1, $2, $3)`,
            [lead.id, salesAssociate.id, lead.status]
          );

          assignedLeads.push({
            lead_id: lead.id,
            lead_name: lead.name,
            assigned_to: salesAssociate.name,
            assigned_to_id: salesAssociate.id,
          });

          console.log(`   ✓ Assigned HOT Lead #${lead.id} (${lead.name}) to ${salesAssociate.name}`);
        } else {
          console.log(`   ✗ No available sales associate for Lead #${lead.id} (${lead.name})`);
        }
      }
    });

    console.log(`✅ Auto-assigned ${assignedLeads.length} HOT leads to sales associates`);
    return assignedLeads;
  } catch (error) {
    console.error('❌ Auto-assign HOT leads error:', error);
    throw error;
  }
};

// Run all automation tasks
const runAutomation = async () => {
  try {
    console.log('\n═══════════════════════════════════════');
    console.log('🤖 Starting Automation Tasks');
    console.log('═══════════════════════════════════════');
    console.log(`Time: ${new Date().toISOString()}`);
    console.log('───────────────────────────────────────\n');

    // Step 1: Auto-assign HOT leads to sales associates
    await autoAssignHotLeads();
    console.log('');

    // Step 2: Auto-reassign WARM/COLD leads
    await autoReassignLeads();
    console.log('');

    // Step 3: Auto-delete leads exceeding session limit
    await autoDeleteLeads();

    console.log('\n───────────────────────────────────────');
    console.log('✅ Automation Tasks Completed');
    console.log('═══════════════════════════════════════\n');
  } catch (error) {
    console.error('❌ Automation error:', error);
  }
};

// Initialize cron jobs
const initializeAutomation = () => {
  const isEnabled = process.env.AUTO_REASSIGN_ENABLED === 'true';
  const cronSchedule = process.env.CRON_SCHEDULE || '0 */6 * * *'; // Default: every 6 hours

  if (!isEnabled) {
    console.log('⚠️  Automation is disabled. Set AUTO_REASSIGN_ENABLED=true to enable.');
    return;
  }

  console.log('🚀 Initializing automation...');
  console.log(`   Schedule: ${cronSchedule}`);

  // Schedule the cron job
  cron.schedule(cronSchedule, runAutomation, {
    scheduled: true,
    timezone: 'Asia/Kolkata', // Adjust timezone as needed
  });

  console.log('✅ Automation initialized successfully');

  // Run immediately on startup (optional)
  // setTimeout(runAutomation, 5000);
};

// Helper to auto-assign a single HOT lead immediately
const autoAssignHotLeadsForLead = async (client, leadId, leadName, leadStatus, assignedBy = null) => {
  try {
    const salesResult = await client.query(
      `SELECT u.* 
       FROM users u
       WHERE u.role = 'SALES_ASSOCIATE' 
       AND u.is_active = true
       AND (
         SELECT COUNT(*) FROM lead_assignments 
         WHERE user_id = u.id AND is_active = true
       ) < u.capacity
       ORDER BY u.performance_score DESC, u.experience_level DESC
       LIMIT 1`
    );

    if (salesResult.rows.length > 0) {
      const salesAssociate = salesResult.rows[0];
      await client.query(
        `INSERT INTO lead_assignments (lead_id, user_id, assigned_by, status_before, lead_name, user_name, is_active) 
         VALUES ($1, $2, $3, $4, $5, $6, true)`,
        [leadId, salesAssociate.id, assignedBy, leadStatus, leadName, salesAssociate.name]
      );
      console.log(`   ✓ Immediately assigned HOT Lead #${leadId} (${leadName}) to SA ${salesAssociate.name} by ${assignedBy || 'System'}`);
    }
  } catch (error) {
    console.error('Immediate HOT lead assignment error:', error);
  }
};

module.exports = {
  initializeAutomation,
  runAutomation,
  autoDeleteLeads,
  autoReassignLeads,
  autoAssignHotLeads,
  autoAssignHotLeadsForLead,
};
