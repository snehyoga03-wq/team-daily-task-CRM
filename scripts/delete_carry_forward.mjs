import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';

// Read anon key from .env.local
const envPath = path.join(process.cwd(), '.env.local');
const envContent = fs.readFileSync(envPath, 'utf8');
const anonKeyMatch = envContent.match(/NEXT_PUBLIC_SUPABASE_ANON_KEY=([^\n]+)/);
const anonKey = anonKeyMatch ? anonKeyMatch[1].trim() : '';

const supabaseUrl = 'https://cmiauuwpepzqbygzutkn.supabase.co';
const supabase = createClient(supabaseUrl, anonKey);

async function run() {
  const todayStr = new Date().toISOString().slice(0, 10);
  console.log(`Fetching active carry-forward tasks due before ${todayStr}...`);

  // Fetch all non-done tasks due before today
  const { data: tasks, error: fetchError } = await supabase
    .from('tasks')
    .select('id, title, is_recurring, source_task_id')
    .lt('due_date', todayStr)
    .neq('status', 'done');

  if (fetchError) {
    console.error('Error fetching tasks:', fetchError);
    return;
  }

  // Exclude recurring template tasks (is_recurring=true & source_task_id=null)
  const carryForwardTasks = (tasks || []).filter(t => !(t.is_recurring && !t.source_task_id));

  console.log(`Found ${carryForwardTasks.length} carry-forward tasks to delete.`);

  if (carryForwardTasks.length === 0) {
    console.log('No carry forward tasks found.');
    return;
  }

  const ids = carryForwardTasks.map(t => t.id);
  let deletedCount = 0;

  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50);
    const { error: deleteError } = await supabase
      .from('tasks')
      .delete()
      .in('id', batch);

    if (deleteError) {
      console.error('Error deleting batch:', deleteError);
    } else {
      deletedCount += batch.length;
      console.log(`Deleted ${deletedCount}/${ids.length} tasks...`);
    }
  }

  console.log(`\nSuccessfully deleted ${deletedCount} carry-forward tasks from database!`);
}

run();
