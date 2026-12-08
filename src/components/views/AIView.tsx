'use client';

import { useAppStore, View } from '@/lib/store';
import { useAuthStore } from '@/lib/auth';
import { motion } from 'framer-motion';
import { useState, useMemo } from 'react';
import * as dataService from '@/lib/dataService';
import CuteRobotMascot from '@/components/common/CuteRobotMascot';

interface ChatMsg {
  role: 'ai' | 'user';
  content: string;
  actions?: { label: string; view?: View; taskId?: string }[];
}

export default function AIView() {
  const { theme, tasks, events, teamMembers, teams, addTask, setActiveView, setSelectedTaskId } = useAppStore();
  const { currentUser } = useAuthStore();
  const isDark = theme === 'dark';
  const textColor = isDark ? '#e4e4e7' : '#1e1b2e';
  const mutedColor = isDark ? '#71717a' : '#6b6880';
  const borderColor = isDark ? '#2a2a3a' : '#e5e2f0';

  const firstName = currentUser?.full_name?.split(' ')[0] || 'there';
  const todayStr = new Date().toISOString().slice(0, 10);

  const nonTemplates = useMemo(
    () => tasks.filter((t) => !(t.is_recurring && !t.source_task_id)),
    [tasks]
  );

  const myTasks = useMemo(
    () => nonTemplates.filter((t) => t.assignee_id === currentUser?.id || (!t.assignee_id && t.creator_id === currentUser?.id)),
    [nonTemplates, currentUser?.id]
  );

  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: 'ai',
      content: `Hi ${firstName}! 👋 I'm your **LeadsToSell Workspace Assistant**, connected directly to your live tasks, calendar, and team data.\n\nYou can ask me about today's tasks, overdue work, team workload, upcoming events — or type **"add task: <title>"** to create a task right here!`,
    },
  ]);

  const suggestions = [
    '📋 What are my pending & overdue tasks?',
    '📅 What is on my schedule today?',
    '👥 Show team workload summary',
    '📊 Give me a task completion report',
    '➕ add task: Review daily content sheet',
  ];

  const handleSend = async (text?: string) => {
    const msg = (text ?? input).trim();
    if (!msg) return;
    setMessages((prev) => [...prev, { role: 'user', content: msg }]);
    if (!text) setInput('');

    const lower = msg.toLowerCase();
    const { tasks: liveTasks, events: liveEvents, teamMembers: liveMembers, teams: liveTeams } = useAppStore.getState();
    const liveNonTemplates = liveTasks.filter((t) => !(t.is_recurring && !t.source_task_id));
    const liveMyTasks = liveNonTemplates.filter(
      (t) => t.assignee_id === currentUser?.id || (!t.assignee_id && t.creator_id === currentUser?.id)
    );

    // Direct task creation command: "add task: ..." or "create task: ..."
    const addMatch = msg.match(/^(?:➕\s*)?(?:add|create)\s+task[:\-]?\s+(.+)$/i);
    if (addMatch && addMatch[1]?.trim() && currentUser) {
      const taskTitle = addMatch[1].trim();
      try {
        const created = await dataService.createTask({
          title: taskTitle,
          status: 'todo',
          priority: 'medium',
          assignee_id: currentUser.id,
          creator_id: currentUser.id,
          due_date: todayStr,
          tags: ['Planned'],
          order_index: 0,
        });
        addTask({ ...created, subtasks: [], assignee: currentUser });
        setMessages((prev) => [
          ...prev,
          {
            role: 'ai',
            content: `✅ Created task **"${created.title}"** due **${todayStr}** and assigned to you!`,
            actions: [
              { label: 'Edit Task Details', taskId: created.id },
              { label: 'Go to Tasks →', view: 'tasks' },
            ],
          },
        ]);
      } catch (err: any) {
        setMessages((prev) => [
          ...prev,
          { role: 'ai', content: `⚠️ Could not create task: ${err?.message || 'Unknown error'}` },
        ]);
      }
      return;
    }

    // Live workspace queries
    let response = '';
    let actions: ChatMsg['actions'] = undefined;

    if (lower.includes('pending') || lower.includes('overdue') || lower.includes('task') || lower.includes('todo')) {
      const overdue = liveMyTasks.filter((t) => t.due_date && t.due_date < todayStr && t.status !== 'done');
      const todayPending = liveMyTasks.filter((t) => t.due_date === todayStr && t.status !== 'done');
      const doneToday = liveMyTasks.filter((t) => t.due_date === todayStr && t.status === 'done');

      const overdueLines = overdue
        .slice(0, 5)
        .map((t, i) => `${i + 1}. **${t.title}** (Due ${t.due_date}${t.reason ? ` · Reason: ${t.reason}` : ''})`)
        .join('\n');
      const todayLines = todayPending
        .slice(0, 6)
        .map((t, i) => `${i + 1}. **${t.title}** (${t.priority.toUpperCase()}${t.remark ? ` · ${t.remark}` : ''})`)
        .join('\n');

      response = `📋 **Your Live Task Summary**\n\n• **Due Today (Pending):** ${todayPending.length}\n• **Completed Today:** ${doneToday.length}\n• **Overdue / Carry Forward:** ${overdue.length}\n\n${
        overdue.length > 0 ? `⚠️ **Overdue Tasks:**\n${overdueLines}\n\n` : ''
      }${todayPending.length > 0 ? `📌 **Today's Pending Tasks:**\n${todayLines}` : '🎉 All tasks due today are done!'}`;

      actions = [{ label: 'Open Task Board →', view: 'tasks' }];
    } else if (lower.includes('schedule') || lower.includes('calendar') || lower.includes('event') || lower.includes('meeting')) {
      const upcoming = [...liveEvents]
        .filter((e) => e.start_time.slice(0, 10) >= todayStr)
        .sort((a, b) => a.start_time.localeCompare(b.start_time))
        .slice(0, 6);

      if (upcoming.length === 0) {
        response = `📅 No upcoming calendar events scheduled from today (${todayStr}) onwards.`;
      } else {
        const lines = upcoming
          .map(
            (e, i) =>
              `${i + 1}. **${e.title}** (${e.type}) — ${new Date(e.start_time).toLocaleString([], {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}`
          )
          .join('\n');
        response = `📅 **Upcoming Calendar Events (${upcoming.length})**\n\n${lines}`;
      }
      actions = [{ label: 'Open Calendar →', view: 'calendar' }];
    } else if (lower.includes('team') || lower.includes('workload') || lower.includes('member')) {
      const breakdown = liveMembers
        .map((m) => {
          const mTasks = liveNonTemplates.filter((t) => t.assignee_id === m.id);
          const pending = mTasks.filter((t) => t.status !== 'done').length;
          const done = mTasks.filter((t) => t.status === 'done').length;
          return { name: m.full_name, pending, done, total: mTasks.length };
        })
        .sort((a, b) => b.pending - a.pending)
        .slice(0, 8);

      const lines = breakdown
        .map((b) => `• **${b.name}**: ${b.pending} pending, ${b.done} done (${b.total} total)`)
        .join('\n');

      response = `👥 **Live Team Workload (${liveMembers.length} active members across ${liveTeams.length} teams)**\n\n${lines}`;
      actions = [{ label: 'Open Team Directory →', view: 'team' }];
    } else if (lower.includes('report') || lower.includes('summary') || lower.includes('progress') || lower.includes('completion')) {
      const total = liveNonTemplates.length;
      const done = liveNonTemplates.filter((t) => t.status === 'done').length;
      const overdue = liveNonTemplates.filter((t) => t.due_date && t.due_date < todayStr && t.status !== 'done').length;
      const withRemarks = liveNonTemplates.filter((t) => t.remark).length;
      const withReasons = liveNonTemplates.filter((t) => t.reason).length;
      const rate = total > 0 ? Math.round((done / total) * 100) : 0;

      response = `📊 **Live Workspace Report**\n\n• **Total Tasks:** ${total}\n• **Completed:** ${done} (${rate}%)\n• **Overdue:** ${overdue}\n• **With Remarks:** ${withRemarks}\n• **With Delay/Blocker Reasons:** ${withReasons}\n• **Upcoming Calendar Events:** ${liveEvents.length}`;
      actions = [
        { label: 'View Tasks →', view: 'tasks' },
        { label: 'View Dashboard →', view: 'dashboard' },
      ];
    } else {
      const myPendingCount = liveMyTasks.filter((t) => t.status !== 'done').length;
      response = `🤖 Here is what I can help you with right now (${firstName}):\n\n• You currently have **${myPendingCount} pending tasks** and **${liveEvents.length} calendar events**.\n• Ask: *"What are my pending tasks?"*, *"Show team workload"*, *"What is on my schedule?"*\n• Create a task directly by typing: **"add task: Your task title"**`;
      actions = [
        { label: 'Open Tasks →', view: 'tasks' },
        { label: 'Open Calendar →', view: 'calendar' },
      ];
    }

    setMessages((prev) => [...prev, { role: 'ai', content: response, actions }]);
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-180px)] lg:h-[calc(100dvh-115px)] max-w-4xl mx-auto">
      <div className="mb-4 flex items-center gap-3">
        <CuteRobotMascot emotion="happy" size="md" />
        <div>
          <h1 className="text-xl font-bold gradient-text">Workspace Assistant</h1>
          <p className="text-xs mt-0.5" style={{ color: mutedColor }}>
            Connected to your live LeadsToSell tasks, schedule &amp; team data
          </p>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto space-y-4 mb-4 pr-1">
        {messages.map((msg, i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className={`flex items-start gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            {msg.role === 'ai' && (
              <CuteRobotMascot emotion={i === 0 ? 'love' : 'happy'} size="sm" className="flex-shrink-0 mt-1" />
            )}
            <div
              className="max-w-[82%] p-4 rounded-2xl"
              style={{
                background:
                  msg.role === 'user'
                    ? 'linear-gradient(135deg, #9333ea, #7e22ce)'
                    : isDark
                    ? 'rgba(26,26,37,0.85)'
                    : 'rgba(255,255,255,0.9)',
                color: msg.role === 'user' ? 'white' : textColor,
                border: msg.role === 'ai' ? `1px solid ${borderColor}` : 'none',
              }}
            >
              <div
                className="text-sm whitespace-pre-wrap font-sans leading-relaxed"
                dangerouslySetInnerHTML={{
                  __html: msg.content
                    .replace(/&/g, '&amp;')
                    .replace(/</g, '&lt;')
                    .replace(/>/g, '&gt;')
                    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>'),
                }}
              />
              {msg.actions && msg.actions.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-3 pt-2 border-t border-purple-500/20">
                  {msg.actions.map((act, idx) => (
                    <button
                      type="button"
                      key={idx}
                      onClick={() => {
                        if (act.taskId) {
                          setSelectedTaskId(act.taskId);
                          setActiveView('tasks');
                        } else if (act.view) {
                          setActiveView(act.view);
                        }
                      }}
                      className="px-3 py-1 rounded-lg text-xs font-semibold bg-purple-500/15 hover:bg-purple-500/25 text-purple-500"
                    >
                      {act.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        ))}
      </div>

      {/* Suggestions */}
      <div className="flex flex-wrap gap-2 mb-3">
        {suggestions.map((s, i) => (
          <motion.button
            type="button"
            key={i}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => handleSend(s)}
            className="px-3 py-1.5 rounded-xl text-xs font-medium"
            style={{
              background: isDark ? 'rgba(26,26,37,0.6)' : 'rgba(255,255,255,0.75)',
              border: `1px solid ${borderColor}`,
              color: textColor,
            }}
          >
            {s}
          </motion.button>
        ))}
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="flex items-center gap-3"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder='Ask about tasks/team/schedule or type "add task: ..."'
          className="input-field flex-1"
        />
        <motion.button type="submit" whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }} className="btn-primary">
          Ask ✨
        </motion.button>
      </form>
    </div>
  );
}
