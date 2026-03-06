require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const { query } = require('../config/database');

const migrate = async () => {
    try {
        console.log('Starting migration: Adding phone column to users table...');

        await query(`
            ALTER TABLE users 
            ADD COLUMN IF NOT EXISTS phone VARCHAR(20)
        `);

        console.log('Migration successful: phone column added to users table');
        process.exit(0);
    } catch (error) {
        console.error('Migration failed:', error);
        process.exit(1);
    }
};

migrate();
