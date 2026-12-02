import pg from 'pg';

const { Client } = pg;

async function main() {
  const client = new Client({
    host: 'localhost',
    port: 5432,
    user: 'postgres',
    password: '1234',
    database: 'postgres'
  });

  try {
    console.log('Connecting to PostgreSQL with user postgres...');
    await client.connect();
    console.log('✅ Connected successfully to PostgreSQL server!');

    const res = await client.query('SELECT version();');
    console.log('PostgreSQL Version:', res.rows[0].version);

    // Check if etms database exists
    const checkDb = await client.query("SELECT 1 FROM pg_database WHERE datname = 'etms';");
    if (checkDb.rowCount === 0) {
      console.log('Creating database etms...');
      await client.query('CREATE DATABASE etms;');
      console.log('✅ Database "etms" created successfully!');
    } else {
      console.log('ℹ️ Database "etms" already exists.');
    }

    await client.end();
  } catch (err) {
    console.error('❌ Connection error:', err.message);
    process.exit(1);
  }
}

main();
