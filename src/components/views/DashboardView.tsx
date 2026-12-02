'use client';

import { useAppStore, Task } from '@/lib/store';
import { useAuthStore } from '@/lib/auth';
import { motion } from 'framer-motion';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { useMemo, useState } from 'react';
import * as dataService from '@/lib/dataService';

const container = { hidden: {}, show: { transition: { staggerChildren: 0.05 } } };
const item = { hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0, transition: { duration: 0.35 } } };

export default function DashboardView() {
  const { theme, tasks, events, teamMembers, teams, setActiveView, setSelectedTaskId, setQuickAddOpen, setBulkAddOpen, updateTask } = useAppStore();
  const { currentUser } = useAuthStore();
  const isAdmin = currentUser?.role === 'admin';
  const [scope, setScope] = useState<'mine' | 'team'>('mine');

  const isDark = theme === 'dark';
  const textColor = isDark ? '#e4e4e7' : '#1e1b2e';
  const mutedColor = isDark ? '#71717a' : '#6b6880';
  const borderColor = isDark ? '#2a2a3a' : '#e5e2f0';

  const todayStr = new Date().toISOString().slice(0, 10);
  const isSundayToday = new Date().getDay() === 0;

  // Non-template tasks
  const activeTasks = useMemo(
    () =>
      tasks.filter((t) => {
        if (t.is_recurring && !t.source_task_id) return false;
        if (scope === 'mine' || !isAdmin) {
          return t.assignee_id === currentUser?.id || (!t.assignee_id && t.creator_id === currentUser?.id);
        }
        return true;
      }),
    [tasks, scope, isAdmin, currentUser?.id]
  );

  const dueTodayTasks = activeTasks.filter((t) => t.due_date === todayStr);
  const pendingToday = dueTodayTasks.filter((t) => t.status !== 'done');
  const overdueTasks = activeTasks.filter((t) => t.due_date && t.due_date < todayStr && t.status !== 'done');
  const doneTasks = activeTasks.filter((t) => t.status === 'done');
  const inProgressTasks = activeTasks.filter((t) => t.status === 'in_progress' || t.status === 'review');
  const completionRate = activeTasks.length > 0 ? Math.round((doneTasks.length / activeTasks.length) * 100) : 0;

  const upcomingEvents = useMemo(() => {
    const startOfToday = new Date(todayStr + 'T00:00:00').getTime();
    return [...events]
      .filter((e) => new Date(e.start_time).getTime() >= startOfToday)
      .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())
      .slice(0, 5);
  }, [events, todayStr]);

  // Real 7-Day Task Execution Chart from actual tasks
  const sevenDayData = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - (6 - i));
      const iso = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', { weekday: 'short' });
      const dayTasks = activeTasks.filter((t) => t.due_date === iso);
      const completed = dayTasks.filter((t) => t.status === 'done').length;
      return {
        day: label,
        scheduled: dayTasks.length,
        completed,
      };
    });
    return days;
  }, [activeTasks]);

  // Today's & Overdue Focus Queue
  const actionQueue = useMemo(() => {
    const overdue = overdueTasks.map((t) => ({ ...t, _section: '⚠️ Overdue' }));
    const todayRaw = dueTodayTasks.filter((t) => t.status !== 'done');
    const oneTime = todayRaw.filter((t) => !t.is_recurring).map((t) => ({ ...t, _section: '📌 One-Time' }));
    const daily = (isSundayToday ? [] : todayRaw.filter((t) => t.recurrence_pattern === 'daily')).map((t) => ({ ...t, _section: '📅 Daily' }));
    const weekly = todayRaw.filter((t) => t.recurrence_pattern === 'weekly').map((t) => ({ ...t, _section: '📅 Weekly' }));
    const monthly = todayRaw.filter((t) => t.recurrence_pattern === 'monthly').map((t) => ({ ...t, _section: '📅 Monthly' }));
    const doneToday = dueTodayTasks.filter((t) => t.status === 'done').map((t) => ({ ...t, _section: '✅ Done Today' }));
    return [...overdue, ...oneTime, ...daily, ...weekly, ...monthly, ...doneToday].slice(0, 10);
  }, [overdueTasks, dueTodayTasks, isSundayToday]);

  const toggleQuickDone = async (task: Task, e: React.MouseEvent) => {
    e.stopPropagation();
    const nextStatus = task.status === 'done' ? 'todo' : 'done';
    const updates: Partial<Task> = {
      status: nextStatus,
      completed_at: nextStatus === 'done' ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    };
    updateTask(task.id, updates);
    try {
      await dataService.updateTask(task.id, updates);
    } catch (err) {
      console.error('Failed to toggle task status:', err);
    }
  };

  const greeting = new Date().getHours() < 12 ? 'Good Morning' : new Date().getHours() < 17 ? 'Good Afternoon' : 'Good Evening';
  const userName = currentUser?.full_name?.split(' ')[0] || 'Team';

  const stats = [
    {
      label: scope === 'team' ? 'Team Tasks' : 'My Active Tasks',
      value: String(activeTasks.length),
      sub: `${inProgressTasks.length} in progress`,
      icon: '📋',
      color: '#8b5cf6',
      onClick: () => setActiveView('tasks'),
    },
    {
      label: 'Due Today',
      value: String(pendingToday.length),
      sub: `${dueTodayTasks.filter((t) => t.status === 'done').length} finished today`,
      icon: '📌',
      color: '#06b6d4',
      onClick: () => setActiveView('tasks'),
    },
    {
      label: 'Overdue / Carry Fwd',
      value: String(overdueTasks.length),
      sub: overdueTasks.length > 0 ? 'Needs attention' : 'All caught up',
      icon: '⏰',
      color: overdueTasks.length > 0 ? '#f43f5e' : '#10b981',
      onClick: () => setActiveView('tasks'),
    },
    {
      label: 'Completion Rate',
      value: `${completionRate}%`,
      sub: `${doneTasks.length} completed total`,
      icon: '✅',
      color: '#10b981',
      onClick: () => setActiveView('tasks'),
    },
    {
      label: 'Upcoming Events',
      value: String(upcomingEvents.length),
      sub: 'On schedule',
      icon: '📅',
      color: '#f59e0b',
      onClick: () => setActiveView('calendar'),
    },
    {
      label: 'Team Members',
      value: String(teamMembers.length),
      sub: `${teams.length} teams`,
      icon: '👥',
      color: '#ec4899',
      onClick: () => setActiveView('team'),
    },
  ];

  return (
    <motion.div variants={container} initial="hidden" animate="show" className="space-y-6">
      {/* Greeting & Quick Controls */}
      <motion.div variants={item} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold" style={{ color: textColor }}>
            {greeting}, {userName} 👋
          </h1>
          <p className="text-sm mt-1" style={{ color: mutedColor }}>
            Daily operations, scheduled tasks &amp; team activity overview
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <div
              className="flex rounded-xl p-1 border"
              style={{ borderColor, background: isDark ? '#12121a' : '#f8f7ff' }}
            >
              <button
                type="button"
                onClick={() => setScope('mine')}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors"
                style={{
                  background: scope === 'mine' ? 'rgba(139,92,246,0.18)' : 'transparent',
                  color: scope === 'mine' ? '#a855f7' : mutedColor,
                }}
              >
                My Overview
              </button>
              <button
                type="button"
                onClick={() => setScope('team')}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors"
                style={{
                  background: scope === 'team' ? 'rgba(139,92,246,0.18)' : 'transparent',
                  color: scope === 'team' ? '#a855f7' : mutedColor,
                }}
              >
                All Team
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setQuickAddOpen(true)}
            className="btn-primary text-xs px-3.5 py-2"
          >
            ＋ Add Task
          </button>
          <button
            type="button"
            onClick={() => setBulkAddOpen(true)}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors hover:bg-purple-500/10"
            style={{ borderColor, color: '#a855f7' }}
          >
            ＋＋ Add Multiple
          </button>
        </div>
      </motion.div>

      {/* Stats Grid */}
      <motion.div variants={item} className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {stats.map((s, i) => (
          <motion.button
            type="button"
            key={i}
            onClick={s.onClick}
            whileHover={{ y: -3, scale: 1.01 }}
            className="stat-card text-left cursor-pointer"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-xl">{s.icon}</span>
            </div>
            <p className="text-2xl font-bold" style={{ color: textColor }}>{s.value}</p>
            <p className="text-xs font-medium mt-0.5" style={{ color: mutedColor }}>{s.label}</p>
            <p className="text-[11px] mt-1" style={{ color: s.color }}>{s.sub}</p>
          </motion.button>
        ))}
      </motion.div>

      {/* Main Content Split: Action Queue + Upcoming Schedule */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Today's & Overdue Task Queue */}
        <motion.div variants={item} className="glass-card p-5 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold" style={{ color: textColor }}>
                ✅ Action Queue (Today &amp; Overdue)
              </h3>
              <p className="text-[11px] mt-0.5" style={{ color: mutedColor }}>
                Click any task to edit details, add remarks/reasons, or mark complete
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveView('tasks')}
              className="text-xs font-semibold text-purple-500 hover:underline"
            >
              Open Task Board →
            </button>
          </div>

          <div className="space-y-2">
            {actionQueue.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-2xl mb-1">🎉</p>
                <p className="text-sm font-medium" style={{ color: textColor }}>
                  No pending tasks for today!
                </p>
                <p className="text-xs mt-1" style={{ color: mutedColor }}>
                  Use Quick Add or Add Multiple to schedule new work.
                </p>
              </div>
            ) : (
              actionQueue.map((t) => {
                const assignee = teamMembers.find((m) => m.id === t.assignee_id);
                return (
                  <div
                    key={t.id}
                    onClick={() => setSelectedTaskId(t.id)}
                    className="flex items-center gap-3 py-2.5 px-3 rounded-xl cursor-pointer transition-colors hover:bg-purple-500/10 border border-transparent hover:border-purple-500/20"
                    style={{ background: isDark ? 'rgba(26,26,37,0.45)' : 'rgba(248,247,255,0.8)' }}
                  >
                    <button
                      type="button"
                      onClick={(e) => toggleQuickDone(t, e)}
                      aria-label={t.status === 'done' ? `Reopen ${t.title}` : `Complete ${t.title}`}
                      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center text-[10px] flex-shrink-0 transition-colors ${
                        t.status === 'done'
                          ? 'bg-emerald-500 border-emerald-500 text-white'
                          : 'hover:border-purple-500'
                      }`}
                      style={{ borderColor: t.status === 'done' ? undefined : '#8b5cf6' }}
                    >
                      {t.status === 'done' && '✓'}
                    </button>

                    <div className="flex-1 min-w-0">
                      <p
                        className={`text-xs sm:text-sm font-medium truncate ${t.status === 'done' ? 'line-through opacity-60' : ''}`}
                        style={{ color: textColor }}
                      >
                        {t.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[10px]" style={{ color: mutedColor }}>
                        {scope === 'team' && assignee && <span>👤 {assignee.full_name}</span>}
                        {t.due_date && <span>📅 {t.due_date}</span>}
                        {t.remark && <span className="text-cyan-500 truncate max-w-[180px]">💬 {t.remark}</span>}
                        {t.reason && <span className="text-amber-500 truncate max-w-[180px]">⚠️ {t.reason}</span>}
                      </div>
                    </div>

                    <span
                      className="text-[10px] px-2 py-0.5 rounded-md font-medium hidden sm:inline-block"
                      style={{ background: isDark ? '#2a2a3a' : '#e5e2f0', color: mutedColor }}
                    >
                      {(t as any)._section}
                    </span>
                    <span className={`badge badge-${t.priority}`}>{t.priority}</span>
                  </div>
                );
              })
            )}
          </div>
        </motion.div>

        {/* Upcoming Schedule & Team Pulse */}
        <motion.div variants={item} className="glass-card p-5 flex flex-col justify-between space-y-5">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold" style={{ color: textColor }}>📅 Upcoming Schedule</h3>
              <button
                type="button"
                onClick={() => setActiveView('calendar')}
                className="text-xs font-semibold text-purple-500 hover:underline"
              >
                Calendar →
              </button>
            </div>
            <div className="space-y-2">
              {upcomingEvents.length === 0 ? (
                <p className="text-xs py-4 text-center" style={{ color: mutedColor }}>
                  No upcoming events scheduled.
                </p>
              ) : (
                upcomingEvents.map((ev) => (
                  <button
                    type="button"
                    key={ev.id}
                    onClick={() => setActiveView('calendar')}
                    className="w-full text-left p-2.5 rounded-xl flex items-start gap-2.5 transition-colors hover:bg-purple-500/10"
                    style={{ background: isDark ? 'rgba(26,26,37,0.45)' : 'rgba(248,247,255,0.8)' }}
                  >
                    <div className="w-1 h-8 rounded-full flex-shrink-0" style={{ background: ev.color || '#8b5cf6' }} />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold truncate" style={{ color: textColor }}>{ev.title}</p>
                      <p className="text-[10px]" style={{ color: mutedColor }}>
                        {new Date(ev.start_time).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} ·{' '}
                        {new Date(ev.start_time).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="pt-4 border-t" style={{ borderColor }}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold" style={{ color: textColor }}>👥 Team Roster</h3>
              <button
                type="button"
                onClick={() => setActiveView('team')}
                className="text-xs font-semibold text-purple-500 hover:underline"
              >
                View All →
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {teamMembers.slice(0, 8).map((m) => (
                <button
                  type="button"
                  key={m.id}
                  onClick={() => setActiveView('team')}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors hover:border-purple-500/40"
                  style={{
                    background: isDark ? 'rgba(26,26,37,0.6)' : '#fff',
                    borderColor,
                    color: textColor,
                  }}
                >
                  <span
                    className="w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold text-white"
                    style={{ background: 'linear-gradient(135deg, #9333ea, #06b6d4)' }}
                  >
                    {m.full_name?.charAt(0)}
                  </span>
                  <span>{m.full_name?.split(' ')[0]}</span>
                </button>
              ))}
            </div>
          </div>
        </motion.div>
      </div>

      {/* Live 7-Day Task Execution Chart */}
      <motion.div variants={item} className="glass-card p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-bold" style={{ color: textColor }}>📊 7-Day Task Execution (Live Data)</h3>
            <p className="text-[11px]" style={{ color: mutedColor }}>Scheduled vs. Completed tasks over the last 7 days</p>
          </div>
        </div>
        <ResponsiveContainer width="100%" height={220}>
          <AreaChart data={sevenDayData}>
            <defs>
              <linearGradient id="gradSched" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#8b5cf6" stopOpacity={0.3} />
                <stop offset="100%" stopColor="#8b5cf6" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="gradDone" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10b981" stopOpacity={0.35} />
                <stop offset="100%" stopColor="#10b981" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#2a2a3a' : '#e5e2f0'} />
            <XAxis dataKey="day" tick={{ fill: mutedColor, fontSize: 11 }} axisLine={false} tickLine={false} />
            <YAxis allowDecimals={false} tick={{ fill: mutedColor, fontSize: 11 }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={{ background: isDark ? '#1a1a25' : '#fff', border: `1px solid ${borderColor}`, borderRadius: 12, fontSize: 12 }} />
            <Area type="monotone" dataKey="scheduled" name="Scheduled" stroke="#8b5cf6" fill="url(#gradSched)" strokeWidth={2} />
            <Area type="monotone" dataKey="completed" name="Completed" stroke="#10b981" fill="url(#gradDone)" strokeWidth={2} />
          </AreaChart>
        </ResponsiveContainer>
      </motion.div>
    </motion.div>
  );
}
