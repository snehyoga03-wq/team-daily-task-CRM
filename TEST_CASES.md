# End-to-End Test Cases — SnehYoga Hub

Automated Playwright E2E suite: [`tests/e2e_suite.mjs`](file:///c:/Users/success/Documents/@Snehyoga/team-daily-task-CRM/tests/e2e_suite.mjs)

| Test ID | Feature / Scenario | Steps & Assertions |
|---|---|---|
| **TC-01** | Login, Layout, Header Labels, Removed Generic Features | Logs in with active user phone; verifies **Focus Mode** and inaccurate **RightPanel** productivity widget are removed; verifies **CRM Leads** sales card is absent from Dashboard; verifies labeled top-right buttons (`Quick Add`, `Dark/Light`, `Alerts`), theme toggle, and `Alerts` button navigation. |
| **TC-02** | Quick Add Task + Assignee + Remark/Reason | Opens Quick Add from top-right header; creates task with separate **Remark** and **Reason**; verifies task immediately renders on Tasks view and persists in Supabase. |
| **TC-03** | Add Multiple Tasks at Once (Bulk Add) | Opens **＋＋ Add Multiple**; enters 2 task rows with separate Remarks & Reasons; submits batch; verifies both tasks appear immediately and persist in Supabase. |
| **TC-04** | Clear Date Filter ("All Till Date") & Edit Previous Tasks | Seeds a completed past task (`today - 3 days`); clears the date filter; verifies both overdue & previous completed tasks appear (`All Till Date`); switches to **List View** to verify Remark/Reason columns; edits past task's title, status, Remark, and Reason; reloads page and confirms all edits persist. |
| **TC-05** | Global Search Bar (`⌘K` / Click) | Clicks header Search bar; searches edited task title; clicks matching result and verifies `TaskDetailModal` opens directly. |
| **TC-06** | Calendar Interactivity (+ Add Event, Week View, Edit Event, Click Task, Day Modal) | Switches between **Week** and **Month** views; clicks **＋ Add Event** and creates an event; clicks event chip to edit its title and saves; clicks a task chip on the calendar to open `TaskDetailModal`; clicks a day cell to open Day Details modal with `Add Task on Day` / `Add Event on Day`. |
| **TC-07** | Chat Persistence & File Attachments | Uploads a file attachment via chat attachment input (`📎`); sends message + attachment; navigates away to Dashboard and back to Chat; reloads page and returns to Chat; verifies message and downloadable attachment persist from Supabase. |
| **TC-08** | Team Directory Interactivity | Clicks a teammate card; verifies **Message**, **Call**, **WhatsApp**, **Copy Phone**, **Assign Task**, and **View Tasks** actions; clicks **Message** and verifies DM channel opens in Chat. |
| **TC-09** | Workspace Assistant (Live Data) | Opens Workspace Assistant; asks for pending & overdue tasks; verifies real task summary is returned with zero hardcoded sales mock metrics. |
| **TC-10** | Layout Geometry (Desktop 1280px & Mobile 390px) | Verifies 4 Kanban columns at 1280×800 do not overlap horizontally, and 390×844 mobile header/avatar fit cleanly without horizontal overflow. |
| **TC-11** | Runtime Error Check | Asserts zero uncaught JS runtime `pageerror` exceptions across all test scenarios. |
