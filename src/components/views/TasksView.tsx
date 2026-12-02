'use client';

import { useAppStore, Task } from '@/lib/store';
import { useAuthStore } from '@/lib/auth';
import { motion, AnimatePresence } from 'framer-motion';
import { useState, useMemo, useEffect } from 'react';
import * as dataService from '@/lib/dataService';
import GanttBoard from './GanttBoard';

const statusConfig = {
  todo: { label: 'To Do', color: '#8b5cf6', icon: '📋' },
  in_progress: { label: 'In Progress', color: '#06b6d4', icon: '🔄' },
  review: { label: 'Review', color: '#f59e0b', icon: '👀' },
  done: { label: 'Done', color: '#10b981', icon: '✅' },
};

const priorityColors = { urgent: '#f43f5e', high: '#f97316', medium: '#f59e0b', low: '#10b981' };

function isSunday(dateStr: string): boolean {
  return new Date(dateStr + 'T00:00:00').getDay() === 0;
}

type TaskSection = {
  key: string;
  label: string;
  icon: string;
  color: string;
  tasks: Task[];
};

function getScopedTasks(
  tasks: Task[],
  userId: string | undefined,
  taskScope: string,
  selectedTeamId: string,
  selectedMemberId: string = 'all'
) {
  return tasks.filter((t) => {
    if (t.is_recurring && !t.source_task_id) return false;

    if (taskScope === 'my_tasks') {
      return t.assignee_id === userId || (!t.assignee_id && t.creator_id === userId);
    }

    if (selectedTeamId !== 'all') {
      const matchesTeam = t.team_id === selectedTeamId || (t as any).assignee?.team_id === selectedTeamId;
      if (!matchesTeam) return false;
    }
    if (selectedMemberId !== 'all') {
      return t.assignee_id === selectedMemberId;
    }
    return true;
  });
}

function sortTasks(taskList: Task[]) {
  return [...taskList].sort((a, b) => {
    const dateA = new Date(a.created_at || 0).getTime();
    const dateB = new Date(b.created_at || 0).getTime();
    return dateB - dateA;
  });
}

function buildSections(
  tasks: Task[],
  selectedDate: string,
  userId: string | undefined,
  taskScope: string,
  selectedTeamId: string,
  selectedMemberId: string = 'all'
): TaskSection[] {
  const todayStr = new Date().toISOString().slice(0, 10);
  const isToday = selectedDate === todayStr;
  const isFuture = selectedDate > todayStr;
  const isPast = selectedDate < todayStr;
  const isSundaySelected = isSunday(selectedDate);

  const scopedTasks = getScopedTasks(tasks, userId, taskScope, selectedTeamId, selectedMemberId);

  if (isToday) {
    const todayTasks = scopedTasks.filter((t) => t.due_date === todayStr);
    const overdueTasks = scopedTasks
      .filter((t) => t.due_date && t.due_date < todayStr && t.status !== 'done')
      .sort((a, b) => (b.due_date || '').localeCompare(a.due_date || ''));

    const sectionDaily = sortTasks(isSundaySelected ? [] : todayTasks.filter((t) => t.recurrence_pattern === 'daily'));
    const sectionWeekly = sortTasks(todayTasks.filter((t) => t.recurrence_pattern === 'weekly'));
    const sectionMonthly = sortTasks(todayTasks.filter((t) => t.recurrence_pattern === 'monthly'));
    const oneTime = sortTasks(todayTasks.filter((t) => !t.is_recurring));

    const noDueDateTasks = sortTasks(
      scopedTasks.filter((t) => {
        if (t.due_date) return false;
        if (t.status === 'done') {
          const completionTime = t.completed_at || t.updated_at || t.created_at;
          if (!completionTime) return true;
          const safeTime = completionTime.includes('T') ? completionTime : completionTime.replace(' ', 'T');
          const msSinceCompletion = new Date().getTime() - new Date(safeTime).getTime();
          return !isNaN(msSinceCompletion) && msSinceCompletion < 24 * 60 * 60 * 1000;
        }
        return true;
      })
    );

    const sections: TaskSection[] = [];
    if (overdueTasks.length > 0) {
      sections.push({ key: 'overdue', label: 'Overdue / Carry Forward', icon: '⏰', color: '#f43f5e', tasks: overdueTasks });
    }
    if (noDueDateTasks.length > 0) {
      sections.push({ key: 'no_date', label: 'Pending (No Date)', icon: '📌', color: '#8b5cf6', tasks: noDueDateTasks });
    }
    if (oneTime.length > 0) {
      sections.push({ key: 'one_time', label: 'One-Time Tasks', icon: '📌', color: '#6366f1', tasks: oneTime });
    }
    if (sectionDaily.length > 0) {
      sections.push({ key: 'daily', label: 'Daily Tasks', icon: '📅', color: '#06b6d4', tasks: sectionDaily });
    }
    if (sectionWeekly.length > 0) {
      sections.push({ key: 'weekly', label: 'Weekly Tasks', icon: '📅', color: '#8b5cf6', tasks: sectionWeekly });
    }
    if (sectionMonthly.length > 0) {
      sections.push({ key: 'monthly', label: 'Monthly Tasks', icon: '📅', color: '#10b981', tasks: sectionMonthly });
    }
    return sections;
  }

  if (isFuture) {
    const futureTasks = sortTasks(scopedTasks.filter((t) => t.due_date === selectedDate));
    if (futureTasks.length === 0) return [];
    return [{ key: 'scheduled', label: `Scheduled for ${selectedDate}`, icon: '📅', color: '#8b5cf6', tasks: futureTasks }];
  }

  if (isPast) {
    const pastTasks = sortTasks(scopedTasks.filter((t) => t.due_date === selectedDate));
    if (pastTasks.length === 0) return [];
    return [{ key: 'history', label: `Previous Tasks — ${selectedDate}`, icon: '📜', color: '#71717a', tasks: pastTasks }];
  }

  return [];
}

// Cleared date filter: show ALL tasks till date (overdue + today + previous completed + no due date)
function buildAllTillDateSections(
  tasks: Task[],
  userId: string | undefined,
  taskScope: string,
  selectedTeamId: string,
  selectedMemberId: string = 'all'
): TaskSection[] {
  const todayStr = new Date().toISOString().slice(0, 10);
  const scopedTasks = getScopedTasks(tasks, userId, taskScope, selectedTeamId, selectedMemberId);

  const overduePending = scopedTasks
    .filter((t) => t.due_date && t.due_date < todayStr && t.status !== 'done')
    .sort((a, b) => (b.due_date || '').localeCompare(a.due_date || ''));

  const todayTasks = sortTasks(scopedTasks.filter((t) => t.due_date === todayStr));

  const pastCompleted = scopedTasks
    .filter((t) => t.due_date && t.due_date < todayStr && t.status === 'done')
    .sort((a, b) => (b.due_date || '').localeCompare(a.due_date || ''));

  const noDate = sortTasks(scopedTasks.filter((t) => !t.due_date));

  const sections: TaskSection[] = [];
  if (overduePending.length > 0) {
    sections.push({ key: 'carry_forward', label: `Overdue / Pending Past Tasks (${overduePending.length})`, icon: '⏰', color: '#f43f5e', tasks: overduePending });
  }
  if (todayTasks.length > 0) {
    sections.push({ key: 'today', label: `Today (${todayTasks.length})`, icon: '📅', color: '#8b5cf6', tasks: todayTasks });
  }
  if (noDate.length > 0) {
    sections.push({ key: 'no_date', label: `No Due Date (${noDate.length})`, icon: '📌', color: '#06b6d4', tasks: noDate });
  }
  if (pastCompleted.length > 0) {
    sections.push({ key: 'past_completed', label: `Previous Completed Tasks (${pastCompleted.length})`, icon: '📜', color: '#10b981', tasks: pastCompleted });
  }
  return sections;
}

function matchesTaskFilter(t: Task, filter: string, searchText: string, todayStr: string): boolean {
  if (searchText.trim()) {
    const q = searchText.trim().toLowerCase();
    const matchText =
      t.title?.toLowerCase().includes(q) ||
      t.description?.toLowerCase().includes(q) ||
      t.remark?.toLowerCase().includes(q) ||
      t.reason?.toLowerCase().includes(q) ||
      (t.tags || []).some((tag) => tag.toLowerCase().includes(q));
    if (!matchText) return false;
  }

  if (filter === 'all') return true;
  if (filter === 'planned') return t.tags?.some((tag) => tag.toLowerCase() === 'planned') ?? false;
  if (filter === 'unplanned') return t.tags?.some((tag) => tag.toLowerCase() === 'unplanned') ?? false;
  if (['urgent', 'high', 'medium', 'low'].includes(filter)) return t.priority === filter;
  if (filter === 'completed') return t.status === 'done';
  if (filter === 'pending') return t.status !== 'done';
  if (filter === 'overdue') return Boolean(t.due_date && t.due_date < todayStr && t.status !== 'done');
  if (filter === 'due_today') return t.due_date === todayStr;
  if (filter === 'previous') return Boolean(t.due_date && t.due_date < todayStr);
  if (filter === 'with_remark') return Boolean(t.remark && t.remark.trim().length > 0);
  if (filter === 'with_reason') return Boolean(t.reason && t.reason.trim().length > 0);
  return true;
}

export default function TasksView() {
  const {
    theme,
    tasks,
    taskView,
    setTaskView,
    updateTask,
    setSelectedTaskId,
    setBulkAddOpen,
    teams,
    teamMembers,
    taskPrefillMemberId,
    setTaskPrefillMemberId,
  } = useAppStore();
  const { currentUser } = useAuthStore();
  const isAdmin = currentUser?.role === 'admin';
  const isDark = theme === 'dark';
  const textColor = isDark ? '#e4e4e7' : '#1e1b2e';
  const mutedColor = isDark ? '#71717a' : '#6b6880';
  const borderColor = isDark ? '#2a2a3a' : '#e5e2f0';

  const todayStr = new Date().toISOString().slice(0, 10);

  const [draggedTask, setDraggedTask] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>('all');
  const [searchText, setSearchText] = useState<string>('');
  const [taskScope, setTaskScope] = useState<'my_tasks' | 'team_tasks'>('my_tasks');
  const [selectedTeamId, setSelectedTeamId] = useState<string>('all');
  const [selectedMemberId, setSelectedMemberId] = useState<string>('all');
  const [selectedDate, setSelectedDate] = useState<string>(() => new Date().toISOString().split('T')[0]);

  useEffect(() => {
    if (taskPrefillMemberId && isAdmin) {
      setTaskScope('team_tasks');
      setSelectedMemberId(taskPrefillMemberId);
      setTaskPrefillMemberId(null);
    }
  }, [taskPrefillMemberId, isAdmin, setTaskPrefillMemberId]);

  const availableMembers = useMemo(() => {
    if (selectedTeamId === 'all') return teamMembers || [];
    return (teamMembers || []).filter((m) => m.team_id === selectedTeamId);
  }, [teamMembers, selectedTeamId]);

  // If filter is 'previous', automatically use cleared date (all till date) so past tasks appear
  const effectiveDate = filter === 'previous' ? '' : selectedDate;

  const sections = useMemo(() => {
    return effectiveDate
      ? buildSections(tasks, effectiveDate, currentUser?.id, taskScope, selectedTeamId, selectedMemberId)
      : buildAllTillDateSections(tasks, currentUser?.id, taskScope, selectedTeamId, selectedMemberId);
  }, [tasks, effectiveDate, currentUser?.id, taskScope, selectedTeamId, selectedMemberId]);

  const filteredSections = useMemo(
    () =>
      sections
        .map((s) => ({
          ...s,
          tasks: s.tasks.filter((t) => matchesTaskFilter(t, filter, searchText, todayStr)),
        }))
        .filter((s) => s.tasks.length > 0),
    [sections, filter, searchText, todayStr]
  );

  const allSectionTasks = sections.flatMap((s) => s.tasks);
  const filteredTasks = filteredSections.flatMap((s) => s.tasks);

  const overdueCount = allSectionTasks.filter(
    (t) => t.due_date && t.due_date < todayStr && t.status !== 'done'
  ).length;

  const handleDragStart = (taskId: string) => setDraggedTask(taskId);
  const handleDrop = async (status: Task['status']) => {
    if (!draggedTask) return;
    const taskId = draggedTask;
    setDraggedTask(null);
    const updates: Partial<Task> = {
      status,
      completed_at: status === 'done' ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    };
    updateTask(taskId, updates);
    try {
      await dataService.updateTask(taskId, updates);
    } catch (err) {
      console.error('Failed to update task on drop', err);
    }
  };

  const handleToggleComplete = async (task: Task, e: React.MouseEvent) => {
    e.stopPropagation();
    const nextStatus: Task['status'] = task.status === 'done' ? 'todo' : 'done';
    const updates: Partial<Task> = {
      status: nextStatus,
      completed_at: nextStatus === 'done' ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    };
    updateTask(task.id, updates);
    try {
      await dataService.updateTask(task.id, updates);
    } catch (err) {
      console.error('Failed to update task status', err);
    }
  };

  const getTaskState = (task: Task) => {
    const isCompleted = task.status === 'done';
    let isOverdue = false;
    let isDueToday = false;
    let daysDelayed = 0;

    if (!isCompleted && task.due_date) {
      if (task.due_date < todayStr) {
        isOverdue = true;
        const today = new Date(todayStr + 'T00:00:00');
        const dueDate = new Date(task.due_date + 'T00:00:00');
        daysDelayed = Math.floor((today.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24));
      } else if (task.due_date === todayStr) {
        isDueToday = true;
      }
    }
    return { isCompleted, isOverdue, isDueToday, daysDelayed };
  };

  const renderTaskCard = (task: Task) => {
    const state = getTaskState(task);
    const assignee = task.assignee || teamMembers.find((m) => m.id === task.assignee_id);
    let cardStyle: React.CSSProperties = {};
    if (state.isCompleted) {
      cardStyle = { borderColor: '#10b981', background: isDark ? 'rgba(16, 185, 129, 0.06)' : 'rgba(16, 185, 129, 0.08)' };
    } else if (state.isOverdue) {
      cardStyle = { borderColor: '#f43f5e', background: isDark ? 'rgba(244, 63, 94, 0.06)' : 'rgba(244, 63, 94, 0.08)' };
    } else if (state.isDueToday) {
      cardStyle = { borderColor: '#f97316' };
    }

    return (
      <motion.div
        key={task.id}
        layout
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95 }}
        draggable
        onDragStart={() => handleDragStart(task.id)}
        onClick={() => setSelectedTaskId(task.id)}
        data-testid={`task-card-${task.id}`}
        className="task-card cursor-pointer relative group"
        style={cardStyle}
      >
        <div className="flex items-start justify-between gap-2 mb-2 pr-12">
          <span className={`text-sm font-medium leading-snug ${state.isCompleted ? 'line-through opacity-75' : ''}`} style={{ color: textColor }}>
            {task.title}
          </span>
          <div className="w-2 h-2 rounded-full flex-shrink-0 mt-1.5" style={{ background: priorityColors[task.priority] }} />
        </div>

        {/* Top-right Edit + Complete buttons */}
        <div className="absolute top-2.5 right-2.5 flex items-center gap-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedTaskId(task.id);
            }}
            className="w-6 h-6 rounded-lg flex items-center justify-center text-[11px] opacity-80 sm:opacity-0 group-hover:opacity-100 transition-opacity hover:bg-purple-500/20"
            style={{ color: mutedColor }}
            title="Edit Task"
            aria-label={`Edit ${task.title}`}
          >
            ✏️
          </button>
          <button
            type="button"
            onClick={(e) => handleToggleComplete(task, e)}
            className={`w-5 h-5 rounded-full border flex items-center justify-center text-[10px] transition-all ${
              state.isCompleted
                ? 'bg-emerald-500 border-emerald-500 text-white'
                : 'border-gray-400 opacity-80 sm:opacity-0 group-hover:opacity-100 hover:bg-emerald-500 hover:border-emerald-500 hover:text-white text-transparent'
            }`}
            title={state.isCompleted ? 'Reopen Task' : 'Mark Complete'}
          >
            ✓
          </button>
        </div>

        {state.isOverdue && (
          <div className="mb-2">
            <span className="text-[10px] px-2 py-0.5 rounded text-white bg-rose-500 font-semibold">
              Delayed by {state.daysDelayed} {state.daysDelayed === 1 ? 'day' : 'days'}
            </span>
          </div>
        )}

        {task.tags && task.tags.length > 0 && (
          <div className="flex flex-wrap gap-1 mb-2">
            {task.tags.some((t) => t.toLowerCase() === 'unplanned') ? (
              <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-amber-500/15 text-amber-500 border border-amber-500/30">⚡ Unplanned</span>
            ) : task.tags.some((t) => t.toLowerCase() === 'planned') ? (
              <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-purple-500/15 text-purple-500 border border-purple-500/30">📅 Planned</span>
            ) : null}
            {task.tags
              .filter((t) => t.toLowerCase() !== 'planned' && t.toLowerCase() !== 'unplanned')
              .slice(0, 3)
              .map((tag) => (
                <span key={tag} className="text-[10px] px-2 py-0.5 rounded-full" style={{ background: isDark ? '#2a2a3a' : '#e5e2f0', color: mutedColor }}>
                  {tag}
                </span>
              ))}
          </div>
        )}

        {/* Remark & Reason indicators */}
        {(task.remark || task.reason) && (
          <div className="space-y-1 mb-2 text-[10px]">
            {task.remark && (
              <p className="px-2 py-1 rounded-lg bg-cyan-500/10 text-cyan-500 truncate" title={`Remark: ${task.remark}`}>
                💬 <strong>Remark:</strong> {task.remark}
              </p>
            )}
            {task.reason && (
              <p className="px-2 py-1 rounded-lg bg-amber-500/10 text-amber-500 truncate" title={`Reason: ${task.reason}`}>
                ⚠️ <strong>Reason:</strong> {task.reason}
              </p>
            )}
          </div>
        )}

        {(task.subtasks || []).length > 0 && (
          <div className="mb-2">
            <div className="flex items-center gap-2">
              <div className="flex-1 h-1.5 rounded-full" style={{ background: isDark ? '#2a2a3a' : '#e5e2f0' }}>
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${((task.subtasks || []).filter((s) => s.is_completed).length / (task.subtasks || []).length) * 100}%`,
                    background: '#8b5cf6',
                  }}
                />
              </div>
              <span className="text-[10px]" style={{ color: mutedColor }}>
                {(task.subtasks || []).filter((s) => s.is_completed).length}/{(task.subtasks || []).length}
              </span>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between pt-1">
          <div className="flex items-center gap-2">
            {assignee && (
              <span
                className="w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold text-white"
                style={{ background: 'linear-gradient(135deg, #9333ea, #06b6d4)' }}
                title={assignee.full_name}
              >
                {assignee.full_name?.charAt(0)}
              </span>
            )}
            {task.due_date && !state.isCompleted && (
              <span className="text-[10px]" style={{ color: mutedColor }}>
                📅 {new Date(task.due_date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
              </span>
            )}
            {state.isCompleted && (
              <span className="text-[10px] text-emerald-500 font-medium">
                ✅ {task.completed_at ? new Date(task.completed_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : task.due_date || 'Done'}
              </span>
            )}
          </div>
          <span className="text-[10px] font-semibold uppercase" style={{ color: priorityColors[task.priority] }}>
            {task.priority}
          </span>
        </div>
      </motion.div>
    );
  };

  const currentModeView = taskView === 'list' || taskView === 'gantt' ? taskView : 'kanban';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col xl:flex-row items-start xl:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold" style={{ color: textColor }}>Task Management</h1>
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <span className="text-xs px-2.5 py-1 rounded-full font-medium" style={{ background: 'rgba(139,92,246,0.1)', color: '#a855f7' }}>
              Showing: {filteredTasks.length}
            </span>
            <span className="text-xs px-2.5 py-1 rounded-full font-medium" style={{ background: 'rgba(16,185,129,0.1)', color: '#10b981' }}>
              Done: {filteredTasks.filter((t) => t.status === 'done').length}
            </span>
            {overdueCount > 0 && (
              <span className="text-xs px-2.5 py-1 rounded-full font-medium" style={{ background: 'rgba(244,63,94,0.1)', color: '#f43f5e' }}>
                Overdue: {overdueCount}
              </span>
            )}
            <span className="text-xs px-2.5 py-1 rounded-full font-medium" style={{ background: isDark ? '#1e1e2d' : '#f3f0ff', color: mutedColor }}>
              {effectiveDate ? `Date: ${effectiveDate}` : 'All Tasks Till Date'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto">
          {/* View Mode Switcher */}
          <div className="flex rounded-xl p-1 border" style={{ borderColor, background: isDark ? '#12121a' : '#f8f7ff' }}>
            {(['kanban', 'list', 'gantt'] as const).map((v) => (
              <button
                type="button"
                key={v}
                onClick={() => setTaskView(v)}
                data-testid={`tasks-view-${v}`}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors"
                style={{
                  background: currentModeView === v ? 'rgba(139,92,246,0.18)' : 'transparent',
                  color: currentModeView === v ? '#a855f7' : mutedColor,
                }}
              >
                {v === 'kanban' ? '🗂️ Board' : v === 'list' ? '📋 List' : '📊 Gantt'}
              </button>
            ))}
          </div>

          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => setSelectedTaskId('new')}
            data-testid="tasks-add-single-btn"
            className="btn-primary text-xs py-2 px-3.5"
          >
            ＋ Add Task
          </motion.button>

          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => setBulkAddOpen(true)}
            data-testid="tasks-add-multiple-btn"
            className="px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors hover:bg-purple-500/10"
            style={{ borderColor, color: '#a855f7' }}
          >
            ＋＋ Add Multiple
          </motion.button>
        </div>
      </div>

      {/* Filters & Date Controls Bar */}
      <div className="glass-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Filter tasks, remarks, reasons..."
            className="input-field py-1.5 text-xs w-52"
          />

          {isAdmin && (
            <>
              <select
                value={taskScope}
                onChange={(e) => {
                  const val = e.target.value as 'my_tasks' | 'team_tasks';
                  setTaskScope(val);
                  if (val === 'my_tasks') {
                    setSelectedTeamId('all');
                    setSelectedMemberId('all');
                  }
                }}
                className="input-field py-1.5 text-xs font-semibold"
                style={{ width: 'auto' }}
              >
                <option value="my_tasks">👤 My Tasks</option>
                <option value="team_tasks">👥 Team Tasks</option>
              </select>

              {taskScope === 'team_tasks' && (
                <>
                  <select
                    value={selectedTeamId}
                    onChange={(e) => {
                      setSelectedTeamId(e.target.value);
                      setSelectedMemberId('all');
                    }}
                    className="input-field py-1.5 text-xs font-semibold"
                    style={{ width: 'auto' }}
                  >
                    <option value="all">🏢 All Teams</option>
                    {teams.map((team) => (
                      <option key={team.id} value={team.id}>{team.name}</option>
                    ))}
                  </select>

                  <select
                    value={selectedMemberId}
                    onChange={(e) => setSelectedMemberId(e.target.value)}
                    className="input-field py-1.5 text-xs font-semibold"
                    style={{ width: 'auto' }}
                  >
                    <option value="all">👤 All Members ({availableMembers.length})</option>
                    {availableMembers.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.full_name || member.email}
                      </option>
                    ))}
                  </select>
                </>
              )}
            </>
          )}

          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            data-testid="tasks-status-filter"
            className="input-field py-1.5 text-xs"
            style={{ width: 'auto' }}
          >
            <optgroup label="Views">
              <option value="all">All Statuses</option>
              <option value="pending">Pending Only</option>
              <option value="due_today">Due Today</option>
              <option value="overdue">Overdue</option>
              <option value="previous">Previous Tasks (Past)</option>
              <option value="completed">Completed</option>
            </optgroup>
            <optgroup label="Remarks & Reasons">
              <option value="with_remark">💬 With Remark</option>
              <option value="with_reason">⚠️ With Reason</option>
            </optgroup>
            <optgroup label="Plan Type">
              <option value="planned">📅 Planned</option>
              <option value="unplanned">⚡ Unplanned</option>
            </optgroup>
            <optgroup label="Priority">
              <option value="urgent">🔴 Urgent</option>
              <option value="high">🟠 High</option>
              <option value="medium">🟡 Medium</option>
              <option value="low">🟢 Low</option>
            </optgroup>
          </select>
        </div>

        {/* Date Filter & Quick Date Presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setSelectedDate(todayStr);
              if (filter === 'previous') setFilter('all');
            }}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors"
            style={{
              background: effectiveDate === todayStr ? 'rgba(139,92,246,0.16)' : 'transparent',
              color: effectiveDate === todayStr ? '#a855f7' : mutedColor,
              borderColor,
            }}
          >
            Today
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedDate('');
              if (filter === 'previous') setFilter('all');
            }}
            data-testid="tasks-all-till-date-btn"
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors"
            style={{
              background: effectiveDate === '' ? 'rgba(139,92,246,0.16)' : 'transparent',
              color: effectiveDate === '' ? '#a855f7' : mutedColor,
              borderColor,
            }}
          >
            All Till Date
          </button>

          <input
            type="date"
            value={selectedDate}
            onChange={(e) => {
              setSelectedDate(e.target.value);
              if (filter === 'previous') setFilter('all');
            }}
            data-testid="tasks-date-input"
            className="input-field py-1.5 text-xs"
            style={{ width: 'auto' }}
            aria-label="Filter tasks by due date"
          />
          {selectedDate && (
            <button
              type="button"
              onClick={() => setSelectedDate('')}
              data-testid="tasks-clear-date-btn"
              className="px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors hover:bg-purple-500/20 border"
              style={{ color: mutedColor, borderColor }}
              title="Clear date filter (show all tasks till date)"
              aria-label="Clear date filter"
            >
              ✕ Clear
            </button>
          )}
        </div>
      </div>

      {/* Main Task Views */}
      {currentModeView === 'gantt' ? (
        <GanttBoard filteredTasks={filteredTasks} />
      ) : currentModeView === 'list' ? (
        /* ─── LIST VIEW (great for previous tasks, remarks, reasons & quick editing) ─── */
        <div className="space-y-5">
          {filteredSections.map((section) => (
            <div key={section.key} className="glass-card overflow-hidden">
              <div className="flex items-center gap-2 px-4 py-3 border-b" style={{ borderColor }}>
                <span>{section.icon}</span>
                <span className="text-sm font-bold" style={{ color: section.color }}>{section.label}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs whitespace-nowrap">
                  <thead>
                    <tr className="border-b" style={{ borderColor, color: mutedColor }}>
                      <th className="p-3 font-semibold">Done</th>
                      <th className="p-3 font-semibold">Task</th>
                      <th className="p-3 font-semibold">Status</th>
                      <th className="p-3 font-semibold">Priority</th>
                      <th className="p-3 font-semibold">Assignee</th>
                      <th className="p-3 font-semibold">Due Date</th>
                      <th className="p-3 font-semibold">Remark</th>
                      <th className="p-3 font-semibold">Reason</th>
                      <th className="p-3 font-semibold">Edit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor }}>
                    {section.tasks.map((task) => {
                      const assignee = task.assignee || teamMembers.find((m) => m.id === task.assignee_id);
                      const isDone = task.status === 'done';
                      const sc = statusConfig[task.status];
                      return (
                        <tr
                          key={task.id}
                          onClick={() => setSelectedTaskId(task.id)}
                          className="cursor-pointer hover:bg-purple-500/5 transition-colors"
                        >
                          <td className="p-3" onClick={(e) => handleToggleComplete(task, e)}>
                            <button
                              type="button"
                              className={`w-5 h-5 rounded-full border flex items-center justify-center text-[10px] ${
                                isDone ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-gray-400'
                              }`}
                            >
                              {isDone ? '✓' : ''}
                            </button>
                          </td>
                          <td className="p-3 max-w-[260px] truncate font-medium" style={{ color: textColor }}>
                            <span className={isDone ? 'line-through opacity-60' : ''}>{task.title}</span>
                          </td>
                          <td className="p-3">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold" style={{ background: `${sc.color}18`, color: sc.color }}>
                              {sc.icon} {sc.label}
                            </span>
                          </td>
                          <td className="p-3">
                            <span className={`badge badge-${task.priority}`}>{task.priority}</span>
                          </td>
                          <td className="p-3" style={{ color: mutedColor }}>{assignee?.full_name || 'Unassigned'}</td>
                          <td className="p-3" style={{ color: mutedColor }}>{task.due_date || '—'}</td>
                          <td className="p-3 max-w-[180px] truncate" style={{ color: task.remark ? '#06b6d4' : mutedColor }}>
                            {task.remark || '—'}
                          </td>
                          <td className="p-3 max-w-[180px] truncate" style={{ color: task.reason ? '#f59e0b' : mutedColor }}>
                            {task.reason || '—'}
                          </td>
                          <td className="p-3">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedTaskId(task.id);
                              }}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-purple-500/15 text-purple-500 hover:bg-purple-500/25"
                            >
                              ✏️ Edit
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* ─── KANBAN VIEW ─── */
        <div className="space-y-6">
          {filteredSections.map((section) => (
            <div key={section.key}>
              <div className="flex items-center gap-2 mb-3 px-1">
                <span>{section.icon}</span>
                <span className="text-sm font-bold" style={{ color: section.color }}>{section.label}</span>
                <div className="flex-1 h-px" style={{ background: `${section.color}30` }} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 pb-4" style={{ minHeight: 120 }}>
                {(Object.keys(statusConfig) as Task['status'][]).map((status) => {
                  const config = statusConfig[status];
                  const columnTasks = section.tasks.filter((t) => t.status === status);
                  return (
                    <div
                      key={status}
                      className="kanban-column"
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => handleDrop(status)}
                    >
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <span className="text-sm">{config.icon}</span>
                          <span className="text-xs font-semibold" style={{ color: textColor }}>{config.label}</span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full font-medium" style={{ background: `${config.color}20`, color: config.color }}>
                            {columnTasks.length}
                          </span>
                        </div>
                      </div>
                      <div className="space-y-3">
                        <AnimatePresence>
                          {columnTasks.map((task) => renderTaskCard(task))}
                        </AnimatePresence>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {filteredSections.length === 0 && (
        <div className="glass-card p-8 text-center">
          <p className="text-sm" style={{ color: mutedColor }}>
            {effectiveDate ? 'No tasks matching this date and filter.' : 'No tasks found till date matching your filter.'}
          </p>
        </div>
      )}
    </div>
  );
}
