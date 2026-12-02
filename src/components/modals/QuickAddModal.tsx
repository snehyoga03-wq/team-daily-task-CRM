'use client';

import { useAppStore } from '@/lib/store';
import { useAuthStore } from '@/lib/auth';
import { motion, AnimatePresence } from 'framer-motion';
import { useEffect, useState } from 'react';
import * as dataService from '@/lib/dataService';

export default function QuickAddModal() {
  const {
    theme,
    quickAddOpen,
    setQuickAddOpen,
    setBulkAddOpen,
    addTask,
    addEvent,
    teamMembers,
    setActiveView,
  } = useAppStore();
  const { currentUser } = useAuthStore();
  const isDark = theme === 'dark';
  const textColor = isDark ? '#e4e4e7' : '#1e1b2e';
  const mutedColor = isDark ? '#71717a' : '#6b6880';
  const borderColor = isDark ? '#2a2a3a' : '#e5e2f0';

  const todayStr = new Date().toISOString().slice(0, 10);

  const [type, setType] = useState<'task' | 'event'>('task');
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high' | 'urgent'>('medium');
  const [planType, setPlanType] = useState<'Planned' | 'Unplanned'>('Planned');
  const [dueDate, setDueDate] = useState(todayStr);
  const [assigneeId, setAssigneeId] = useState('');
  const [remark, setRemark] = useState('');
  const [reason, setReason] = useState('');

  // Event fields
  const [eventDate, setEventDate] = useState(todayStr);
  const [eventStartTime, setEventStartTime] = useState('10:00');
  const [eventEndTime, setEventEndTime] = useState('11:00');
  const [eventType, setEventType] = useState<'event' | 'meeting' | 'webinar' | 'reminder'>('meeting');
  const [eventLocation, setEventLocation] = useState('');

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (quickAddOpen) {
      setAssigneeId(currentUser?.id || '');
      setDueDate(todayStr);
      setEventDate(todayStr);
      setErrorMsg(null);
    }
  }, [quickAddOpen, currentUser?.id, todayStr]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && quickAddOpen) {
        setQuickAddOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [quickAddOpen, setQuickAddOpen]);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!currentUser) return;
    if (!title.trim()) {
      setErrorMsg(type === 'task' ? 'Please enter a task title.' : 'Please enter an event title.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);

    try {
      if (type === 'task') {
        const targetAssignee = assigneeId || currentUser.id;
        const task = await dataService.createTask({
          title: title.trim(),
          status: 'todo',
          priority,
          assignee_id: targetAssignee,
          creator_id: currentUser.id,
          tags: [planType],
          order_index: 0,
          due_date: dueDate || todayStr,
          remark: remark.trim() || null,
          reason: reason.trim() || null,
        });
        addTask({
          ...task,
          subtasks: [],
          assignee: teamMembers.find((m) => m.id === targetAssignee) || null,
        });
      } else {
        const startDt = new Date(`${eventDate || todayStr}T${eventStartTime || '10:00'}:00`);
        const endDt = new Date(`${eventDate || todayStr}T${eventEndTime || '11:00'}:00`);
        const event = await dataService.createEvent({
          title: title.trim(),
          start_time: startDt.toISOString(),
          end_time: endDt > startDt ? endDt.toISOString() : new Date(startDt.getTime() + 3600000).toISOString(),
          type: eventType,
          color: eventType === 'meeting' ? '#8b5cf6' : eventType === 'webinar' ? '#06b6d4' : eventType === 'reminder' ? '#f59e0b' : '#3b82f6',
          location: eventLocation.trim() || null,
          creator_id: currentUser.id,
          attendees: [],
        });
        addEvent(event);
        setActiveView('calendar');
      }

      setTitle('');
      setRemark('');
      setReason('');
      setEventLocation('');
      setQuickAddOpen(false);
    } catch (err: any) {
      console.error('Failed to create:', err);
      setErrorMsg(err?.message || 'Failed to save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {quickAddOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
          onClick={() => setQuickAddOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-add-heading"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: -12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: -12 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg p-5 sm:p-6 rounded-2xl shadow-2xl border max-h-[90vh] overflow-y-auto"
            style={{
              background: isDark ? '#12121a' : '#fff',
              borderColor,
            }}
          >
            <div className="flex items-center justify-between mb-4">
              <h2 id="quick-add-heading" className="text-lg font-bold" style={{ color: textColor }}>
                ✨ Quick Add
              </h2>
              <button
                type="button"
                onClick={() => setQuickAddOpen(false)}
                className="w-8 h-8 rounded-xl flex items-center justify-center text-sm hover:bg-purple-500/10"
                style={{ color: mutedColor }}
                aria-label="Close Quick Add"
              >
                ✕
              </button>
            </div>

            {/* Type Selector */}
            <div className="flex gap-2 mb-4 flex-wrap">
              <button
                type="button"
                onClick={() => setType('task')}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold transition-all"
                style={{
                  background: type === 'task' ? 'rgba(139,92,246,0.16)' : isDark ? '#1a1a25' : '#f3f0ff',
                  color: type === 'task' ? '#a855f7' : mutedColor,
                  border: `1px solid ${type === 'task' ? 'rgba(139,92,246,0.35)' : 'transparent'}`,
                }}
              >
                ✅ Single Task
              </button>
              <button
                type="button"
                onClick={() => {
                  setQuickAddOpen(false);
                  setBulkAddOpen(true);
                }}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold transition-all hover:bg-purple-500/15"
                style={{
                  background: isDark ? '#1a1a25' : '#f3f0ff',
                  color: '#06b6d4',
                  border: `1px solid rgba(6,182,212,0.25)`,
                }}
              >
                ＋＋ Multiple Tasks
              </button>
              <button
                type="button"
                onClick={() => setType('event')}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold transition-all"
                style={{
                  background: type === 'event' ? 'rgba(139,92,246,0.16)' : isDark ? '#1a1a25' : '#f3f0ff',
                  color: type === 'event' ? '#a855f7' : mutedColor,
                  border: `1px solid ${type === 'event' ? 'rgba(139,92,246,0.35)' : 'transparent'}`,
                }}
              >
                📅 Calendar Event
              </button>
            </div>

            {errorMsg && (
              <div role="alert" className="mb-3 p-2.5 rounded-xl bg-rose-500/10 text-rose-500 text-xs font-medium border border-rose-500/20">
                ⚠️ {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label htmlFor="quick-add-title" className="text-xs font-semibold block mb-1" style={{ color: mutedColor }}>
                  {type === 'task' ? 'Task Title *' : 'Event Title *'}
                </label>
                <input
                  id="quick-add-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={type === 'task' ? 'What needs to be done?' : 'e.g. Content Review Meeting'}
                  className="input-field text-sm"
                  autoFocus
                />
              </div>

              {type === 'task' ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="qa-assignee" className="text-xs font-semibold block mb-1" style={{ color: mutedColor }}>
                        Assign To
                      </label>
                      <select
                        id="qa-assignee"
                        value={assigneeId}
                        onChange={(e) => setAssigneeId(e.target.value)}
                        className="input-field text-xs py-2"
                      >
                        <option value={currentUser?.id || ''}>Me ({currentUser?.full_name?.split(' ')[0]})</option>
                        {teamMembers
                          .filter((m) => m.id !== currentUser?.id)
                          .map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.full_name}
                            </option>
                          ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="qa-due-date" className="text-xs font-semibold block mb-1" style={{ color: mutedColor }}>
                        Due Date
                      </label>
                      <input
                        id="qa-due-date"
                        type="date"
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        className="input-field text-xs py-2"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold" style={{ color: mutedColor }}>Priority:</span>
                    {(['low', 'medium', 'high', 'urgent'] as const).map((p) => (
                      <button
                        type="button"
                        key={p}
                        onClick={() => setPriority(p)}
                        className={`badge badge-${p} cursor-pointer transition-all ${priority === p ? '' : 'opacity-50'}`}
                        style={{
                          boxShadow: priority === p ? `0 0 0 1px ${isDark ? '#12121a' : '#fff'}, 0 0 0 3px rgba(139,92,246,0.5)` : 'none',
                        }}
                      >
                        {p}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold" style={{ color: mutedColor }}>Plan Type:</span>
                    {(['Planned', 'Unplanned'] as const).map((pt) => (
                      <button
                        type="button"
                        key={pt}
                        onClick={() => setPlanType(pt)}
                        className="px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer"
                        style={{
                          background: planType === pt ? (pt === 'Planned' ? 'rgba(139,92,246,0.2)' : 'rgba(245,158,11,0.2)') : isDark ? '#1a1a25' : '#f3f0ff',
                          color: planType === pt ? (pt === 'Planned' ? '#a855f7' : '#f59e0b') : mutedColor,
                          border: `1px solid ${planType === pt ? (pt === 'Planned' ? '#a855f7' : '#f59e0b') : 'transparent'}`,
                        }}
                      >
                        {pt === 'Planned' ? '📅 Planned' : '⚡ Unplanned'}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="qa-remark" className="text-xs font-semibold block mb-1" style={{ color: mutedColor }}>
                        Remark (Optional)
                      </label>
                      <input
                        id="qa-remark"
                        type="text"
                        value={remark}
                        onChange={(e) => setRemark(e.target.value)}
                        placeholder="Status / progress note..."
                        className="input-field text-xs py-2"
                      />
                    </div>
                    <div>
                      <label htmlFor="qa-reason" className="text-xs font-semibold block mb-1" style={{ color: mutedColor }}>
                        Reason (Optional)
                      </label>
                      <input
                        id="qa-reason"
                        type="text"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="Reason / blocker / context..."
                        className="input-field text-xs py-2"
                      />
                    </div>
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="qa-ev-date" className="text-xs font-semibold block mb-1" style={{ color: mutedColor }}>
                        Date
                      </label>
                      <input
                        id="qa-ev-date"
                        type="date"
                        value={eventDate}
                        onChange={(e) => setEventDate(e.target.value)}
                        className="input-field text-xs py-2"
                      />
                    </div>
                    <div>
                      <label htmlFor="qa-ev-type" className="text-xs font-semibold block mb-1" style={{ color: mutedColor }}>
                        Event Type
                      </label>
                      <select
                        id="qa-ev-type"
                        value={eventType}
                        onChange={(e) => setEventType(e.target.value as any)}
                        className="input-field text-xs py-2"
                      >
                        <option value="meeting">👥 Meeting</option>
                        <option value="event">📅 Event</option>
                        <option value="webinar">🎥 Shoot / Session</option>
                        <option value="reminder">🔔 Reminder</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="qa-ev-start" className="text-xs font-semibold block mb-1" style={{ color: mutedColor }}>
                        Start Time
                      </label>
                      <input
                        id="qa-ev-start"
                        type="time"
                        value={eventStartTime}
                        onChange={(e) => setEventStartTime(e.target.value)}
                        className="input-field text-xs py-2"
                      />
                    </div>
                    <div>
                      <label htmlFor="qa-ev-end" className="text-xs font-semibold block mb-1" style={{ color: mutedColor }}>
                        End Time
                      </label>
                      <input
                        id="qa-ev-end"
                        type="time"
                        value={eventEndTime}
                        onChange={(e) => setEventEndTime(e.target.value)}
                        className="input-field text-xs py-2"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="qa-ev-loc" className="text-xs font-semibold block mb-1" style={{ color: mutedColor }}>
                      Location / Link (Optional)
                    </label>
                    <input
                      id="qa-ev-loc"
                      type="text"
                      value={eventLocation}
                      onChange={(e) => setEventLocation(e.target.value)}
                      placeholder="Studio, Google Meet link, etc."
                      className="input-field text-xs py-2"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setQuickAddOpen(false)}
                  className="px-4 py-2 rounded-xl text-sm font-medium"
                  style={{ color: mutedColor }}
                >
                  Cancel
                </button>
                <motion.button
                  type="submit"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  disabled={saving}
                  data-testid="quick-add-submit"
                  className="btn-primary disabled:opacity-50"
                >
                  {saving ? 'Saving...' : type === 'task' ? 'Create Task' : 'Create Event'}
                </motion.button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
