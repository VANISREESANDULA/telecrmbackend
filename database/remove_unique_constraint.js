const { query } = require('../config/database');

/**
 * Migration: Remove UNIQUE constraint from lead_assignments table
 * This allows the same lead to be assigned to the same telecaller multiple times
 */

async function removeUniqueConstraint() {
    try {
        console.log('Starting migration: Removing UNIQUE(lead_id, user_id) constraint...');

        // Drop the constraint
        await query(`
      ALTER TABLE lead_assignments 
      DROP CONSTRAINT IF EXISTS lead_assignments_lead_id_user_id_key;
    `);

        console.log('✓ Successfully removed UNIQUE constraint from lead_assignments');
        console.log('  Leads can now be assigned to the same user multiple times');

        process.exit(0);
    } catch (error) {
        console.error('✗ Migration failed:', error.message);
        process.exit(1);
    }
}

// Run migration
if (require.main === module) {
    removeUniqueConstraint();
}

module.exports = removeUniqueConstraint;
