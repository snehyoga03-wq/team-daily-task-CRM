import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://cmiauuwpepzqbygzutkn.supabase.co';
const supabaseKey = 'sb_publishable_pDCkREj5YvRspHTOHxB2-A_ODVELfqy';
const supabase = createClient(supabaseUrl, supabaseKey);

async function testLeaveRequests() {
  const { data, error } = await supabase.from('leave_requests').select('*').limit(5);
  if (error) {
    console.error('Error fetching leave_requests:', error);
  } else {
    console.log('SUCCESS! leave_requests fetched successfully:', data);
  }
}

testLeaveRequests();
