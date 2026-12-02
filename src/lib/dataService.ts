import { supabase, DbTask, DbSubtask, DbLead, DbCalendarEvent, DbChannel, DbMessage, DbNotification, DbUser, DbAttendance, DbTeam } from './supabase';
import { fetchHrPolicySettings, calculateAttendanceStatus, calculateOvertimeHours, validateLunchBreakStart, logHrmsAudit, DEFAULT_HR_POLICY } from './hrmsService';

// ─── TASK METADATA FALLBACK (for remark, reason, completed_at, start_date, depends_on) ───

const TASK_META_START = '\n\n[[SY_META]]';
const TASK_META_END = '[[/SY_META]]';
let taskExtendedColsSupported: boolean | null = null;

function stripMetaFromDescription(desc?: string | null): string | null {
  if (!desc) return null;
  const startIdx = desc.indexOf('[[SY_META]]');
  if (startIdx === -1) return desc.trim() || null;
  const endIdx = desc.indexOf(TASK_META_END, startIdx);
  const before = desc.slice(0, startIdx);
  const after = endIdx !== -1 ? desc.slice(endIdx + TASK_META_END.length) : '';
  const cleaned = (before + after).trim();
  return cleaned || null;
}

function parseMetaObject(desc?: string | null): Record<string, any> {
  if (!desc) return {};
  const startIdx = desc.indexOf('[[SY_META]]');
  if (startIdx === -1) return {};
  const endIdx = desc.indexOf(TASK_META_END, startIdx);
  if (endIdx === -1) return {};
  const jsonStr = desc.slice(startIdx + '[[SY_META]]'.length, endIdx);
  try {
    const parsed = JSON.parse(jsonStr);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function normalizeTask(raw: any): DbTask {
  if (!raw) return raw;
  const meta = parseMetaObject(raw.description);
  const cleanDescription = stripMetaFromDescription(raw.description);

  return {
    ...raw,
    description: cleanDescription,
    remark: raw.remark ?? meta.remark ?? null,
    reason: raw.reason ?? meta.reason ?? null,
    completed_at: raw.completed_at ?? meta.completed_at ?? null,
    start_date: raw.start_date ?? meta.start_date ?? null,
    depends_on: raw.depends_on ?? meta.depends_on ?? [],
  } as DbTask;
}

function isMissingColumnError(error: any): boolean {
  const msg = String(error?.message || '').toLowerCase();
  return error?.code === 'PGRST204' || msg.includes('column') || msg.includes('schema cache');
}

function buildFallbackTaskPayload(updates: Partial<DbTask>, existingRawDescription?: string | null): Record<string, any> {
  const existingMeta = parseMetaObject(existingRawDescription);
  const nextMeta: Record<string, any> = { ...existingMeta };

  const metaFields: (keyof DbTask)[] = ['remark', 'reason', 'completed_at', 'start_date', 'depends_on'];
  for (const field of metaFields) {
    if (field in updates) {
      const val = updates[field];
      if (val === null || val === undefined || val === '' || (Array.isArray(val) && val.length === 0)) {
        delete nextMeta[field as string];
      } else {
        nextMeta[field as string] = val;
      }
    }
  }

  const baseDesc = 'description' in updates
    ? stripMetaFromDescription(updates.description)
    : stripMetaFromDescription(existingRawDescription);

  const hasMeta = Object.keys(nextMeta).length > 0;
  let packedDescription: string | null = baseDesc;
  if (hasMeta) {
    packedDescription = baseDesc
      ? `${baseDesc}${TASK_META_START}${JSON.stringify(nextMeta)}${TASK_META_END}`
      : `[[SY_META]]${JSON.stringify(nextMeta)}${TASK_META_END}`;
  }

  const fallbackPayload: Record<string, any> = { ...updates };
  if (hasMeta || 'description' in updates || metaFields.some((f) => f in updates)) {
    fallbackPayload.description = packedDescription;
  }

  delete fallbackPayload.start_date;
  delete fallbackPayload.depends_on;
  delete fallbackPayload.completed_at;
  delete fallbackPayload.remark;
  delete fallbackPayload.reason;

  return fallbackPayload;
}

// ─── TASKS ─────────────────────────────────────────────────────────

export async function fetchTasks() {
  const { data, error } = await supabase
    .from('tasks')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  
  const tasks = (data || []).map(normalizeTask);
  const getRank = (t: DbTask) => {
    const pattern = (t.recurrence_pattern || '').toLowerCase();
    const tags = (t.tags || []).map(tag => tag.toLowerCase());
    const title = (t.title || '').toLowerCase();
    if (pattern === 'daily' || tags.includes('daily') || title.includes('daily')) return 1;
    if (pattern === 'weekly' || tags.includes('weekly') || title.includes('weekly')) return 2;
    if (pattern === 'monthly' || tags.includes('monthly') || title.includes('monthly')) return 3;
    return 4;
  };

  return tasks.sort((a, b) => {
    const rankA = getRank(a);
    const rankB = getRank(b);
    if (rankA !== rankB) return rankA - rankB;
    return (a.order_index || 0) - (b.order_index || 0);
  });
}

// ─── RECURRING ENGINE HELPERS ───────────────────────────────────

export async function fetchRecurringTemplates(userId?: string) {
  let query = supabase
    .from('tasks')
    .select('*')
    .eq('is_recurring', true)
    .is('source_task_id', null);
  if (userId) {
    query = query.eq('assignee_id', userId);
  }
  const { data, error } = await query;
  if (error) throw error;
  return (data || []).map(normalizeTask);
}

export async function checkInstanceExists(sourceTaskId: string, dueDate: string): Promise<boolean> {
  const { count, error } = await supabase
    .from('tasks')
    .select('id', { count: 'exact', head: true })
    .eq('source_task_id', sourceTaskId)
    .eq('due_date', dueDate);
  if (error) throw error;
  return (count || 0) > 0;
}

export async function fetchTaskInstancesForDate(userId: string, dueDate: string) {
  const { data, error } = await supabase
    .from('tasks')
    .select('*')
    .eq('assignee_id', userId)
    .eq('due_date', dueDate);
  if (error) throw error;
  return (data || []).map(normalizeTask);
}

export async function fetchLeaveStatus(userId: string, date: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('attendance')
    .select('status')
    .eq('user_id', userId)
    .eq('date', date)
    .maybeSingle();
  if (error) return false;
  return data?.status === 'leave';
}

export async function fetchSubtasks(taskId: string) {
  const { data, error } = await supabase
    .from('subtasks')
    .select('*')
    .eq('task_id', taskId)
    .order('order_index');
  if (error) throw error;
  return data as DbSubtask[];
}

export async function createTask(task: Partial<DbTask>) {
  if (taskExtendedColsSupported !== false) {
    const { data, error } = await supabase
      .from('tasks')
      .insert(task)
      .select()
      .single();

    if (!error && data) {
      taskExtendedColsSupported = true;
      return normalizeTask(data);
    }
    if (error && !isMissingColumnError(error)) {
      throw error;
    }
    taskExtendedColsSupported = false;
  }

  const fallbackTask = buildFallbackTaskPayload(task);
  const res = await supabase.from('tasks').insert(fallbackTask).select().single();
  if (res.error) throw res.error;
  return normalizeTask(res.data);
}

export async function createTasksBatch(tasksList: Partial<DbTask>[]) {
  if (tasksList.length === 0) return [];

  if (taskExtendedColsSupported !== false) {
    const { data, error } = await supabase
      .from('tasks')
      .insert(tasksList)
      .select();

    if (!error && data) {
      taskExtendedColsSupported = true;
      return data.map(normalizeTask);
    }
    if (error && !isMissingColumnError(error)) {
      throw error;
    }
    taskExtendedColsSupported = false;
  }

  const fallbackPayloads = tasksList.map((t) => buildFallbackTaskPayload(t));
  const res = await supabase.from('tasks').insert(fallbackPayloads).select();
  if (res.error) throw res.error;
  return (res.data || []).map(normalizeTask);
}

export async function updateTask(id: string, updates: Partial<DbTask>) {
  if (taskExtendedColsSupported !== false) {
    const { data, error } = await supabase
      .from('tasks')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (!error && data) {
      taskExtendedColsSupported = true;
      return normalizeTask(data);
    }
    if (error && !isMissingColumnError(error)) {
      throw error;
    }
    taskExtendedColsSupported = false;
  }

  const { data: existingRow } = await supabase
    .from('tasks')
    .select('description')
    .eq('id', id)
    .maybeSingle();

  const fallbackUpdates = buildFallbackTaskPayload(updates, existingRow?.description);
  const res = await supabase.from('tasks').update(fallbackUpdates).eq('id', id).select().single();
  if (res.error) throw res.error;
  return normalizeTask(res.data);
}

export async function deleteTask(id: string) {
  const { error } = await supabase
    .from('tasks')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

export async function createSubtask(subtask: Partial<DbSubtask>) {
  const { data, error } = await supabase
    .from('subtasks')
    .insert(subtask)
    .select()
    .single();
  if (error) throw error;
  return data as DbSubtask;
}

export async function updateSubtask(id: string, updates: Partial<DbSubtask>) {
  const { data, error } = await supabase
    .from('subtasks')
    .update(updates)
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data as DbSubtask;
}

export async function deleteSubtask(id: string) {
  const { error } = await supabase
    .from('subtasks')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

export async function fetchTaskComments(taskId: string) {
  const { data, error } = await supabase
    .from('task_comments')
    .select('*, user:users(*)')
    .eq('task_id', taskId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data;
}

export async function createTaskComment(comment: { task_id: string; user_id: string; content: string }) {
  const { data, error } = await supabase
    .from('task_comments')
    .insert(comment)
    .select('*, user:users(*)')
    .single();
  if (error) throw error;
  return data;
}

export async function deleteTaskComment(id: string) {
  const { error } = await supabase
    .from('task_comments')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

// ─── CRM LEADS ─────────────────────────────────────────────────────

export async function fetchLeads() {
  const { data, error } = await supabase
    .from('crm_leads')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data as DbLead[];
}

export async function createLead(lead: Partial<DbLead>) {
  const { data, error } = await supabase
    .from('crm_leads')
    .insert(lead)
    .select()
    .single();
  if (error) throw error;
  return data as DbLead;
}

export async function updateLead(id: string, updates: Partial<DbLead>) {
  const { data, error } = await supabase
    .from('crm_leads')
    .update(updates)
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data as DbLead;
}

export async function deleteLead(id: string) {
  const { error } = await supabase
    .from('crm_leads')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

// ─── CALENDAR EVENTS ───────────────────────────────────────────────

export async function fetchEvents() {
  const { data, error } = await supabase
    .from('calendar_events')
    .select('*')
    .order('start_time', { ascending: true });
  if (error) throw error;
  return data as DbCalendarEvent[];
}

export async function createEvent(event: Partial<DbCalendarEvent>) {
  const { data, error } = await supabase
    .from('calendar_events')
    .insert(event)
    .select()
    .single();
  if (error) throw error;
  return data as DbCalendarEvent;
}

export async function updateEvent(id: string, updates: Partial<DbCalendarEvent>) {
  const { data, error } = await supabase
    .from('calendar_events')
    .update(updates)
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data as DbCalendarEvent;
}

export async function deleteEvent(id: string) {
  const { error } = await supabase
    .from('calendar_events')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

// ─── TEAM / USERS ──────────────────────────────────────────────────

export async function fetchTeamMembers() {
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('is_active', true)
    .order('full_name');
  if (error) throw error;
  return data as DbUser[];
}

export async function fetchAllUsers() {
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .order('full_name');
  if (error) throw error;
  return data as DbUser[];
}

export async function createUser(user: Partial<DbUser>) {
  const { data, error } = await supabase
    .from('users')
    .insert(user)
    .select()
    .single();
  if (error) throw error;
  return data as DbUser;
}

export async function updateUser(id: string, updates: Partial<DbUser>) {
  const { data, error } = await supabase
    .from('users')
    .update(updates)
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data as DbUser;
}

export async function deactivateUser(id: string) {
  const { data, error } = await supabase
    .from('users')
    .update({ is_active: false })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data as DbUser;
}

export async function reactivateUser(id: string) {
  const { data, error } = await supabase
    .from('users')
    .update({ is_active: true })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data as DbUser;
}

export async function fetchTeams() {
  const { data, error } = await supabase
    .from('teams')
    .select('*')
    .order('name');
  if (error) throw error;
  return data as DbTeam[];
}

export async function createTeam(team: Partial<DbTeam>) {
  const { data, error } = await supabase
    .from('teams')
    .insert(team)
    .select()
    .single();
  if (error) throw error;
  return data as DbTeam;
}

export async function updateTeam(id: string, updates: Partial<DbTeam>) {
  const { data, error } = await supabase
    .from('teams')
    .update(updates)
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data as DbTeam;
}

export async function deleteTeam(id: string) {
  const { error } = await supabase
    .from('teams')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

// ─── CHANNELS & MESSAGES ───────────────────────────────────────────

function normalizeChannel(ch: any): DbChannel {
  return {
    ...ch,
    is_group: ch.type !== 'direct',
    avatar_url: ch.avatar_url || null,
    admin_ids: ch.admin_ids || (ch.created_by ? [ch.created_by] : []),
    members: ch.members || [],
  } as DbChannel;
}

function normalizeMessage(msg: any): DbMessage & { userName?: string; userAvatar?: string } {
  const sender = msg.user;
  return {
    ...msg,
    attachments: Array.isArray(msg.attachments) ? msg.attachments : [],
    reactions: msg.reactions && typeof msg.reactions === 'object' ? msg.reactions : {},
    status: 'read',
    read_by: msg.read_by || {},
    userName: sender?.full_name || msg.userName,
    userAvatar: sender?.full_name?.charAt(0)?.toUpperCase() || msg.userAvatar || '?',
  };
}

export async function fetchChannels() {
  const { data, error } = await supabase
    .from('channels')
    .select('*')
    .order('name');
  if (error) throw error;
  return (data || []).map(normalizeChannel);
}

export async function createChannel(channel: {
  name: string;
  description?: string | null;
  type: 'public' | 'private' | 'direct';
  members: string[];
  created_by: string;
}) {
  const { data, error } = await supabase
    .from('channels')
    .insert({
      name: channel.name,
      description: channel.description ?? null,
      type: channel.type,
      members: channel.members,
      created_by: channel.created_by,
    })
    .select()
    .single();
  if (error) throw error;
  return normalizeChannel(data);
}

export async function findOrCreateDirectChannel(otherUserId: string, currentUserId: string) {
  const { data: existingList, error: fetchError } = await supabase
    .from('channels')
    .select('*')
    .eq('type', 'direct');
  if (fetchError) throw fetchError;

  const existing = (existingList || []).find((ch: any) => {
    const members: string[] = ch.members || [];
    if (otherUserId === currentUserId) {
      return members.length === 1 && members[0] === currentUserId;
    }
    return members.includes(otherUserId) && members.includes(currentUserId);
  });

  if (existing) {
    return normalizeChannel(existing);
  }

  const members = Array.from(new Set([otherUserId, currentUserId]));
  return createChannel({
    name: 'Direct Message',
    description: null,
    type: 'direct',
    members,
    created_by: currentUserId,
  });
}

export async function fetchMessages(channelId: string) {
  const { data, error } = await supabase
    .from('messages')
    .select('*, user:users(id, full_name, avatar_url)')
    .eq('channel_id', channelId)
    .order('created_at', { ascending: true })
    .limit(200);
  if (error) throw error;
  return (data || []).map(normalizeMessage);
}

export async function sendMessage(message: {
  channel_id: string;
  user_id: string;
  content: string;
  attachments?: string[];
  reply_to?: string | null;
}) {
  const { data, error } = await supabase
    .from('messages')
    .insert({
      channel_id: message.channel_id,
      user_id: message.user_id,
      content: message.content,
      attachments: message.attachments || [],
      reactions: {},
      reply_to: message.reply_to || null,
    })
    .select('*, user:users(id, full_name, avatar_url)')
    .single();
  if (error) throw error;
  return normalizeMessage(data);
}

export async function updateMessageReactions(messageId: string, reactions: Record<string, string[]>) {
  const { data, error } = await supabase
    .from('messages')
    .update({ reactions })
    .eq('id', messageId)
    .select('*, user:users(id, full_name, avatar_url)')
    .single();
  if (error) throw error;
  return normalizeMessage(data);
}

// ─── NOTIFICATIONS ─────────────────────────────────────────────────

export async function fetchNotifications(userId: string) {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return data as DbNotification[];
}

export async function markNotificationRead(id: string) {
  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('id', id);
  if (error) throw error;
}

export async function markAllNotificationsRead(userId: string) {
  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('user_id', userId)
    .eq('is_read', false);
  if (error) throw error;
}

export async function createNotification(notification: Partial<DbNotification>) {
  const { data, error } = await supabase
    .from('notifications')
    .insert(notification)
    .select()
    .single();
  if (error) throw error;
  return data as DbNotification;
}

// ─── ATTENDANCE ────────────────────────────────────────────────────

export function getTodayDateString(d: Date = new Date()) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export async function fetchUserTodayAttendance(userId: string) {
  const today = getTodayDateString();
  const { data, error } = await supabase
    .from('attendance')
    .select('*')
    .eq('user_id', userId)
    .eq('date', today)
    .maybeSingle();
  if (error && error.code !== 'PGRST116') throw error;
  return data as DbAttendance | null;
}

export async function fetchAttendance(date?: string) {
  let query = supabase.from('attendance').select('*');
  if (date) {
    query = query.eq('date', date);
  }
  const { data, error } = await query.order('date', { ascending: false });
  if (error) throw error;
  return data as DbAttendance[];
}

export async function checkIn(userId: string) {
  const now = new Date();
  const today = getTodayDateString(now);
  
  // Fetch HR policy and monthly late count for user with fallbacks
  let policy = DEFAULT_HR_POLICY;
  try {
    policy = await fetchHrPolicySettings();
  } catch (err) {
    console.warn('[checkIn] Could not fetch HR policy, using default policy:', err);
  }

  let monthlyLateCount = 0;
  try {
    const currentMonthPrefix = today.substring(0, 7);
    const { data: monthLates } = await supabase
      .from('attendance')
      .select('id')
      .eq('user_id', userId)
      .gte('date', `${currentMonthPrefix}-01`)
      .eq('status', 'late');

    monthlyLateCount = monthLates?.length || 0;
  } catch (err) {
    console.warn('[checkIn] Could not fetch monthly lates:', err);
  }

  const calc = calculateAttendanceStatus(now, monthlyLateCount, policy);

  const payload: Partial<DbAttendance> = {
    user_id: userId,
    date: today,
    check_in: now.toISOString(),
    status: calc.status as any,
    late_minutes: calc.lateMinutes,
    fine_amount: calc.fineAmount,
    notes: calc.note || null,
  };

  let resData: DbAttendance | null = null;
  let resError: any = null;

  // 1. Attempt primary upsert with full payload
  const primaryRes = await supabase
    .from('attendance')
    .upsert(payload, { onConflict: 'user_id,date' })
    .select()
    .single();

  resData = primaryRes.data as DbAttendance;
  resError = primaryRes.error;

  // Fallback A: If primary upsert failed (e.g. missing columns fine_amount, late_minutes, notes), try minimal payload
  if (resError) {
    console.warn('[checkIn] Primary upsert failed, trying minimal payload fallback:', resError.message);
    const basicPayload = {
      user_id: userId,
      date: today,
      check_in: now.toISOString(),
      status: calc.status as any,
    };
    
    const fallbackRes = await supabase
      .from('attendance')
      .upsert(basicPayload, { onConflict: 'user_id,date' })
      .select()
      .single();

    resData = fallbackRes.data as DbAttendance;
    resError = fallbackRes.error;
  }

  // Fallback B: If onConflict upsert failed (e.g. UNIQUE constraint missing), try query then update or insert
  if (resError) {
    console.warn('[checkIn] Upsert fallback failed, trying manual select then insert/update:', resError.message);
    try {
      const { data: existingRecord } = await supabase
        .from('attendance')
        .select('id')
        .eq('user_id', userId)
        .eq('date', today)
        .maybeSingle();

      if (existingRecord) {
        const updateRes = await supabase
          .from('attendance')
          .update({
            check_in: now.toISOString(),
            status: calc.status as any,
          })
          .eq('id', existingRecord.id)
          .select()
          .single();
        resData = updateRes.data as DbAttendance;
        resError = updateRes.error;
      } else {
        const insertRes = await supabase
          .from('attendance')
          .insert({
            user_id: userId,
            date: today,
            check_in: now.toISOString(),
            status: calc.status as any,
          })
          .select()
          .single();
        resData = insertRes.data as DbAttendance;
        resError = insertRes.error;
      }
    } catch (manualErr) {
      resError = manualErr;
    }
  }

  if (resError) {
    console.error('[checkIn] All check-in attempts failed:', resError);
    throw resError;
  }

  // Non-blocking notification & audit logging
  try {
    if (calc.fineAmount > 0 || calc.isLate) {
      await createNotification({
        user_id: userId,
        title: calc.fineAmount > 0 ? '⚠️ Late Deduction Applied' : '🟠 Late Check-In Marked',
        message: calc.note || `Checked in at ${now.toLocaleTimeString()}`,
        type: 'attendance_alert',
      });
    }
  } catch (notifErr) {
    console.warn('[checkIn] Failed to send notification:', notifErr);
  }

  try {
    await logHrmsAudit('Employee Check-In', userId, userId, `Checked in at ${now.toLocaleTimeString()}. Status: ${calc.status}`);
  } catch (auditErr) {
    console.warn('[checkIn] Failed to log HRMS audit:', auditErr);
  }

  return resData as DbAttendance;
}

export async function checkOut(userId: string) {
  const now = new Date();
  const today = getTodayDateString(now);
  
  let policy = DEFAULT_HR_POLICY;
  try {
    policy = await fetchHrPolicySettings();
  } catch (err) {
    console.warn('[checkOut] Could not fetch HR policy:', err);
  }
  const otHours = calculateOvertimeHours(now, policy);

  const updates: Partial<DbAttendance> = {
    check_out: now.toISOString(),
    status: 'checked_out',
    ot_hours: otHours,
  };

  let { data, error } = await supabase
    .from('attendance')
    .update(updates)
    .eq('user_id', userId)
    .eq('date', today)
    .select()
    .single();

  if (error) {
    console.warn('[checkOut] Primary update failed, trying minimal update fallback:', error.message);
    const basicUpdates = {
      check_out: now.toISOString(),
      status: 'checked_out',
    };
    const res = await supabase
      .from('attendance')
      .update(basicUpdates)
      .eq('user_id', userId)
      .eq('date', today)
      .select()
      .single();
    data = res.data;
    error = res.error;
  }

  if (error) throw error;

  // Create overtime request record if OT hours > 0
  if (otHours > 0) {
    try {
      await supabase.from('overtime_requests').insert({
        user_id: userId,
        date: today,
        hours: otHours,
        reason: `Automated post-closing overtime (${otHours} hrs)`,
        status: 'approved',
      });

      await createNotification({
        user_id: userId,
        title: '⏱️ Overtime Logged',
        message: `You completed ${otHours} hours of overtime today!`,
        type: 'overtime_alert',
      });
    } catch (otErr) {
      console.warn('[checkOut] Failed to record OT request or notification:', otErr);
    }
  }

  try {
    await logHrmsAudit('Employee Check-Out', userId, userId, `Checked out at ${now.toLocaleTimeString()}. OT: ${otHours} hrs`);
  } catch (auditErr) {
    console.warn('[checkOut] Failed to log HRMS audit:', auditErr);
  }

  return data as DbAttendance;
}

export async function updateAttendanceStatus(userId: string, status: DbAttendance['status']) {
  const today = new Date().toISOString().split('T')[0];
  
  const { data: existing, error: fetchError } = await supabase
    .from('attendance')
    .select('id')
    .eq('user_id', userId)
    .eq('date', today)
    .maybeSingle();
    
  if (fetchError) throw fetchError;
  
  let result;
  if (!existing) {
    const { data, error } = await supabase
      .from('attendance')
      .insert({ user_id: userId, date: today, status: status })
      .select()
      .single();
    if (error) throw error;
    result = data;
  } else {
    const { data, error } = await supabase
      .from('attendance')
      .update({ status: status })
      .eq('user_id', userId)
      .eq('date', today)
      .select()
      .single();
    if (error) throw error;
    result = data;
  }
  return result as DbAttendance;
}

export async function startBreak(userId: string) {
  const today = new Date().toISOString().split('T')[0];
  const now = new Date().toISOString();

  const policy = await fetchHrPolicySettings();
  await validateLunchBreakStart(userId, today, policy);

  // 1. Insert into attendance_logs
  const { data: logData, error: logError } = await supabase
    .from('attendance_logs')
    .insert({
      user_id: userId,
      date: today,
      action_type: 'break',
      started_at: now
    })
    .select()
    .single();

  if (logError) throw logError;

  // 2. Update attendance status
  const attData = await updateAttendanceStatus(userId, 'on_break');
  return { logData, attData };
}

export async function endBreak(userId: string) {
  const today = new Date().toISOString().split('T')[0];
  const now = new Date().toISOString();

  // 1. Find the active break log and update it
  const { data: activeLog, error: fetchError } = await supabase
    .from('attendance_logs')
    .select('id')
    .eq('user_id', userId)
    .eq('date', today)
    .eq('action_type', 'break')
    .is('ended_at', null)
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (fetchError) throw fetchError;

  let logData = null;
  if (activeLog) {
    const { data, error: updateError } = await supabase
      .from('attendance_logs')
      .update({ ended_at: now })
      .eq('id', activeLog.id)
      .select()
      .single();
    if (updateError) throw updateError;
    logData = data;
  }

  // 2. Update attendance status back to present
  const attData = await updateAttendanceStatus(userId, 'present');
  return { logData, attData };
}

export async function fetchBreakLogs(date: string) {
  const { data, error } = await supabase
    .from('attendance_logs')
    .select('*')
    .eq('date', date)
    .eq('action_type', 'break');
  if (error) throw error;
  return data;
}

// ─── REALTIME SUBSCRIPTIONS ────────────────────────────────────────

export function subscribeToTasks(callback: (payload: any) => void) {
  return supabase
    .channel('tasks-changes')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, callback)
    .subscribe();
}

export function subscribeToMessages(channelId: string, callback: (payload: any) => void) {
  return supabase
    .channel(`messages-${channelId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `channel_id=eq.${channelId}` }, callback)
    .subscribe();
}

export function subscribeToLeads(callback: (payload: any) => void) {
  return supabase
    .channel('leads-changes')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'crm_leads' }, callback)
    .subscribe();
}

export function subscribeToNotifications(userId: string, callback: (payload: any) => void) {
  return supabase
    .channel(`notifications-${userId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, callback)
    .subscribe();
}

// ensureSocialMediaDailyTasks removed — V2 recurring engine handles all generation

// ─── APP SETTINGS & WHATSAPP CONFIG ────────────────────────────────
export async function fetchAppSettings(key: string) {
  try {
    const { data, error } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', key)
      .maybeSingle();
    if (error) return null;
    return data?.value || null;
  } catch (err) {
    return null;
  }
}

export async function saveAppSettings(key: string, value: any) {
  try {
    const { data, error } = await supabase
      .from('app_settings')
      .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' })
      .select()
      .single();
    if (error) throw error;
    return data;
  } catch (err) {
    console.error('Failed to save app setting to Supabase:', err);
    throw err;
  }
}

// ─── HR MANAGEMENT ─────────────────────────────────────────────────

export const DEFAULT_HOLIDAYS = [
  { id: 'h1', name: "New Year's Day", date: '2026-01-01', type: 'public' },
  { id: 'h2', name: 'Makar Sankranti / Pongal', date: '2026-01-14', type: 'restricted' },
  { id: 'h3', name: 'Republic Day', date: '2026-01-26', type: 'public' },
  { id: 'h4', name: 'Maha Shivratri', date: '2026-02-15', type: 'restricted' },
  { id: 'h5', name: 'Holi', date: '2026-03-04', type: 'public' },
  { id: 'h6', name: 'Eid ul-Fitr', date: '2026-03-20', type: 'public' },
  { id: 'h7', name: 'Good Friday', date: '2026-04-03', type: 'public' },
  { id: 'h8', name: 'Independence Day', date: '2026-08-15', type: 'public' },
  { id: 'h9', name: 'Ganesh Chaturthi', date: '2026-09-14', type: 'public' },
  { id: 'h10', name: 'Gandhi Jayanti', date: '2026-10-02', type: 'public' },
  { id: 'h11', name: 'Dussehra (Vijayadashami)', date: '2026-10-20', type: 'public' },
  { id: 'h12', name: 'Diwali (Deepavali)', date: '2026-11-08', type: 'public' },
  { id: 'h13', name: 'Guru Nanak Jayanti', date: '2026-11-24', type: 'restricted' },
  { id: 'h14', name: 'Christmas Day', date: '2026-12-25', type: 'public' },
];

export async function fetchHolidays() {
  try {
    const { data, error } = await supabase.from('holidays').select('*').order('date', { ascending: true });
    if (error || !data || data.length === 0) {
      return DEFAULT_HOLIDAYS;
    }
    return data;
  } catch (err) {
    console.error('Error fetching holidays, returning defaults:', err);
    return DEFAULT_HOLIDAYS;
  }
}

export async function addHoliday(holiday: { date: string; name: string; type: string }) {
  try {
    const { data, error } = await supabase.from('holidays').insert(holiday).select().single();
    if (error) throw error;
    return data;
  } catch (err) {
    console.warn('Supabase insert failed, returning local holiday object:', err);
    return { id: `h_${Date.now()}`, ...holiday };
  }
}

export async function deleteHoliday(id: string) {
  try {
    const { error } = await supabase.from('holidays').delete().eq('id', id);
    if (error) console.warn('Supabase delete failed:', error);
  } catch (err) {
    console.warn('Error deleting holiday:', err);
  }
}

export async function fetchLeaveRequests() {
  try {
    const { data, error } = await supabase.from('leave_requests').select('*, user:users(*)').order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  } catch (err) {
    console.error('Error fetching leave requests:', err);
    return [];
  }
}

export async function createLeaveRequest(request: any) {
  const { data, error } = await supabase.from('leave_requests').insert(request).select().single();
  if (error) throw error;
  return data;
}

export async function updateLeaveRequestStatus(id: string, status: string, approvedBy: string) {
  const { data, error } = await supabase
    .from('leave_requests')
    .update({ status, approved_by: approvedBy, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function fetchLatePolicySettings() {
  const { data, error } = await supabase.from('late_policy_settings').select('*').limit(1).maybeSingle();
  if (error) throw error;
  return data;
}

export async function updateLatePolicySettings(id: string, updates: any) {
  const { data, error } = await supabase.from('late_policy_settings').update(updates).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

export async function fetchAllAttendanceData() {
  // Fetch all attendance for HR History grid
  const { data, error } = await supabase
    .from('attendance')
    .select('*, user:users(*)')
    .order('date', { ascending: false })
    .limit(500);
  if (error) throw error;
  return data;
}

export async function fetchUserAttendanceHistory(userId: string) {
  const { data, error } = await supabase
    .from('attendance')
    .select('*, user:users(*)')
    .eq('user_id', userId)
    .order('date', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function updateAttendanceRecord(id: string, updates: Partial<DbAttendance>) {
  const { data, error } = await supabase
    .from('attendance')
    .update(updates)
    .eq('id', id)
    .select('*, user:users(*)')
    .single();
  if (error) throw error;
  return data;
}

export async function createAttendanceRecord(record: Partial<DbAttendance>) {
  const { data, error } = await supabase
    .from('attendance')
    .upsert(record, { onConflict: 'user_id,date' })
    .select('*, user:users(*)')
    .single();
  if (error) throw error;
  return data;
}

// Export HRMS V2 Services
export * from './hrmsService';

if (typeof window !== 'undefined') {
  (window as any).dataService = {
    checkIn,
    checkOut,
    createAttendanceRecord,
    fetchAllAttendanceData,
    fetchAttendance,
  };
}



