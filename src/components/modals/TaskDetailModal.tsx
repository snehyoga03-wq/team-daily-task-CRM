'use client';

import { useAppStore, Task } from '@/lib/store';
import { useAuthStore } from '@/lib/auth';
import { motion, AnimatePresence } from 'framer-motion';
import { useState, useEffect, useRef } from 'react';
import * as dataService from '@/lib/dataService';
import { sendWhatsAppReminder } from '@/lib/whatsapp';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, getDay, isSameDay, addMonths, subMonths } from 'date-fns';

const REMARK_PRESETS = [
  'Completed on time',
  'In progress as planned',
  'Sent for client/team review',
  'Partially completed',
  'Needs follow-up',
  'Rescheduled',
];

const REASON_PRESETS = [
  'Waiting for client approval',
  'Pending shoot / raw footage',
  'Blocked by dependency',
  'Bandwidth / workload issue',
  'Priority shifted',
  'Technical / tool issue',
];

function parseDateSafe(dateStr?: string | null): Date | null {
  if (!dateStr) return null;
  const normalized = dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`;
  const d = new Date(normalized);
  return isNaN(d.getTime()) ? null : d;
}

export default function TaskDetailModal() {
  const {
    theme,
    selectedTaskId,
    setSelectedTaskId,
    tasks,
    updateTask,
    deleteTask,
    addTask,
    teamMembers,
    taskPrefillMemberId,
    setTaskPrefillMemberId,
  } = useAppStore();
  const { currentUser } = useAuthStore();
  const isDark = theme === 'dark';

  const isAdmin = currentUser?.role === 'admin';
  const isNew = selectedTaskId === 'new' || Boolean(selectedTaskId?.startsWith('new:'));
  const canEditTaskDetails = isAdmin || isNew;
  const prefillDateStr = selectedTaskId?.startsWith('new:') ? selectedTaskId.slice(4) : null;
  const task = isNew ? null : tasks.find((t) => t.id === selectedTaskId);

  const todayStr = format(new Date(), 'yyyy-MM-dd');

  // States
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [remark, setRemark] = useState('');
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState<Task['status']>('todo');
  const [priority, setPriority] = useState<Task['priority']>('medium');
  const [assigneeId, setAssigneeId] = useState<string | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [newTag, setNewTag] = useState('');

  // Date / Time / Duration Picker states
  const [activeDateTab, setActiveDateTab] = useState<'date' | 'duration'>('date');
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [startDate, setStartDate] = useState<Date | null>(null);
  const [selectedTime, setSelectedTime] = useState<string>('none');
  const [selectedReminder, setSelectedReminder] = useState<string>('none');
  const [selectedRepeat, setSelectedRepeat] = useState<string>('none');
  const [recurrenceDay, setRecurrenceDay] = useState<number | null>(null);
  const [durationMinutes, setDurationMinutes] = useState<number>(0);
  const [dependsOn, setDependsOn] = useState<string[]>([]);
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);

  // Subtasks & Comments
  const [subtasks, setSubtasks] = useState<any[]>([]);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [comments, setComments] = useState<any[]>([]);
  const [newCommentText, setNewCommentText] = useState('');

  // Action states
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isSendingWhatsApp, setIsSendingWhatsApp] = useState(false);
  const [waFeedback, setWaFeedback] = useState<string | null>(null);

  const pickerRef = useRef<HTMLDivElement>(null);

  const textColor = isDark ? '#e4e4e7' : '#1e1b2e';
  const mutedColor = isDark ? '#71717a' : '#6b6880';
  const borderColor = isDark ? '#2a2a3a' : '#e5e2f0';
  const inputBg = isDark ? '#12121a' : '#f5f3ff';

  useEffect(() => {
    setSaveError(null);
    setConfirmDelete(false);
    setWaFeedback(null);

    if (task) {
      setTitle(task.title || '');
      setDescription(task.description || '');
      setRemark(task.remark || '');
      setReason(task.reason || '');
      setStatus(task.status || 'todo');
      setPriority(task.priority || 'medium');
      setAssigneeId(task.assignee_id || null);
      setTags(task.tags || []);

      const parsedDue = parseDateSafe(task.due_date);
      const parsedStart = parseDateSafe(task.start_date);
      setSelectedDate(parsedDue);
      setStartDate(parsedStart);
      setCurrentMonth(parsedDue || new Date());
      setSelectedTime(task.due_time || 'none');
      setSelectedReminder(task.reminder || 'none');
      setSelectedRepeat(task.recurrence_pattern || 'none');
      setRecurrenceDay(task.recurrence_day ?? null);
      setDurationMinutes(task.duration_minutes || 0);
      setDependsOn(task.depends_on || []);

      loadSubtasksAndComments(task.id);
    } else if (isNew) {
      const initialDue = parseDateSafe(prefillDateStr) || new Date();
      setTitle('');
      setDescription('');
      setRemark('');
      setReason('');
      setStatus('todo');
      setPriority('medium');
      setAssigneeId(taskPrefillMemberId || currentUser?.id || null);
      setTags(['Planned']);
      setSelectedDate(initialDue);
      setStartDate(null);
      setCurrentMonth(initialDue);
      setSelectedTime('none');
      setSelectedReminder('none');
      setSelectedRepeat('none');
      setRecurrenceDay(null);
      setDurationMinutes(0);
      setDependsOn([]);
      setSubtasks([]);
      setComments([]);
    }
  }, [task?.id, selectedTaskId, isNew, prefillDateStr]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (pickerRef.current && !pickerRef.current.contains(event.target as Node)) {
        setIsDatePickerOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selectedTaskId) {
        if (isDatePickerOpen) {
          setIsDatePickerOpen(false);
        } else {
          handleClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedTaskId, isDatePickerOpen]);

  const handleClose = () => {
    setSelectedTaskId(null);
    if (taskPrefillMemberId) setTaskPrefillMemberId(null);
  };

  const loadSubtasksAndComments = async (taskId: string) => {
    try {
      const [fetchedSubtasks, fetchedComments] = await Promise.all([
        dataService.fetchSubtasks(taskId),
        dataService.fetchTaskComments(taskId),
      ]);
      setSubtasks(fetchedSubtasks || []);
      setComments(fetchedComments || []);
    } catch (err) {
      console.error('Failed to load subtasks or comments:', err);
    }
  };

  const handleSave = async () => {
    if (!task && !isNew) return;
    if (!title.trim()) {
      setSaveError('Task title is required.');
      return;
    }
    setIsSaving(true);
    setSaveError(null);
    try {
      const updates: any = canEditTaskDetails
        ? {
            title: title.trim(),
            description: description.trim() || null,
            remark: remark.trim() || null,
            reason: reason.trim() || null,
            status,
            priority,
            assignee_id: assigneeId,
            tags,
            due_date: selectedDate ? format(selectedDate, 'yyyy-MM-dd') : null,
            start_date: startDate ? format(startDate, 'yyyy-MM-dd') : null,
            depends_on: dependsOn,
            due_time: selectedTime !== 'none' ? selectedTime : null,
            reminder: selectedReminder !== 'none' ? selectedReminder : null,
            duration_minutes: durationMinutes > 0 ? durationMinutes : null,
            is_recurring: selectedRepeat !== 'none',
            recurrence_pattern: selectedRepeat !== 'none' ? selectedRepeat : null,
            recurrence_day: recurrenceDay,
            estimated_hours: durationMinutes > 0 ? durationMinutes / 60 : null,
            completed_at: status === 'done' ? (task?.completed_at || new Date().toISOString()) : null,
            updated_at: new Date().toISOString(),
          }
        : {
            remark: remark.trim() || null,
            reason: reason.trim() || null,
            status,
            completed_at: status === 'done' ? (task?.completed_at || new Date().toISOString()) : null,
            updated_at: new Date().toISOString(),
          };

      if (isNew) {
        if (!updates.creator_id && currentUser?.id) updates.creator_id = currentUser.id;
        const created = await dataService.createTask(updates);
        const createdSubtasks = [];
        for (let i = 0; i < subtasks.length; i++) {
          const newSub = await dataService.createSubtask({
            task_id: created.id,
            title: subtasks[i].title,
            is_completed: subtasks[i].is_completed,
            order_index: i,
          });
          createdSubtasks.push(newSub);
        }
        addTask({
          ...created,
          subtasks: createdSubtasks,
          assignee: teamMembers.find((m) => m.id === assigneeId) || null,
        });
      } else {
        const updated = await dataService.updateTask(task!.id, updates);
        updateTask(task!.id, {
          ...updated,
          subtasks,
          assignee: teamMembers.find((m) => m.id === assigneeId) || null,
        });
      }

      handleClose();
    } catch (err: any) {
      console.error('Error saving task:', err);
      setSaveError(err?.message || 'Failed to save task.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!task || !isAdmin) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    try {
      await dataService.deleteTask(task.id);
      deleteTask(task.id);
      handleClose();
    } catch (err: any) {
      console.error('Error deleting task:', err);
      setSaveError(err?.message || 'Failed to delete task.');
    }
  };

  const handleAddSubtask = async () => {
    if (!canEditTaskDetails || !newSubtaskTitle.trim() || (!task && !isNew)) return;
    if (isNew) {
      setSubtasks([...subtasks, { id: Date.now().toString(), title: newSubtaskTitle.trim(), is_completed: false }]);
      setNewSubtaskTitle('');
      return;
    }
    try {
      const newSub = await dataService.createSubtask({
        task_id: task!.id,
        title: newSubtaskTitle.trim(),
        is_completed: false,
        order_index: subtasks.length,
      });
      const nextSubs = [...subtasks, newSub];
      setSubtasks(nextSubs);
      setNewSubtaskTitle('');
      updateTask(task!.id, { subtasks: nextSubs });
    } catch (err) {
      console.error('Error adding subtask:', err);
    }
  };

  const handleToggleSubtask = async (sub: any) => {
    if (!task && !isNew) return;
    if (isNew) {
      setSubtasks(subtasks.map((s) => (s.id === sub.id ? { ...s, is_completed: !s.is_completed } : s)));
      return;
    }
    try {
      const updated = await dataService.updateSubtask(sub.id, { is_completed: !sub.is_completed });
      const newSubs = subtasks.map((s) => (s.id === sub.id ? updated : s));
      setSubtasks(newSubs);
      updateTask(task!.id, { subtasks: newSubs });
    } catch (err) {
      console.error('Error toggling subtask:', err);
    }
  };

  const handleDeleteSubtask = async (subId: string) => {
    if (!canEditTaskDetails || (!task && !isNew)) return;
    if (isNew) {
      setSubtasks(subtasks.filter((s) => s.id !== subId));
      return;
    }
    try {
      await dataService.deleteSubtask(subId);
      const newSubs = subtasks.filter((s) => s.id !== subId);
      setSubtasks(newSubs);
      updateTask(task!.id, { subtasks: newSubs });
    } catch (err) {
      console.error('Error deleting subtask:', err);
    }
  };

  const handleAddComment = async () => {
    if (!newCommentText.trim() || !task || !currentUser) return;
    try {
      const newComment = await dataService.createTaskComment({
        task_id: task.id,
        user_id: currentUser.id,
        content: newCommentText.trim(),
      });
      setComments([...comments, newComment]);
      setNewCommentText('');
    } catch (err) {
      console.error('Error adding comment:', err);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      await dataService.deleteTaskComment(commentId);
      setComments(comments.filter((c) => c.id !== commentId));
    } catch (err) {
      console.error('Error deleting comment:', err);
    }
  };

  const handleAddTag = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && newTag.trim()) {
      e.preventDefault();
      if (!tags.includes(newTag.trim())) {
        setTags([...tags, newTag.trim()]);
      }
      setNewTag('');
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    setTags(tags.filter((t) => t !== tagToRemove));
  };

  // Calendar grid logic
  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });
  const startDayOfWeek = getDay(monthStart);
  const emptyCells = Array.from({ length: startDayOfWeek === 0 ? 6 : startDayOfWeek - 1 });

  const isPastTask = Boolean(task?.due_date && task.due_date < todayStr);

  if (!task && !isNew) return null;

  return (
    <AnimatePresence>
      {selectedTaskId && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-md"
            onClick={handleClose}
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: 'spring', damping: 26, stiffness: 350 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="task-modal-heading"
            className="fixed inset-2 top-3 bottom-3 sm:inset-x-4 sm:top-6 sm:bottom-6 md:inset-x-auto md:left-1/2 md:-translate-x-1/2 md:w-full md:max-w-4xl z-50 flex rounded-3xl overflow-y-auto md:overflow-hidden glass-card shadow-2xl flex-col md:flex-row max-h-[94vh]"
            style={{
              background: isDark ? 'rgba(15,15,22,0.97)' : 'rgba(255,255,255,0.98)',
              border: `1px solid ${borderColor}`,
            }}
          >
            {/* Left Content Area */}
            <div className="flex-1 p-4 sm:p-6 md:p-7 overflow-y-auto space-y-5 flex flex-col justify-between">
              <div className="space-y-5">
                {/* Modal Banner */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span id="task-modal-heading" className="text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded-full" style={{ background: 'rgba(139,92,246,0.12)', color: '#a855f7' }}>
                      {isNew ? '✨ New Task' : !canEditTaskDetails ? (isPastTask ? `📜 Previous Task (${task?.due_date})` : '📋 Task Details') : isPastTask ? `📜 Previous Task (${task?.due_date})` : '✏️ Edit Task'}
                    </span>
                    {!canEditTaskDetails ? (
                      <span className="text-[11px] font-medium" style={{ color: mutedColor }}>
                        View only • Status &amp; remarks editable
                      </span>
                    ) : isPastTask ? (
                      <span className="text-[11px] font-medium" style={{ color: mutedColor }}>
                        All fields editable
                      </span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="w-8 h-8 rounded-xl flex items-center justify-center text-sm hover:bg-purple-500/10"
                    style={{ color: mutedColor }}
                    aria-label="Close task dialog"
                  >
                    ✕
                  </button>
                </div>

                {saveError && (
                  <div role="alert" className="p-3 rounded-xl bg-rose-500/10 text-rose-500 text-xs font-medium border border-rose-500/20">
                    ⚠️ {saveError}
                  </div>
                )}

                {/* Title & Description */}
                <div className="space-y-2.5">
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    readOnly={!canEditTaskDetails}
                    disabled={!canEditTaskDetails}
                    data-testid="task-title-input"
                    className={`w-full bg-transparent text-lg font-bold outline-none border-b pb-1.5 focus:border-purple-500 ${!canEditTaskDetails ? 'opacity-80 cursor-default' : ''}`}
                    placeholder="Task title..."
                    style={{ color: textColor, borderColor }}
                    autoFocus={canEditTaskDetails}
                  />
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    readOnly={!canEditTaskDetails}
                    disabled={!canEditTaskDetails}
                    data-testid="task-description-input"
                    className={`w-full bg-transparent text-sm outline-none resize-y min-h-[64px] rounded-xl p-2.5 border ${!canEditTaskDetails ? 'opacity-80 cursor-default' : ''}`}
                    placeholder={canEditTaskDetails ? 'Add task details, links, or instructions...' : 'No description provided'}
                    style={{ color: textColor, background: inputBg, borderColor }}
                  />
                </div>

                {/* Date & Time Row */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={!canEditTaskDetails}
                    onClick={() => canEditTaskDetails && setIsDatePickerOpen(true)}
                    className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold shadow-sm transition-all ${!canEditTaskDetails ? 'opacity-70 cursor-not-allowed' : ''}`}
                    style={{
                      background: selectedDate ? 'rgba(139,92,246,0.15)' : inputBg,
                      color: selectedDate ? '#a855f7' : mutedColor,
                      border: `1px solid ${selectedDate ? 'rgba(139,92,246,0.3)' : borderColor}`,
                    }}
                  >
                    📅 {selectedDate ? format(selectedDate, 'MMM d, yyyy') : 'Set Date & Time'}
                    {selectedTime !== 'none' && ` @ ${selectedTime}`}
                    {selectedRepeat !== 'none' && ` 🔁`}
                  </button>

                  <input
                    type="date"
                    aria-label="Quick due date"
                    data-testid="task-due-date-input"
                    disabled={!canEditTaskDetails}
                    value={selectedDate ? format(selectedDate, 'yyyy-MM-dd') : ''}
                    onChange={(e) => setSelectedDate(parseDateSafe(e.target.value))}
                    className={`px-3 py-1.5 rounded-xl text-xs outline-none border ${!canEditTaskDetails ? 'opacity-70 cursor-not-allowed' : ''}`}
                    style={{ background: inputBg, color: textColor, borderColor }}
                  />

                  {durationMinutes > 0 && (
                    <span
                      className="px-3 py-1.5 rounded-xl text-[10px] font-bold"
                      style={{
                        background: 'rgba(6,182,212,0.12)',
                        color: '#06b6d4',
                        border: `1px solid rgba(6,182,212,0.2)`,
                      }}
                    >
                      ⏱️ {durationMinutes >= 60 ? `${Math.floor(durationMinutes / 60)}h ${durationMinutes % 60}m` : `${durationMinutes}m`}
                    </span>
                  )}
                </div>

                {/* Separate Remark & Reason Sections */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  {/* Remark Option */}
                  <div className="p-3.5 rounded-2xl border space-y-2" style={{ background: isDark ? 'rgba(6,182,212,0.05)' : 'rgba(6,182,212,0.04)', borderColor: 'rgba(6,182,212,0.25)' }}>
                    <div className="flex items-center justify-between">
                      <label htmlFor="task-remark-input" className="text-xs font-bold uppercase tracking-wider text-cyan-500">
                        💬 Remark
                      </label>
                      {remark && (
                        <button type="button" onClick={() => setRemark('')} className="text-[10px] hover:underline" style={{ color: mutedColor }}>
                          Clear
                        </button>
                      )}
                    </div>
                    <select
                      aria-label="Select remark preset"
                      data-testid="task-remark-preset"
                      value={REMARK_PRESETS.includes(remark) ? remark : ''}
                      onChange={(e) => {
                        if (e.target.value) setRemark(e.target.value);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-xl text-xs outline-none border"
                      style={{ background: inputBg, color: textColor, borderColor }}
                    >
                      <option value="">Choose a quick remark...</option>
                      {REMARK_PRESETS.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                    <textarea
                      id="task-remark-input"
                      data-testid="task-remark-input"
                      rows={2}
                      value={remark}
                      onChange={(e) => setRemark(e.target.value)}
                      placeholder="Write task remark / update note..."
                      className="w-full px-3 py-2 rounded-xl text-xs outline-none border resize-y"
                      style={{ background: inputBg, color: textColor, borderColor }}
                    />
                  </div>

                  {/* Reason Option */}
                  <div className="p-3.5 rounded-2xl border space-y-2" style={{ background: isDark ? 'rgba(245,158,11,0.05)' : 'rgba(245,158,11,0.04)', borderColor: 'rgba(245,158,11,0.25)' }}>
                    <div className="flex items-center justify-between">
                      <label htmlFor="task-reason-input" className="text-xs font-bold uppercase tracking-wider text-amber-500">
                        ⚠️ Reason
                      </label>
                      {reason && (
                        <button type="button" onClick={() => setReason('')} className="text-[10px] hover:underline" style={{ color: mutedColor }}>
                          Clear
                        </button>
                      )}
                    </div>
                    <select
                      aria-label="Select reason preset"
                      data-testid="task-reason-preset"
                      value={REASON_PRESETS.includes(reason) ? reason : ''}
                      onChange={(e) => {
                        if (e.target.value) setReason(e.target.value);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-xl text-xs outline-none border"
                      style={{ background: inputBg, color: textColor, borderColor }}
                    >
                      <option value="">Choose delay / blocker reason...</option>
                      {REASON_PRESETS.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                    <textarea
                      id="task-reason-input"
                      data-testid="task-reason-input"
                      rows={2}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Write reason for delay, carry-forward, or pending status..."
                      className="w-full px-3 py-2 rounded-xl text-xs outline-none border resize-y"
                      style={{ background: inputBg, color: textColor, borderColor }}
                    />
                  </div>
                </div>

                {/* Subtasks Section */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: mutedColor }}>
                    Checklist ({subtasks.filter((s) => s.is_completed).length}/{subtasks.length})
                  </h3>
                  <div className="space-y-2">
                    {subtasks.map((sub) => (
                      <div
                        key={sub.id}
                        className="flex items-center gap-3 py-2 px-3 rounded-xl transition-all"
                        style={{ background: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.03)' }}
                      >
                        <input
                          type="checkbox"
                          checked={sub.is_completed}
                          onChange={() => handleToggleSubtask(sub)}
                          className="w-4 h-4 rounded border-purple-500 text-purple-600 focus:ring-purple-500 cursor-pointer"
                        />
                        <span
                          className={`text-xs flex-1 ${sub.is_completed ? 'line-through' : ''}`}
                          style={{ color: sub.is_completed ? mutedColor : textColor }}
                        >
                          {sub.title}
                        </span>
                        {canEditTaskDetails && (
                          <button
                            type="button"
                            onClick={() => handleDeleteSubtask(sub.id)}
                            className="text-xs hover:text-red-500 transition-colors"
                            style={{ color: mutedColor }}
                          >
                            ❌
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  {canEditTaskDetails && (
                    <div className="flex gap-2">
                      <input
                        value={newSubtaskTitle}
                        onChange={(e) => setNewSubtaskTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddSubtask();
                          }
                        }}
                        placeholder="Add subtask..."
                        className="flex-1 px-3 py-2 rounded-xl text-xs outline-none"
                        style={{ background: inputBg, color: textColor, border: `1px solid ${borderColor}` }}
                      />
                      <button
                        type="button"
                        onClick={handleAddSubtask}
                        className="px-3 py-2 rounded-xl text-xs font-bold text-white"
                        style={{ background: 'linear-gradient(135deg, #8b5cf6, #06b6d4)' }}
                      >
                        ＋
                      </button>
                    </div>
                  )}
                </div>

                {/* Comments Section */}
                {!isNew && (
                  <div className="space-y-3 border-t pt-4" style={{ borderColor }}>
                    <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: mutedColor }}>Comments</h3>
                    <div className="space-y-3 max-h-[160px] overflow-y-auto pr-2">
                      {comments.map((comm) => (
                        <div key={comm.id} className="flex gap-3 text-xs items-start">
                          <div className="w-6 h-6 rounded-full flex items-center justify-center font-bold text-white text-[9px] flex-shrink-0" style={{ background: 'linear-gradient(135deg, #8b5cf6, #06b6d4)' }}>
                            {comm.user?.full_name?.charAt(0) || '?'}
                          </div>
                          <div className="flex-1 space-y-1">
                            <div className="flex justify-between">
                              <span className="font-semibold" style={{ color: textColor }}>{comm.user?.full_name || 'Team member'}</span>
                              <span className="text-[9px]" style={{ color: mutedColor }}>
                                {comm.created_at ? new Date(comm.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                              </span>
                            </div>
                            <p style={{ color: textColor }}>{comm.content}</p>
                          </div>
                          {currentUser && comm.user_id === currentUser.id && (
                            <button type="button" onClick={() => handleDeleteComment(comm.id)} className="text-[9px] hover:text-red-500" style={{ color: mutedColor }}>Delete</button>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="flex gap-2">
                      <input
                        value={newCommentText}
                        onChange={(e) => setNewCommentText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddComment();
                          }
                        }}
                        placeholder="Write a comment..."
                        className="flex-1 px-3 py-2 rounded-xl text-xs outline-none"
                        style={{ background: inputBg, color: textColor, border: `1px solid ${borderColor}` }}
                      />
                      <button
                        type="button"
                        onClick={handleAddComment}
                        className="px-3 py-2 rounded-xl text-xs font-bold text-white"
                        style={{ background: 'linear-gradient(135deg, #8b5cf6, #06b6d4)' }}
                      >
                        Send
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2.5 pt-4 border-t" style={{ borderColor }}>
                {!isNew && isAdmin && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDelete}
                      data-testid="task-delete-btn"
                      className="px-3.5 py-2 rounded-xl text-xs font-bold transition-all text-rose-500 hover:bg-rose-500/10 border border-rose-500/25"
                    >
                      {confirmDelete ? 'Confirm Delete?' : '🗑️ Delete'}
                    </button>
                    {confirmDelete && (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="text-xs px-2 py-1 rounded-lg"
                        style={{ color: mutedColor }}
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                )}
                <div className="flex-1" />
                {!isNew && task?.assignee?.phone && (
                  <button
                    type="button"
                    onClick={async () => {
                      setIsSendingWhatsApp(true);
                      setWaFeedback(null);
                      try {
                        await sendWhatsAppReminder(
                          task.assignee!.phone!,
                          `Hey ${task.assignee!.full_name?.split(' ')[0]}, reminder for task: ${task.title}`
                        );
                        setWaFeedback('Sent!');
                      } catch {
                        setWaFeedback('WA failed');
                      } finally {
                        setIsSendingWhatsApp(false);
                      }
                    }}
                    disabled={isSendingWhatsApp}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold text-white disabled:opacity-50"
                    style={{ background: '#25D366' }}
                  >
                    {isSendingWhatsApp ? 'Sending...' : waFeedback || '📱 WA Reminder'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 rounded-xl text-xs font-bold transition-all"
                  style={{ background: inputBg, color: textColor }}
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={isSaving || (canEditTaskDetails && !title.trim())}
                  data-testid="task-save-btn"
                  className="px-6 py-2 rounded-xl text-xs font-bold text-white disabled:opacity-50"
                  style={{ background: 'linear-gradient(135deg, #8b5cf6, #06b6d4)' }}
                >
                  {isSaving ? 'Saving...' : canEditTaskDetails ? 'Save Task' : 'Save Update'}
                </button>
              </div>
            </div>

            {/* Right Panel Area (Metadata Sidebar) */}
            <div
              className="w-full md:w-[270px] p-4 sm:p-6 space-y-4 flex-shrink-0 border-t md:border-t-0 md:border-l overflow-y-auto"
              style={{
                background: isDark ? 'rgba(20,20,30,0.45)' : 'rgba(240,238,252,0.45)',
                borderColor,
              }}
            >
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider block mb-1.5" style={{ color: mutedColor }}>
                  Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as any)}
                  data-testid="task-status-select"
                  className="w-full px-3 py-2 rounded-xl text-xs outline-none cursor-pointer"
                  style={{ background: inputBg, color: textColor, border: `1px solid ${borderColor}` }}
                >
                  <option value="todo">📋 To Do</option>
                  <option value="in_progress">🔄 In Progress</option>
                  <option value="review">👀 Review</option>
                  <option value="done">✅ Done</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider block mb-1.5" style={{ color: mutedColor }}>
                  Priority
                </label>
                <select
                  value={priority}
                  disabled={!canEditTaskDetails}
                  onChange={(e) => setPriority(e.target.value as any)}
                  data-testid="task-priority-select"
                  className={`w-full px-3 py-2 rounded-xl text-xs outline-none ${!canEditTaskDetails ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}
                  style={{ background: inputBg, color: textColor, border: `1px solid ${borderColor}` }}
                >
                  <option value="low">🟢 Low</option>
                  <option value="medium">🟡 Medium</option>
                  <option value="high">🟠 High</option>
                  <option value="urgent">🔴 Urgent</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider block mb-1.5" style={{ color: mutedColor }}>
                  Plan Type
                </label>
                <select
                  disabled={!canEditTaskDetails}
                  value={tags.some((t) => t.toLowerCase() === 'unplanned') ? 'Unplanned' : 'Planned'}
                  onChange={(e) => {
                    const val = e.target.value;
                    const cleanTags = tags.filter((t) => t.toLowerCase() !== 'planned' && t.toLowerCase() !== 'unplanned');
                    setTags([...cleanTags, val]);
                  }}
                  className={`w-full px-3 py-2 rounded-xl text-xs outline-none font-semibold ${!canEditTaskDetails ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}
                  style={{ background: inputBg, color: textColor, border: `1px solid ${borderColor}` }}
                >
                  <option value="Planned">📅 Planned</option>
                  <option value="Unplanned">⚡ Unplanned</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider block mb-1.5" style={{ color: mutedColor }}>
                  Assignee
                </label>
                <select
                  disabled={!canEditTaskDetails}
                  value={assigneeId || ''}
                  onChange={(e) => setAssigneeId(e.target.value || null)}
                  className={`w-full px-3 py-2 rounded-xl text-xs outline-none ${!canEditTaskDetails ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}
                  style={{ background: inputBg, color: textColor, border: `1px solid ${borderColor}` }}
                >
                  <option value="">Unassigned</option>
                  {teamMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider block mb-1.5" style={{ color: mutedColor }}>
                  Tags
                </label>
                <div className="flex flex-wrap gap-1 mb-2">
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="text-[10px] px-2 py-0.5 rounded-full flex items-center gap-1 font-medium"
                      style={{ background: isDark ? '#2a2a3a' : '#e5e2f0', color: textColor }}
                    >
                      {tag}
                      {canEditTaskDetails && (
                        <button type="button" onClick={() => handleRemoveTag(tag)} className="text-[8px] hover:text-red-500">
                          ✕
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                {canEditTaskDetails && (
                  <input
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    onKeyDown={handleAddTag}
                    placeholder="Press Enter to add tag"
                    className="w-full px-3 py-2 rounded-xl text-xs outline-none"
                    style={{ background: inputBg, color: textColor, border: `1px solid ${borderColor}` }}
                  />
                )}
              </div>

              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider block mb-1.5" style={{ color: mutedColor }}>
                  Dependencies (Blocks)
                </label>
                <div className="flex flex-wrap gap-1 mb-2">
                  {dependsOn.map((depId) => {
                    const depTask = tasks.find((t) => t.id === depId);
                    return (
                      <span
                        key={depId}
                        className="text-[10px] px-2 py-0.5 rounded-full flex items-center gap-1 font-medium"
                        style={{ background: 'rgba(244,63,94,0.1)', color: '#f43f5e' }}
                      >
                        {depTask ? depTask.title.substring(0, 15) + '...' : 'Unknown'}
                        {canEditTaskDetails && (
                          <button type="button" onClick={() => setDependsOn(dependsOn.filter((d) => d !== depId))} className="text-[8px] hover:text-red-500">
                            ✕
                          </button>
                        )}
                      </span>
                    );
                  })}
                </div>
                {canEditTaskDetails && (
                  <select
                    value=""
                    onChange={(e) => {
                      if (e.target.value && !dependsOn.includes(e.target.value)) {
                        setDependsOn([...dependsOn, e.target.value]);
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl text-xs outline-none cursor-pointer"
                    style={{ background: inputBg, color: textColor, border: `1px solid ${borderColor}` }}
                  >
                    <option value="">+ Add Dependency...</option>
                    {tasks
                      .filter((t) => t.id !== task?.id && !dependsOn.includes(t.id))
                      .map((t) => (
                        <option key={t.id} value={t.id}>{t.title}</option>
                      ))}
                  </select>
                )}
              </div>
            </div>

            {/* Date / Duration Picker Dialog */}
            {isDatePickerOpen && (
              <div
                ref={pickerRef}
                className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[60] w-[340px] p-5 rounded-3xl shadow-2xl"
                style={{
                  background: isDark ? '#1a1a26' : '#fff',
                  border: `1px solid ${borderColor}`,
                  boxShadow: '0 20px 50px rgba(0,0,0,0.4)',
                }}
              >
                <div className="flex border-b pb-2 mb-4" style={{ borderColor }}>
                  <button
                    type="button"
                    onClick={() => setActiveDateTab('date')}
                    className={`flex-1 text-center text-xs font-bold pb-1.5 ${activeDateTab === 'date' ? 'border-b-2 border-purple-500 text-purple-500' : ''}`}
                    style={{ color: activeDateTab === 'date' ? '#8b5cf6' : mutedColor }}
                  >
                    Date
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveDateTab('duration')}
                    className={`flex-1 text-center text-xs font-bold pb-1.5 ${activeDateTab === 'duration' ? 'border-b-2 border-purple-500 text-purple-500' : ''}`}
                    style={{ color: activeDateTab === 'duration' ? '#8b5cf6' : mutedColor }}
                  >
                    Duration
                  </button>
                </div>

                {activeDateTab === 'date' ? (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold" style={{ color: textColor }}>
                        {format(currentMonth, 'MMMM yyyy')}
                      </span>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setCurrentMonth(subMonths(currentMonth, 1))} className="p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-800 text-xs">◀</button>
                        <button type="button" onClick={() => setCurrentMonth(addMonths(currentMonth, 1))} className="p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-800 text-xs">▶</button>
                      </div>
                    </div>

                    <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold" style={{ color: mutedColor }}>
                      <span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span>
                    </div>

                    <div className="grid grid-cols-7 gap-1 text-center">
                      {emptyCells.map((_, idx) => <div key={`empty-${idx}`} />)}
                      {daysInMonth.map((day) => {
                        const isDue = selectedDate ? isSameDay(day, selectedDate) : false;
                        const isStart = startDate ? isSameDay(day, startDate) : false;
                        const isBetween = startDate && selectedDate && day > startDate && day < selectedDate;

                        return (
                          <button
                            type="button"
                            key={day.toString()}
                            onClick={() => {
                              if (!startDate || (startDate && selectedDate)) {
                                setStartDate(day);
                                setSelectedDate(day);
                              } else {
                                if (day < startDate) {
                                  setSelectedDate(startDate);
                                  setStartDate(day);
                                } else {
                                  setSelectedDate(day);
                                }
                              }
                            }}
                            className="h-7 w-full text-xs font-medium flex items-center justify-center transition-all relative"
                            style={{
                              background: isStart || isDue ? '#8b5cf6' : isBetween ? 'rgba(139,92,246,0.15)' : 'transparent',
                              color: isStart || isDue ? '#ffffff' : textColor,
                              fontWeight: isStart || isDue ? 'bold' : 'normal',
                              borderRadius: isStart && isDue ? '999px' : isStart ? '999px 0 0 999px' : isDue ? '0 999px 999px 0' : '0',
                            }}
                          >
                            {format(day, 'd')}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between text-xs pt-2 border-t" style={{ borderColor }}>
                      <span style={{ color: textColor }}>⏰ Time</span>
                      <input
                        type="time"
                        value={selectedTime === 'none' ? '' : selectedTime}
                        onChange={(e) => setSelectedTime(e.target.value || 'none')}
                        className="px-2 py-1 rounded-lg text-xs"
                        style={{ background: inputBg, color: textColor, border: `1px solid ${borderColor}` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-xs">
                      <span style={{ color: textColor }}>🔔 Reminder</span>
                      <select
                        value={selectedReminder}
                        onChange={(e) => setSelectedReminder(e.target.value)}
                        className="px-2 py-1 rounded-lg text-xs"
                        style={{ background: inputBg, color: textColor, border: `1px solid ${borderColor}` }}
                      >
                        <option value="none">None</option>
                        <option value="at_due">At due time</option>
                        <option value="5m">5 mins before</option>
                        <option value="15m">15 mins before</option>
                        <option value="30m">30 mins before</option>
                        <option value="1h">1 hour before</option>
                        <option value="1d">1 day before</option>
                      </select>
                    </div>

                    <div className="flex items-center justify-between text-xs">
                      <span style={{ color: textColor }}>🔁 Repeat</span>
                      <select
                        value={selectedRepeat}
                        onChange={(e) => {
                          setSelectedRepeat(e.target.value);
                          if (e.target.value === 'weekly') setRecurrenceDay(6);
                          else if (e.target.value === 'monthly') setRecurrenceDay(1);
                          else setRecurrenceDay(null);
                        }}
                        className="px-2 py-1 rounded-lg text-xs"
                        style={{ background: inputBg, color: textColor, border: `1px solid ${borderColor}` }}
                      >
                        <option value="none">None</option>
                        <option value="daily">Daily</option>
                        <option value="weekly">Weekly</option>
                        <option value="monthly">Monthly</option>
                        <option value="yearly">Yearly</option>
                      </select>
                    </div>

                    {selectedRepeat === 'weekly' && (
                      <div className="flex items-center justify-between text-xs">
                        <span style={{ color: textColor }}>📆 Day of Week</span>
                        <select
                          value={recurrenceDay ?? 6}
                          onChange={(e) => setRecurrenceDay(parseInt(e.target.value))}
                          className="px-2 py-1 rounded-lg text-xs"
                          style={{ background: inputBg, color: textColor, border: `1px solid ${borderColor}` }}
                        >
                          <option value={1}>Monday</option>
                          <option value={2}>Tuesday</option>
                          <option value={3}>Wednesday</option>
                          <option value={4}>Thursday</option>
                          <option value={5}>Friday</option>
                          <option value={6}>Saturday</option>
                        </select>
                      </div>
                    )}
                    {selectedRepeat === 'monthly' && (
                      <div className="flex items-center justify-between text-xs">
                        <span style={{ color: textColor }}>📆 Day of Month</span>
                        <input
                          type="number"
                          min={1}
                          max={31}
                          value={recurrenceDay ?? 1}
                          onChange={(e) => setRecurrenceDay(parseInt(e.target.value) || 1)}
                          className="px-2 py-1 rounded-lg text-xs w-16 text-center"
                          style={{ background: inputBg, color: textColor, border: `1px solid ${borderColor}` }}
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <span className="text-xs font-semibold block" style={{ color: textColor }}>
                        Specify Duration
                      </span>
                      <div className="flex gap-2 items-center">
                        <input
                          type="number"
                          placeholder="Hours"
                          value={durationMinutes > 0 ? Math.floor(durationMinutes / 60) : ''}
                          onChange={(e) => {
                            const hrs = parseInt(e.target.value) || 0;
                            const mins = durationMinutes % 60;
                            setDurationMinutes(hrs * 60 + mins);
                          }}
                          className="w-full px-3 py-2 rounded-xl text-xs outline-none"
                          style={{ background: inputBg, color: textColor, border: `1px solid ${borderColor}` }}
                        />
                        <span className="text-xs" style={{ color: mutedColor }}>hr</span>
                        <input
                          type="number"
                          placeholder="Mins"
                          value={durationMinutes > 0 ? durationMinutes % 60 : ''}
                          onChange={(e) => {
                            const mins = parseInt(e.target.value) || 0;
                            const hrs = Math.floor(durationMinutes / 60);
                            setDurationMinutes(hrs * 60 + mins);
                          }}
                          className="w-full px-3 py-2 rounded-xl text-xs outline-none"
                          style={{ background: inputBg, color: textColor, border: `1px solid ${borderColor}` }}
                        />
                        <span className="text-xs" style={{ color: mutedColor }}>min</span>
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex gap-2 mt-5">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDate(null);
                      setStartDate(null);
                      setSelectedTime('none');
                      setSelectedReminder('none');
                      setSelectedRepeat('none');
                      setRecurrenceDay(null);
                      setDurationMinutes(0);
                      setIsDatePickerOpen(false);
                    }}
                    className="flex-1 py-2 rounded-xl text-xs font-semibold"
                    style={{ background: inputBg, color: textColor }}
                  >
                    Clear All
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsDatePickerOpen(false)}
                    className="flex-1 py-2 rounded-xl text-xs font-bold text-white"
                    style={{ background: 'linear-gradient(135deg, #8b5cf6, #06b6d4)' }}
                  >
                    OK
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
