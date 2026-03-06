// const { Pool } = require('pg');
// require('dotenv').config();

// // Database configuration
// const pool = new Pool({
//   connectionString: process.env.DATABASE_URL || undefined,
//   host: process.env.DATABASE_URL ? undefined : process.env.DB_HOST,
//   port: process.env.DATABASE_URL ? undefined : process.env.DB_PORT,
//   database: process.env.DATABASE_URL ? undefined : process.env.DB_NAME,
//   user: process.env.DATABASE_URL ? undefined : process.env.DB_USER,
//   password: process.env.DATABASE_URL ? undefined : process.env.DB_PASSWORD,
//   ssl: process.env.DATABASE_URL ? { rejectUnauthorized: false } : false,
//   max: 20,
//   idleTimeoutMillis: 30000,
//   connectionTimeoutMillis: 2000,
// });

// // Test database connection
// pool.on('connect', () => {
//   console.log('✅ Database connected successfully');
// });

// pool.on('error', (err) => {
//   console.error('❌ Unexpected database error:', err);
//   process.exit(-1);
// });

// // Query helper function
// const query = async (text, params) => {
//   const start = Date.now();
//   try {
//     const res = await pool.query(text, params);
//     const duration = Date.now() - start;
//     console.log('Executed query', { text, duration, rows: res.rowCount });
//     return res;
//   } catch (error) {
//     console.error('Database query error:', error);
//     throw error;
//   }
// };

// // Transaction helper
// const transaction = async (callback) => {
//   const client = await pool.connect();
//   try {
//     await client.query('BEGIN');
//     const result = await callback(client);
//     await client.query('COMMIT');
//     return result;
//   } catch (error) {
//     await client.query('ROLLBACK');
//     throw error;
//   } finally {
//     client.release();
//   }
// };

// module.exports = {
//   pool,
//   query,
//   transaction,
// };


const { Pool } = require('pg');
require('dotenv').config();

// Database configuration
const poolConfig = process.env.DATABASE_URL
  ? {
    connectionString: process.env.DATABASE_URL,
    ssl: {
      rejectUnauthorized: false,
    },
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  }
  : {
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 5432,
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  };

const pool = new Pool(poolConfig);

// Test database connection
pool.on('connect', () => {
  console.log('✅ Database connected successfully');
});

pool.on('error', (err) => {
  console.error('❌ Unexpected database error:', err);
  process.exit(-1);
});

// Query helper function
const query = async (text, params) => {
  const start = Date.now();
  try {
    const res = await pool.query(text, params);
    const duration = Date.now() - start;
    console.log('Executed query', { text, duration, rows: res.rowCount, params });
    return res;
  } catch (error) {
    console.error('Database query error:', { text, params, error });
    throw error;
  }
};

// Transaction helper
const transaction = async (callback) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

module.exports = {
  pool,
  query,
  transaction,
};
