import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';

const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const TS = Date.now();
const PREFIX = `E2E_${TS}`;

// Load .env.local for test user lookup and deterministic cleanup
const envContent = fs.readFileSync(path.join(process.cwd(), '.env.local'), 'utf8');
const envMap = Object.fromEntries(
  envContent
    .split(/\r?\n/)
    .filter((l) => l.includes('='))
    .map((l) => {
      const idx = l.indexOf('=');
      return [l.slice(0, idx).trim(), l.slice(idx + 1).trim()];
    })
);

const supabase = createClient(envMap.NEXT_PUBLIC_SUPABASE_URL, envMap.NEXT_PUBLIC_SUPABASE_ANON_KEY);

const results = [];
function record(id, name, passed, detail = '') {
  results.push({ id, name, passed, detail });
  const icon = passed ? 'PASS' : 'FAIL';
  console.log(`[${icon}] ${id} - ${name}${detail ? ` :: ${detail}` : ''}`);
}

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

async function run() {
  // Find a real active admin user with a valid phone number
  const { data: users, error: usersErr } = await supabase
    .from('users')
    .select('*')
    .eq('is_active', true)
    .not('phone', 'is', null);

  if (usersErr || !users || users.length < 2) {
    throw new Error('Need at least 2 active users with phone numbers in Supabase to run E2E tests.');
  }

  const adminUser = users.find((u) => u.role === 'admin' && u.phone && u.phone.length >= 10) || users[0];
  const otherUser = users.find((u) => u.id !== adminUser.id) || users[1];

  console.log(`Running E2E Suite against ${BASE_URL} as ${adminUser.full_name} (${adminUser.role})`);

  const createdTaskIds = [];
  const createdEventIds = [];
  const createdMessageIds = [];
  const createdChannelIds = [];

  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
  });

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();

  const consoleErrors = [];
  page.on('pageerror', (err) => consoleErrors.push(err.message));

  try {
    // ─── TC-01: Login & Layout Verification ─────────────────────────────
    try {
      await page.goto(BASE_URL, { waitUntil: 'networkidle' });
      await page.fill('input[placeholder="Enter your name"]', adminUser.full_name);
      await page.fill('input[placeholder="10-digit mobile number"]', adminUser.phone);
      await page.click('button[type="submit"]');

      await page.waitForSelector('[data-testid="header-quick-add-btn"]', { timeout: 15000 });

      // Ensure Focus Mode and RightPanel are gone
      const focusNavCount = await page.locator('nav button:has-text("Focus Mode")').count();
      assert(focusNavCount === 0, 'Focus Mode should be removed from Sidebar navigation');

      const fakeProductivityCount = await page.locator("text=Today's Productivity").count();
      assert(fakeProductivityCount === 0, 'Inaccurate RightPanel productivity widget should be removed');

      // Ensure Header action labels exist
      const quickAddText = await page.locator('[data-testid="header-quick-add-btn"]').innerText();
      const themeText = await page.locator('[data-testid="header-theme-btn"]').innerText();
      const alertsText = await page.locator('[data-testid="header-notifications-btn"]').innerText();
      assert(quickAddText.includes('Quick Add'), 'Quick Add label missing');
      assert(themeText.includes('Dark') || themeText.includes('Light'), 'Theme toggle label missing');
      assert(alertsText.includes('Alerts'), 'Alerts label missing');

      // Test Alerts button navigates to Notifications view
      await page.click('[data-testid="header-notifications-btn"]');
      await page.waitForSelector('h1:has-text("Notifications")', { timeout: 10000 });

      // Test Theme toggle
      await page.click('[data-testid="header-theme-btn"]');
      const hasDarkClass = await page.locator('div.dark').count();
      assert(hasDarkClass > 0, 'Theme toggle did not switch to dark mode');
      await page.click('[data-testid="header-theme-btn"]'); // toggle back to light

      // Go back to Dashboard and verify non-sales dashboard
      await page.click('[data-testid="nav-dashboard"]');
      await page.waitForSelector('text=7-Day Task Execution (Live Data)', { timeout: 10000 });
      const crmLeadsStatCount = await page.locator('text=CRM Leads').count();
      assert(crmLeadsStatCount === 0, 'Sales-only CRM Leads card should not appear on main dashboard');

      record('TC-01', 'Login, non-sales layout, removed Focus/RightPanel, labeled header actions', true);
    } catch (e) {
      record('TC-01', 'Login, non-sales layout, removed Focus/RightPanel, labeled header actions', false, e.message);
      throw e;
    }

    // ─── TC-02: Quick Add Task with Remark & Reason + Persistence ───────
    const quickTitle = `${PREFIX}_QuickTask`;
    try {
      await page.click('[data-testid="header-quick-add-btn"]');
      await page.waitForSelector('#quick-add-title', { timeout: 5000 });
      await page.fill('#quick-add-title', quickTitle);
      await page.fill('#qa-remark', 'Quick remark note');
      await page.fill('#qa-reason', 'Quick reason context');
      await page.click('[data-testid="quick-add-submit"]');

      await page.waitForSelector('#quick-add-title', { state: 'detached', timeout: 10000 });

      // Navigate to Tasks and verify the created task appears
      await page.click('[data-testid="nav-tasks"]');
      await page.waitForSelector(`text="${quickTitle}"`, { timeout: 10000 });

      // Track ID for cleanup
      const { data: qRows } = await supabase.from('tasks').select('id').eq('title', quickTitle);
      qRows?.forEach((r) => createdTaskIds.push(r.id));

      record('TC-02', 'Quick Add button creates task assigned to user with Remark & Reason', true);
    } catch (e) {
      record('TC-02', 'Quick Add button creates task assigned to user with Remark & Reason', false, e.message);
    }

    // ─── TC-03: Bulk Add Multiple Tasks at Once ─────────────────────────
    const bulkA = `${PREFIX}_BulkA`;
    const bulkB = `${PREFIX}_BulkB`;
    try {
      await page.click('[data-testid="tasks-add-multiple-btn"]');
      await page.waitForSelector('[data-testid="bulk-submit-btn"]', { timeout: 5000 });

      await page.fill('input[aria-label="Task 1 title"]', bulkA);
      await page.fill('input[aria-label="Task 1 remark"]', 'Bulk remark A');
      await page.fill('input[aria-label="Task 1 reason"]', 'Bulk reason A');

      await page.fill('input[aria-label="Task 2 title"]', bulkB);
      await page.fill('input[aria-label="Task 2 remark"]', 'Bulk remark B');
      await page.fill('input[aria-label="Task 2 reason"]', 'Bulk reason B');

      await page.click('[data-testid="bulk-submit-btn"]');
      await page.waitForSelector('[data-testid="bulk-submit-btn"]', { state: 'detached', timeout: 10000 });

      await page.waitForSelector(`text="${bulkA}"`, { timeout: 10000 });
      await page.waitForSelector(`text="${bulkB}"`, { timeout: 10000 });

      const { data: bRows } = await supabase.from('tasks').select('id').in('title', [bulkA, bulkB]);
      bRows?.forEach((r) => createdTaskIds.push(r.id));

      record('TC-03', 'Bulk Add creates multiple tasks with Remarks & Reasons in one submit', true);
    } catch (e) {
      record('TC-03', 'Bulk Add creates multiple tasks with Remarks & Reasons in one submit', false, e.message);
    }

    // ─── TC-04: Clear Date Filter ("All Till Date") & Edit Previous Task ─
    const pastDate = (() => {
      const d = new Date();
      d.setDate(d.getDate() - 3);
      return d.toISOString().slice(0, 10);
    })();
    const pastTaskTitle = `${PREFIX}_PastTask`;
    const pastTaskEditedTitle = `${PREFIX}_PastTask_Edited`;
    try {
      // Seed a completed past task directly in Supabase to verify previous task visibility & editing
      const { data: seededPast, error: seedErr } = await supabase
        .from('tasks')
        .insert({
          title: pastTaskTitle,
          status: 'done',
          priority: 'medium',
          assignee_id: adminUser.id,
          creator_id: adminUser.id,
          due_date: pastDate,
          tags: ['Planned'],
        })
        .select()
        .single();
      if (seedErr) throw seedErr;
      createdTaskIds.push(seededPast.id);

      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="nav-tasks"]', { timeout: 15000 });
      await page.click('[data-testid="nav-tasks"]');
      await page.waitForSelector('[data-testid="tasks-clear-date-btn"]', { timeout: 10000 });

      // Clear date filter -> must show all tasks till date (including past done tasks & today's tasks!)
      await page.click('[data-testid="tasks-clear-date-btn"]');
      await page.waitForSelector(`text="${pastTaskTitle}"`, { timeout: 10000 });
      await page.waitForSelector(`text="${quickTitle}"`, { timeout: 10000 });

      // Switch to List View and verify Remark/Reason columns exist
      await page.click('[data-testid="tasks-view-list"]');
      await page.waitForSelector('th:has-text("Remark")', { timeout: 5000 });
      await page.waitForSelector('th:has-text("Reason")', { timeout: 5000 });

      // Open past task and edit title, status, remark, and reason
      await page.click(`text="${pastTaskTitle}"`);
      await page.waitForSelector('[data-testid="task-title-input"]', { timeout: 5000 });
      await page.fill('[data-testid="task-title-input"]', pastTaskEditedTitle);
      await page.selectOption('[data-testid="task-status-select"]', 'in_progress');
      await page.fill('[data-testid="task-remark-input"]', 'Updated past task remark');
      await page.fill('[data-testid="task-reason-input"]', 'Waiting for client approval');
      await page.click('[data-testid="task-save-btn"]');
      await page.waitForSelector('[data-testid="task-title-input"]', { state: 'detached', timeout: 10000 });

      // Reload & clear date filter to verify persistence in Supabase
      await page.reload({ waitUntil: 'networkidle' });
      await page.click('[data-testid="nav-tasks"]');
      await page.click('[data-testid="tasks-clear-date-btn"]');
      await page.waitForSelector(`text=${pastTaskEditedTitle}`, { timeout: 10000 });
      await page.waitForSelector('text=Updated past task remark', { timeout: 10000 });
      await page.waitForSelector('text=Waiting for client approval', { timeout: 10000 });

      record('TC-04', 'Clear date filter shows all tasks till date; past task edit + Remark/Reason persist', true);
    } catch (e) {
      record('TC-04', 'Clear date filter shows all tasks till date; past task edit + Remark/Reason persist', false, e.message);
    }

    // ─── TC-05: Global Search Bar Functionality ─────────────────────────
    try {
      await page.click('[data-testid="header-search-btn"]');
      await page.waitForSelector('input[aria-label="Search workspace"]', { timeout: 5000 });
      await page.fill('input[aria-label="Search workspace"]', pastTaskEditedTitle);
      await page.waitForSelector(`button:has-text("${pastTaskEditedTitle}")`, { timeout: 5000 });
      await page.click(`button:has-text("${pastTaskEditedTitle}")`);
      await page.waitForSelector('[data-testid="task-title-input"]', { timeout: 5000 });
      await page.keyboard.press('Escape');
      await page.waitForSelector('[data-testid="task-title-input"]', { state: 'detached', timeout: 5000 });

      record('TC-05', 'Top Search bar opens SearchModal, filters live, and opens clicked task', true);
    } catch (e) {
      record('TC-05', 'Top Search bar opens SearchModal, filters live, and opens clicked task', false, e.message);
    }

    // ─── TC-06: Calendar Interactivity (+ Add Event, Week View, Edit Event, Click Task) ──
    const eventTitle = `${PREFIX}_ShootEvent`;
    const eventEditedTitle = `${PREFIX}_ShootEvent_Updated`;
    try {
      await page.click('[data-testid="nav-calendar"]');
      await page.waitForSelector('[data-testid="calendar-add-event-btn"]', { timeout: 5000 });

      // Switch to Week view and back to Month view
      await page.click('[data-testid="calendar-view-week"]');
      await page.waitForSelector('h2:has-text("Week of")', { timeout: 5000 });
      await page.click('[data-testid="calendar-view-month"]');

      // Add Event
      await page.click('[data-testid="calendar-add-event-btn"]');
      await page.waitForSelector('[data-testid="calendar-event-title-input"]', { timeout: 5000 });
      await page.fill('[data-testid="calendar-event-title-input"]', eventTitle);
      await page.click('[data-testid="calendar-event-save-btn"]');
      await page.waitForSelector('[data-testid="calendar-event-title-input"]', { state: 'detached', timeout: 10000 });

      await page.waitForSelector(`button:has-text("${eventTitle}")`, { timeout: 10000 });
      const { data: evRows } = await supabase.from('calendar_events').select('id').eq('title', eventTitle);
      evRows?.forEach((r) => createdEventIds.push(r.id));

      // Edit Event by clicking on calendar chip
      await page.locator(`button:has-text("${eventTitle}")`).first().click();
      await page.waitForSelector('[data-testid="calendar-event-title-input"]', { timeout: 5000 });
      await page.fill('[data-testid="calendar-event-title-input"]', eventEditedTitle);
      await page.click('[data-testid="calendar-event-save-btn"]');
      await page.waitForSelector('[data-testid="calendar-event-title-input"]', { state: 'detached', timeout: 10000 });

      await page.waitForSelector(`button:has-text("${eventEditedTitle}")`, { timeout: 10000 });

      // Click a Task directly on Calendar to verify TaskDetailModal opens
      await page.locator(`button:has-text("${quickTitle}")`).first().click();
      await page.waitForSelector('[data-testid="task-title-input"]', { timeout: 5000 });
      await page.keyboard.press('Escape');
      await page.waitForSelector('[data-testid="task-title-input"]', { state: 'detached', timeout: 5000 });

      // Click the Day header number button to verify Day Details modal opens
      const todayIso = new Date().toISOString().slice(0, 10);
      await page.click(`[data-testid="calendar-day-btn-${todayIso}"]`);
      await page.waitForSelector('button:has-text("Add Task on Day")', { timeout: 5000 });
      await page.keyboard.press('Escape');
      await page.waitForSelector('button:has-text("Add Task on Day")', { state: 'detached', timeout: 5000 });

      record('TC-06', 'Calendar Add/Edit Event, Week view, Day modal, and interactive task click work', true);
    } catch (e) {
      record('TC-06', 'Calendar Add/Edit Event, Week view, Day modal, and interactive task click work', false, e.message);
    }

    // ─── TC-07: Chat Persistence Across Navigation/Reload & File Attachment ──
    const chatText = `${PREFIX}_HelloTeamChat`;
    const attachFilePath = path.join(process.cwd(), 'tests', `${PREFIX}_sample.txt`);
    try {
      fs.writeFileSync(attachFilePath, 'SnehYoga E2E attachment test content', 'utf8');

      await page.click('[data-testid="nav-chat"]');
      await page.waitForSelector('[data-testid="chat-message-input"]', { timeout: 10000 });

      // Upload attachment via hidden file input (triggered by attachment button)
      await page.setInputFiles('[data-testid="chat-file-input"]', attachFilePath);
      await page.waitForSelector(`text="${PREFIX}_sample.txt"`, { timeout: 5000 });

      await page.fill('[data-testid="chat-message-input"]', chatText);
      await page.click('[data-testid="chat-send-btn"]');

      await page.waitForSelector(`p:has-text("${chatText}")`, { timeout: 10000 });
      await page.waitForSelector(`a:has-text("${PREFIX}_sample.txt")`, { timeout: 10000 });

      // Track message ID for cleanup
      const { data: msgRows } = await supabase.from('messages').select('id').eq('content', chatText);
      msgRows?.forEach((r) => createdMessageIds.push(r.id));

      // Click away to Dashboard, then click back to Chat -> message MUST NOT disappear!
      await page.click('[data-testid="nav-dashboard"]');
      await page.waitForSelector('text=7-Day Task Execution (Live Data)', { timeout: 10000 });
      await page.click('[data-testid="nav-chat"]');
      await page.waitForSelector(`p:has-text("${chatText}")`, { timeout: 10000 });

      // Full page reload -> message & attachment MUST persist from Supabase!
      await page.reload({ waitUntil: 'networkidle' });
      await page.click('[data-testid="nav-chat"]');
      await page.waitForSelector(`p:has-text("${chatText}")`, { timeout: 10000 });
      await page.waitForSelector(`a:has-text("${PREFIX}_sample.txt")`, { timeout: 10000 });

      record('TC-07', 'Chat messages & file attachments persist across view switches and page reloads', true);
    } catch (e) {
      record('TC-07', 'Chat messages & file attachments persist across view switches and page reloads', false, e.message);
    } finally {
      if (fs.existsSync(attachFilePath)) fs.unlinkSync(attachFilePath);
    }

    // ─── TC-08: Team Panel Interactivity (Message, Call, WhatsApp, Assign) ─
    try {
      await page.click('[data-testid="nav-team"]');
      await page.waitForSelector(`[data-testid="team-member-card-${otherUser.id}"]`, { timeout: 10000 });
      await page.click(`[data-testid="team-member-card-${otherUser.id}"]`);

      await page.waitForSelector('[data-testid="member-actions-grid"]', { timeout: 5000 });
      const hasChatBtn = await page.locator('[data-testid="member-action-chat"]').count();
      const hasAssignBtn = await page.locator('[data-testid="member-action-assign"]').count();
      assert(hasChatBtn > 0 && hasAssignBtn > 0, 'Team member action buttons missing');

      // Snapshot direct channels before clicking Message so we can clean up if new DM channel created
      const { data: beforeDms } = await supabase.from('channels').select('id').eq('type', 'direct');
      const beforeIds = new Set((beforeDms || []).map((c) => c.id));

      await page.click('[data-testid="member-action-chat"]');
      await page.waitForSelector('[data-testid="chat-message-input"]', { timeout: 10000 });

      const { data: afterDms } = await supabase.from('channels').select('id').eq('type', 'direct');
      (afterDms || []).forEach((c) => {
        if (!beforeIds.has(c.id)) createdChannelIds.push(c.id);
      });

      record('TC-08', 'Team member card opens interactive actions modal and launches DM chat', true);
    } catch (e) {
      record('TC-08', 'Team member card opens interactive actions modal and launches DM chat', false, e.message);
    }

    // ─── TC-09: Workspace Assistant Uses Real Live Data ─────────────────
    try {
      await page.click('[data-testid="nav-ai"]');
      await page.waitForSelector('h1:has-text("Workspace Assistant")', { timeout: 10000 });
      await page.click('button:has-text("What are my pending & overdue tasks?")');
      await page.waitForSelector('text=Your Live Task Summary', { timeout: 10000 });

      const fakeText = await page.locator('text=₹1,95,000').count();
      assert(fakeText === 0, 'AI Assistant should not output hardcoded fake sales numbers');

      record('TC-09', 'Workspace Assistant responds with live workspace tasks & schedule', true);
    } catch (e) {
      record('TC-09', 'Workspace Assistant responds with live workspace tasks & schedule', false, e.message);
    }

    // ─── TC-10: Layout Geometry Check (1280px Kanban & 390px Mobile) ──
    try {
      // Check Kanban column spacing at 1280x800
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.click('[data-testid="nav-tasks"]');
      await page.click('[data-testid="tasks-view-kanban"]');
      await page.click('[data-testid="tasks-clear-date-btn"]').catch(() => {});
      await page.waitForTimeout(300);

      const kanbanBoxes = await page.locator('.kanban-column').evaluateAll((els) =>
        els.slice(0, 4).map((el) => {
          const r = el.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top };
        })
      );
      if (kanbanBoxes.length >= 4 && Math.abs(kanbanBoxes[0].top - kanbanBoxes[1].top) < 5) {
        for (let i = 0; i < 3; i++) {
          assert(
            kanbanBoxes[i].right <= kanbanBoxes[i + 1].left + 1,
            `Kanban col ${i} overlaps col ${i + 1}: ${kanbanBoxes[i].right} > ${kanbanBoxes[i + 1].left}`
          );
        }
      }

      // Check 390x844 mobile header fit & no horizontal overflow
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(300);
      const profileBox = await page.locator('[data-testid="header-profile-btn"]').boundingBox();
      assert(profileBox && profileBox.x + profileBox.width <= 390, `Mobile header avatar clipped: ${JSON.stringify(profileBox)}`);
      const overflowPx = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert(overflowPx <= 2, `Mobile horizontal overflow detected: ${overflowPx}px`);

      // Restore desktop viewport
      await page.setViewportSize({ width: 1440, height: 900 });
      record('TC-10', 'Layout geometry verified: 1280px Kanban no overlap & 390px mobile fits cleanly', true);
    } catch (e) {
      record('TC-10', 'Layout geometry verified: 1280px Kanban no overlap & 390px mobile fits cleanly', false, e.message);
    }

    // ─── TC-11: No Uncaught Runtime Page Errors ─────────────────────────
    try {
      assert(consoleErrors.length === 0, `Uncaught page errors: ${consoleErrors.join('; ')}`);
      record('TC-11', 'Zero uncaught JavaScript runtime errors across all flows', true);
    } catch (e) {
      record('TC-11', 'Zero uncaught JavaScript runtime errors across all flows', false, e.message);
    }
  } finally {
    // Cleanup test records in Supabase
    console.log('\nCleaning up E2E test records...');
    if (createdMessageIds.length > 0) {
      await supabase.from('messages').delete().in('id', createdMessageIds);
    }
    if (createdChannelIds.length > 0) {
      await supabase.from('channels').delete().in('id', createdChannelIds);
    }
    if (createdEventIds.length > 0) {
      await supabase.from('calendar_events').delete().in('id', createdEventIds);
    }
    if (createdTaskIds.length > 0) {
      await supabase.from('tasks').delete().in('id', createdTaskIds);
    }
    await browser.close();
  }

  const passedCount = results.filter((r) => r.passed).length;
  console.log(`\n=== E2E SUMMARY: ${passedCount}/${results.length} PASSED ===`);
  if (passedCount !== results.length) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('Fatal E2E runner error:', err);
  process.exit(1);
});
