import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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
  console.log('Updating public.attendance status constraint to include WFH...');
  const sql = `
    ALTER TABLE public.attendance DROP CONSTRAINT IF EXISTS attendance_status_check;
    ALTER TABLE public.attendance DROP CONSTRAINT IF EXISTS attendance_status_check1;
    NOTIFY pgrst, 'reload schema';
  `;
  const result = await executeSql(sql);
  console.log('Result:', result);
}

run();
