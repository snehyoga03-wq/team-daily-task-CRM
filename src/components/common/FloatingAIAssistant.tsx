'use client';

import { useState, useEffect, useRef } from 'react';
import { useAppStore, View } from '@/lib/store';
import { useAuthStore } from '@/lib/auth';
import { motion, AnimatePresence } from 'framer-motion';
import * as dataService from '@/lib/dataService';
import CuteRobotMascot, { RobotEmotion } from './CuteRobotMascot';

interface AssistantMessage {
  id: string;
  role: 'ai' | 'user';
  content: string;
  emotion?: RobotEmotion;
  actions?: { label: string; view?: View; taskId?: string; action?: () => void }[];
}

export default function FloatingAIAssistant() {
  const { theme, tasks, events, teamMembers, activeView, setActiveView, setSelectedTaskId, addTask } = useAppStore();
  const { currentUser } = useAuthStore();
  const isDark = theme === 'dark';

  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'insights'>('chat');
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<AssistantMessage[]>([]);

  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isOpen]);

  const todayStr = new Date().toISOString().slice(0, 10);
  const nonTemplates = tasks.filter((t) => !(t.is_recurring && !t.source_task_id));
  const myTasks = nonTemplates.filter(
    (t) => t.assignee_id === currentUser?.id || (!t.assignee_id && t.creator_id === currentUser?.id)
  );
  const pendingTasks = myTasks.filter((t) => t.status !== 'done');
  const overdueTasks = pendingTasks.filter((t) => t.due_date && t.due_date < todayStr);
  const urgentTasks = pendingTasks.filter((t) => t.priority === 'urgent' || t.priority === 'high');

  const getBadgeEmotion = (): RobotEmotion => {
    if (overdueTasks.length > 0 || urgentTasks.length > 2) return 'surprised';
    if (pendingTasks.length === 0 && myTasks.length > 0) return 'sleeping';
    return 'happy';
  };

  useEffect(() => {
    if (messages.length === 0 && currentUser) {
      setMessages([
        {
          id: 'welcome_1',
          role: 'ai',
          emotion: 'love',
          content: `Hi ${currentUser.full_name?.split(' ')[0] || 'there'}! You have **${pendingTasks.length} pending tasks** (${overdueTasks.length} overdue) and **${events.length} calendar events**.\n\nAsk me about your schedule or type **"add task: ..."** to add one quickly.`,
          actions: [
            { label: '📋 My Pending Tasks', action: () => handleSend('What tasks are pending?') },
            { label: '📅 Upcoming Schedule', action: () => handleSend('Show upcoming schedule') },
          ],
        },
      ]);
    }
  }, [currentUser]);

  const handleSend = async (textToSend?: string) => {
    const text = (textToSend ?? input).trim();
    if (!text) return;

    setMessages((prev) => [...prev, { id: `u_${Date.now()}`, role: 'user', content: text }]);
    if (!textToSend) setInput('');

    const addMatch = text.match(/^(?:add|create)\s+task[:\-]?\s+(.+)$/i);
    if (addMatch && addMatch[1]?.trim() && currentUser) {
      try {
        const created = await dataService.createTask({
          title: addMatch[1].trim(),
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
            id: `a_${Date.now()}`,
            role: 'ai',
            emotion: 'happy',
            content: `✅ Created **"${created.title}"** for today!`,
            actions: [
              { label: 'Edit Task', taskId: created.id },
              { label: 'View Tasks →', view: 'tasks' },
            ],
          },
        ]);
      } catch (err: any) {
        setMessages((prev) => [
          ...prev,
          { id: `a_${Date.now()}`, role: 'ai', emotion: 'sad', content: `⚠️ Error: ${err?.message || 'Failed to add task'}` },
        ]);
      }
      return;
    }

    const { tasks: liveTasks, events: liveEvents, teamMembers: liveMembers } = useAppStore.getState();
    const liveNonTemplates = liveTasks.filter((t) => !(t.is_recurring && !t.source_task_id));
    const liveMyTasks = liveNonTemplates.filter(
      (t) => t.assignee_id === currentUser?.id || (!t.assignee_id && t.creator_id === currentUser?.id)
    );
    const livePending = liveMyTasks.filter((t) => t.status !== 'done');
    const liveOverdue = livePending.filter((t) => t.due_date && t.due_date < todayStr);

    const lower = text.toLowerCase();
    let aiResponse = '';
    let actions: AssistantMessage['actions'] = undefined;
    let emotion: RobotEmotion = 'happy';

    if (lower.includes('task') || lower.includes('pending') || lower.includes('overdue')) {
      if (livePending.length === 0) {
        emotion = 'sleeping';
        aiResponse = `🎉 All caught up! You have 0 pending tasks right now.`;
        actions = [{ label: 'Open Task Board →', view: 'tasks' }];
      } else {
        emotion = liveOverdue.length > 0 ? 'surprised' : 'happy';
        const top = livePending
          .slice(0, 5)
          .map((t, i) => `${i + 1}. **${t.title}** (${t.priority.toUpperCase()}${t.due_date ? ` · ${t.due_date}` : ''})`)
          .join('\n');
        aiResponse = `📋 **${livePending.length} Pending** (${liveOverdue.length} overdue):\n\n${top}`;
        actions = [{ label: 'Open Task Board →', view: 'tasks' }];
      }
    } else if (lower.includes('schedule') || lower.includes('calendar') || lower.includes('event')) {
      const upcoming = [...liveEvents]
        .filter((e) => e.start_time.slice(0, 10) >= todayStr)
        .sort((a, b) => a.start_time.localeCompare(b.start_time))
        .slice(0, 4);
      aiResponse =
        upcoming.length > 0
          ? `📅 **Upcoming Events:**\n\n${upcoming.map((e, i) => `${i + 1}. **${e.title}** — ${new Date(e.start_time).toLocaleDateString()}`).join('\n')}`
          : '📅 No upcoming events on your calendar.';
      actions = [{ label: 'Open Calendar →', view: 'calendar' }];
    } else if (lower.includes('team') || lower.includes('member')) {
      aiResponse = `👥 Your workspace has **${liveMembers.length} active team members**. Click below to message, call, or assign tasks.`;
      actions = [{ label: 'Open Team →', view: 'team' }];
    } else {
      aiResponse = `I'm tracking **${livePending.length} pending tasks**, **${liveOverdue.length} overdue**, and **${liveEvents.length} events**.\n\nTry **"What tasks are pending?"** or **"add task: Follow up on shoot"**.`;
      actions = [{ label: 'Open Full Assistant →', view: 'ai' }];
    }

    setMessages((prev) => [
      ...prev,
      { id: `a_${Date.now()}`, role: 'ai', emotion, content: aiResponse, actions },
    ]);
  };

  const insights = [
    ...(overdueTasks.length > 0
      ? [
          {
            id: 'overdue',
            icon: '⏰',
            title: `${overdueTasks.length} Overdue Task${overdueTasks.length > 1 ? 's' : ''}`,
            description: 'Past-due tasks waiting for completion or remark/reason update.',
            actionLabel: 'Review Tasks →',
            view: 'tasks' as View,
            badge: 'Overdue',
            badgeColor: '#f43f5e',
          },
        ]
      : []),
    ...(pendingTasks.length > 0
      ? [
          {
            id: 'pending',
            icon: '📋',
            title: `${pendingTasks.length} Pending Tasks`,
            description: `${urgentTasks.length} high/urgent priority items in your queue.`,
            actionLabel: 'Open Board →',
            view: 'tasks' as View,
            badge: 'Tasks',
            badgeColor: '#8b5cf6',
          },
        ]
      : []),
    {
      id: 'calendar',
      icon: '📅',
      title: `${events.length} Scheduled Events`,
      description: 'View and manage team meetings, shoots, and reminders.',
      actionLabel: 'Open Calendar →',
      view: 'calendar' as View,
      badge: 'Schedule',
      badgeColor: '#06b6d4',
    },
  ];

  // Hide floating assistant FAB when already inside full Workspace Assistant or Team Chat so it never overlaps the send button
  if (activeView === 'ai' || activeView === 'chat') {
    return null;
  }

  return (
    <>
      <div className="fixed bottom-[86px] lg:bottom-6 right-3 lg:right-6 z-40">
        <motion.button
          type="button"
          whileHover={{ scale: 1.08 }}
          whileTap={{ scale: 0.94 }}
          onClick={() => setIsOpen((v) => !v)}
          className="w-12 h-12 rounded-full flex items-center justify-center relative cursor-pointer shadow-xl"
          style={{
            background: 'linear-gradient(135deg, #9333ea, #06b6d4)',
            boxShadow: '0 8px 25px rgba(147, 51, 234, 0.35)',
          }}
          title="Workspace Assistant"
          aria-label="Open Workspace Assistant"
        >
          {isOpen ? (
            <span className="text-lg font-bold text-white">✕</span>
          ) : (
            <CuteRobotMascot emotion={getBadgeEmotion()} size="sm" />
          )}
          {!isOpen && overdueTasks.length > 0 && (
            <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center border-2 border-white dark:border-gray-900">
              {overdueTasks.length}
            </span>
          )}
        </motion.button>
      </div>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            className="fixed bottom-[132px] lg:bottom-20 right-3 lg:right-6 z-50 w-[92vw] sm:w-[370px] h-[460px] max-h-[70vh] rounded-2xl overflow-hidden shadow-2xl flex flex-col border"
            style={{
              background: isDark ? 'rgba(18, 18, 26, 0.96)' : 'rgba(255, 255, 255, 0.98)',
              backdropFilter: 'blur(20px)',
              borderColor: isDark ? '#2a2a3a' : '#e5e2f0',
            }}
          >
            <div
              className="px-4 py-3 border-b flex items-center justify-between"
              style={{ borderColor: isDark ? '#2a2a3a' : '#e5e2f0' }}
            >
              <div className="flex items-center gap-2">
                <CuteRobotMascot emotion="happy" size="xs" />
                <div>
                  <h3 className="font-bold text-xs gradient-text">Workspace Assistant</h3>
                  <p className="text-[10px]" style={{ color: isDark ? '#a1a1aa' : '#6b6880' }}>
                    Live Tasks &amp; Schedule Helper
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setActiveView('ai');
                    setIsOpen(false);
                  }}
                  className="px-2 py-1 rounded-lg text-[11px] font-medium text-purple-500 hover:bg-purple-500/10"
                >
                  Full View ↗
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-xs hover:bg-gray-500/15"
                  style={{ color: isDark ? '#a1a1aa' : '#6b6880' }}
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="flex border-b px-2 pt-1.5 gap-1 text-xs font-semibold" style={{ borderColor: isDark ? '#2a2a3a' : '#e5e2f0' }}>
              <button
                type="button"
                onClick={() => setActiveTab('chat')}
                className={`flex-1 py-1.5 rounded-t-lg ${activeTab === 'chat' ? 'border-b-2 border-purple-500 text-purple-500' : 'text-gray-400'}`}
              >
                💬 Assistant
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('insights')}
                className={`flex-1 py-1.5 rounded-t-lg ${activeTab === 'insights' ? 'border-b-2 border-purple-500 text-purple-500' : 'text-gray-400'}`}
              >
                🔔 Live Summary ({insights.length})
              </button>
            </div>

            {activeTab === 'chat' ? (
              <div className="flex-1 flex flex-col overflow-hidden">
                <div className="flex-1 overflow-y-auto p-3 space-y-3">
                  {messages.map((msg) => (
                    <div key={msg.id} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                      <div
                        className="max-w-[88%] p-3 rounded-2xl text-xs leading-relaxed"
                        style={{
                          background: msg.role === 'user' ? 'linear-gradient(135deg, #9333ea, #7e22ce)' : isDark ? '#1a1a25' : '#f5f3ff',
                          color: msg.role === 'user' ? '#fff' : isDark ? '#e4e4e7' : '#1e1b2e',
                        }}
                      >
                        <div
                          className="whitespace-pre-wrap"
                          dangerouslySetInnerHTML={{
                            __html: msg.content
                              .replace(/&/g, '&amp;')
                              .replace(/</g, '&lt;')
                              .replace(/>/g, '&gt;')
                              .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>'),
                          }}
                        />
                        {msg.actions && (
                          <div className="mt-2 pt-2 border-t border-purple-500/20 flex flex-wrap gap-1.5">
                            {msg.actions.map((act, i) => (
                              <button
                                type="button"
                                key={i}
                                onClick={() => {
                                  if (act.taskId) {
                                    setSelectedTaskId(act.taskId);
                                    setActiveView('tasks');
                                    setIsOpen(false);
                                  } else if (act.view) {
                                    setActiveView(act.view);
                                    setIsOpen(false);
                                  } else if (act.action) {
                                    act.action();
                                  }
                                }}
                                className="px-2 py-1 rounded-lg text-[11px] font-semibold bg-purple-500/15 text-purple-500 hover:bg-purple-500/25"
                              >
                                {act.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  <div ref={chatEndRef} />
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSend();
                  }}
                  className="p-2.5 border-t flex items-center gap-2"
                  style={{ borderColor: isDark ? '#2a2a3a' : '#e5e2f0' }}
                >
                  <input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder='Ask or "add task: ..."'
                    className="flex-1 px-3 py-2 rounded-xl text-xs outline-none"
                    style={{
                      background: isDark ? '#1a1a25' : '#f8f7ff',
                      border: `1px solid ${isDark ? '#2a2a3a' : '#e5e2f0'}`,
                      color: isDark ? '#e4e4e7' : '#1e1b2e',
                    }}
                  />
                  <button type="submit" className="btn-primary text-xs px-3 py-2">
                    Send
                  </button>
                </form>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                {insights.map((ins) => (
                  <div
                    key={ins.id}
                    className="p-3 rounded-xl border space-y-1.5"
                    style={{
                      background: isDark ? '#1a1a25' : '#f8f7ff',
                      borderColor: isDark ? '#2a2a3a' : '#e5e2f0',
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold" style={{ color: isDark ? '#e4e4e7' : '#1e1b2e' }}>
                        {ins.icon} {ins.title}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-bold" style={{ background: `${ins.badgeColor}20`, color: ins.badgeColor }}>
                        {ins.badge}
                      </span>
                    </div>
                    <p className="text-[11px]" style={{ color: isDark ? '#a1a1aa' : '#6b6880' }}>{ins.description}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveView(ins.view);
                        setIsOpen(false);
                      }}
                      className="text-[11px] font-semibold text-purple-500 hover:underline"
                    >
                      {ins.actionLabel}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
