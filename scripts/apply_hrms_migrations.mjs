import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Read .env.local manually if needed
const envContent = fs.readFileSync(path.join(__dirname, '../.env.local'), 'utf8');
let accessToken = '';
for (const line of envContent.split('\n')) {
  if (line.startsWith('SUPABASE_ACCESS_TOKEN=')) {
    accessToken = line.split('=')[1].trim();
  }
}

const PROJECT_ID = 'cmiauuwpepzqbygzutkn';

async function executeSql(sql) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${PROJECT_ID}/database/query`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query: sql }),
  });

  const data = await res.json();
  if (!res.ok) {
    console.error('SQL Execution failed:', data);
    return { success: false, data };
  }
  return { success: true, data };
}

async function run() {
  console.log('Checking tables in database...');
  const checkRes = await executeSql(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public';`);
  console.log('Existing tables:', checkRes);

  const migrations = [
    'migration_hrms.sql',
    'migration_hrms_v2.sql',
    'migration_hrms_v3_complete.sql',
    'migration_hr_breaks.sql'
  ];

  for (const file of migrations) {
    const filePath = path.join(__dirname, '../supabase', file);
    if (fs.existsSync(filePath)) {
      console.log(`\n--- Applying ${file} ---`);
      const sql = fs.readFileSync(filePath, 'utf8');
      const result = await executeSql(sql);
      console.log(`Result for ${file}:`, result);
    }
  }

  // Reload PostgREST schema cache
  console.log('\n--- Reloading PostgREST Schema Cache ---');
  const reloadRes = await executeSql(`NOTIFY pgrst, 'reload schema';`);
  console.log('Reload result:', reloadRes);
}

run();
