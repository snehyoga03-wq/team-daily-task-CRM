'use client';

import { useAppStore, Task, CalendarEvent } from '@/lib/store';
import { useAuthStore } from '@/lib/auth';
import { motion, AnimatePresence } from 'framer-motion';
import { useState, useMemo, useEffect } from 'react';
import * as dataService from '@/lib/dataService';

const daysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const EVENT_COLORS = ['#8b5cf6', '#06b6d4', '#10b981', '#f59e0b', '#ec4899', '#3b82f6'];

function toLocalDateStr(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseLocalDate(str: string): Date {
  if (!str) return new Date();
  if (str.includes('T')) return new Date(str);
  return new Date(`${str}T00:00:00`);
}

type CalendarItem = {
  id: string;
  title: string;
  dateStr: string;
  start_time: string;
  end_time: string;
  kind: 'event' | 'task';
  eventType?: CalendarEvent['type'];
  color: string;
  isCompleted: boolean;
  rawEvent?: CalendarEvent;
  rawTask?: Task;
};

export default function CalendarView() {
  const { theme, events, tasks, teamMembers, addEvent, updateEvent, deleteEvent, setSelectedTaskId } = useAppStore();
  const { currentUser } = useAuthStore();
  const isAdmin = currentUser?.role === 'admin';

  const isDark = theme === 'dark';
  const textColor = isDark ? '#e4e4e7' : '#1e1b2e';
  const mutedColor = isDark ? '#71717a' : '#6b6880';
  const borderColor = isDark ? '#2a2a3a' : '#e5e2f0';
  const inputBg = isDark ? '#12121a' : '#f5f3ff';

  const [currentDate, setCurrentDate] = useState(new Date());
  const [view, setView] = useState<'month' | 'week'>('month');
  const [scope, setScope] = useState<'mine' | 'team'>('mine');

  // Day detail modal
  const [selectedDayStr, setSelectedDayStr] = useState<string | null>(null);

  // Add/Edit Event modal
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [evTitle, setEvTitle] = useState('');
  const [evDate, setEvDate] = useState(() => toLocalDateStr(new Date()));
  const [evStartTime, setEvStartTime] = useState('10:00');
  const [evEndTime, setEvEndTime] = useState('11:00');
  const [evType, setEvType] = useState<CalendarEvent['type']>('meeting');
  const [evColor, setEvColor] = useState('#8b5cf6');
  const [evLocation, setEvLocation] = useState('');
  const [evDescription, setEvDescription] = useState('');
  const [evSaving, setEvSaving] = useState(false);
  const [evError, setEvError] = useState<string | null>(null);
  const [confirmDeleteEv, setConfirmDeleteEv] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (eventModalOpen) setEventModalOpen(false);
        else if (selectedDayStr) setSelectedDayStr(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [eventModalOpen, selectedDayStr]);

  const visibleTasks = useMemo(
    () =>
      tasks.filter((t) => {
        if (t.is_recurring && !t.source_task_id) return false;
        if (!t.due_date) return false;
        if (scope === 'mine' || !isAdmin) {
          return t.assignee_id === currentUser?.id || (!t.assignee_id && t.creator_id === currentUser?.id);
        }
        return true;
      }),
    [tasks, scope, isAdmin, currentUser?.id]
  );

  const allItems: CalendarItem[] = useMemo(() => {
    const evItems: CalendarItem[] = events.map((e) => {
      const localDate = toLocalDateStr(new Date(e.start_time));
      return {
        id: e.id,
        title: e.title,
        dateStr: localDate,
        start_time: e.start_time,
        end_time: e.end_time,
        kind: 'event',
        eventType: e.type,
        color: e.color || '#3b82f6',
        isCompleted: false,
        rawEvent: e,
      };
    });

    const taskItems: CalendarItem[] = visibleTasks.map((t) => ({
      id: t.id,
      title: t.title,
      dateStr: t.due_date as string,
      start_time: t.due_time ? `${t.due_date}T${t.due_time}` : (t.due_date as string),
      end_time: t.due_date as string,
      kind: 'task',
      color: t.status === 'done' ? '#10b981' : t.priority === 'urgent' ? '#f43f5e' : t.priority === 'high' ? '#f97316' : '#8b5cf6',
      isCompleted: t.status === 'done',
      rawTask: t,
    }));

    return [...evItems, ...taskItems].sort(
      (a, b) => parseLocalDate(a.start_time).getTime() - parseLocalDate(b.start_time).getTime()
    );
  }, [events, visibleTasks]);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysInPrevMonth = new Date(year, month, 0).getDate();
  const todayStr = toLocalDateStr(new Date());

  const calendarDays = useMemo(() => {
    if (view === 'week') {
      const startOfWeek = new Date(currentDate);
      startOfWeek.setDate(currentDate.getDate() - currentDate.getDay());
      return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(startOfWeek);
        d.setDate(startOfWeek.getDate() + i);
        return {
          day: d.getDate(),
          month: d.getMonth(),
          year: d.getFullYear(),
          dateStr: toLocalDateStr(d),
          isCurrentMonth: d.getMonth() === month,
        };
      });
    }

    const cells: { day: number; month: number; year: number; dateStr: string; isCurrentMonth: boolean }[] = [];
    for (let i = firstDay - 1; i >= 0; i--) {
      const d = new Date(year, month - 1, daysInPrevMonth - i);
      cells.push({ day: d.getDate(), month: d.getMonth(), year: d.getFullYear(), dateStr: toLocalDateStr(d), isCurrentMonth: false });
    }
    for (let i = 1; i <= daysInMonth; i++) {
      const d = new Date(year, month, i);
      cells.push({ day: i, month, year, dateStr: toLocalDateStr(d), isCurrentMonth: true });
    }
    const totalCells = cells.length > 35 ? 42 : 35;
    let nextMonthDay = 1;
    while (cells.length < totalCells) {
      const d = new Date(year, month + 1, nextMonthDay++);
      cells.push({ day: d.getDate(), month: d.getMonth(), year: d.getFullYear(), dateStr: toLocalDateStr(d), isCurrentMonth: false });
    }
    return cells;
  }, [view, currentDate, year, month, firstDay, daysInMonth, daysInPrevMonth]);

  const getItemsForDateStr = (dateStr: string) => allItems.filter((item) => item.dateStr === dateStr);

  const prev = () => {
    if (view === 'week') {
      const d = new Date(currentDate);
      d.setDate(d.getDate() - 7);
      setCurrentDate(d);
    } else {
      setCurrentDate(new Date(year, month - 1, 1));
    }
  };

  const next = () => {
    if (view === 'week') {
      const d = new Date(currentDate);
      d.setDate(d.getDate() + 7);
      setCurrentDate(d);
    } else {
      setCurrentDate(new Date(year, month + 1, 1));
    }
  };

  const goToToday = () => setCurrentDate(new Date());

  const openCreateEvent = (dateStr?: string) => {
    setEditingEvent(null);
    setEvTitle('');
    setEvDate(dateStr || todayStr);
    setEvStartTime('10:00');
    setEvEndTime('11:00');
    setEvType('meeting');
    setEvColor('#8b5cf6');
    setEvLocation('');
    setEvDescription('');
    setEvError(null);
    setConfirmDeleteEv(false);
    setEventModalOpen(true);
  };

  const openEditEvent = (ev: CalendarEvent) => {
    const start = new Date(ev.start_time);
    const end = new Date(ev.end_time);
    setEditingEvent(ev);
    setEvTitle(ev.title || '');
    setEvDate(toLocalDateStr(start));
    setEvStartTime(`${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`);
    setEvEndTime(`${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}`);
    setEvType(ev.type || 'event');
    setEvColor(ev.color || '#8b5cf6');
    setEvLocation(ev.location || '');
    setEvDescription(ev.description || '');
    setEvError(null);
    setConfirmDeleteEv(false);
    setEventModalOpen(true);
  };

  const handleItemClick = (item: CalendarItem, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (item.kind === 'task' && item.rawTask) {
      setSelectedTaskId(item.rawTask.id);
    } else if (item.kind === 'event' && item.rawEvent) {
      openEditEvent(item.rawEvent);
    }
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    if (!evTitle.trim()) {
      setEvError('Event title is required.');
      return;
    }
    setEvSaving(true);
    setEvError(null);

    try {
      const startDt = new Date(`${evDate}T${evStartTime || '10:00'}:00`);
      let endDt = new Date(`${evDate}T${evEndTime || '11:00'}:00`);
      if (endDt <= startDt) {
        endDt = new Date(startDt.getTime() + 60 * 60 * 1000);
      }

      const payload: Partial<CalendarEvent> = {
        title: evTitle.trim(),
        description: evDescription.trim() || null,
        start_time: startDt.toISOString(),
        end_time: endDt.toISOString(),
        type: evType,
        color: evColor,
        location: evLocation.trim() || null,
      };

      if (editingEvent) {
        const updated = await dataService.updateEvent(editingEvent.id, payload);
        updateEvent(editingEvent.id, updated);
      } else {
        const created = await dataService.createEvent({
          ...payload,
          creator_id: currentUser.id,
          attendees: [],
        });
        addEvent(created);
      }

      setEventModalOpen(false);
    } catch (err: any) {
      console.error('Failed to save event:', err);
      setEvError(err?.message || 'Failed to save event.');
    } finally {
      setEvSaving(false);
    }
  };

  const handleDeleteEvent = async () => {
    if (!editingEvent) return;
    if (!confirmDeleteEv) {
      setConfirmDeleteEv(true);
      return;
    }
    setEvSaving(true);
    try {
      await dataService.deleteEvent(editingEvent.id);
      deleteEvent(editingEvent.id);
      setEventModalOpen(false);
    } catch (err: any) {
      setEvError(err?.message || 'Failed to delete event.');
    } finally {
      setEvSaving(false);
    }
  };

  const monthName =
    view === 'week'
      ? `Week of ${parseLocalDate(calendarDays[0].dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${parseLocalDate(calendarDays[6].dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
      : currentDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const upcomingItems = allItems.filter((item) => item.dateStr >= todayStr).slice(0, 12);
  const selectedDayItems = selectedDayStr ? getItemsForDateStr(selectedDayStr) : [];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold" style={{ color: textColor }}>Calendar &amp; Schedule</h1>
          <p className="text-xs mt-1" style={{ color: mutedColor }}>
            {`${allItems.length} scheduled tasks & events · Click any date or item to edit or add`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isAdmin && (
            <div className="flex rounded-xl overflow-hidden border" style={{ borderColor, background: isDark ? 'rgba(26,26,37,0.6)' : '#fff' }}>
              <button
                type="button"
                onClick={() => setScope('mine')}
                className="px-3 py-1.5 text-xs font-semibold"
                style={{ background: scope === 'mine' ? 'rgba(139,92,246,0.16)' : 'transparent', color: scope === 'mine' ? '#a855f7' : mutedColor }}
              >
                My Schedule
              </button>
              <button
                type="button"
                onClick={() => setScope('team')}
                className="px-3 py-1.5 text-xs font-semibold"
                style={{ background: scope === 'team' ? 'rgba(139,92,246,0.16)' : 'transparent', color: scope === 'team' ? '#a855f7' : mutedColor }}
              >
                All Team
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={goToToday}
            className="px-3.5 py-2 text-xs font-semibold rounded-xl transition-colors"
            style={{ border: `1px solid ${borderColor}`, color: textColor, background: isDark ? 'rgba(255,255,255,0.05)' : '#fff' }}
          >
            Today
          </button>

          <div className="flex rounded-xl overflow-hidden" style={{ background: isDark ? 'rgba(26,26,37,0.6)' : 'rgba(255,255,255,0.6)', border: `1px solid ${borderColor}` }}>
            {(['month', 'week'] as const).map((v) => (
              <button
                type="button"
                key={v}
                onClick={() => setView(v)}
                data-testid={`calendar-view-${v}`}
                className="px-3.5 py-2 text-xs font-medium capitalize"
                style={{
                  background: view === v ? 'rgba(139,92,246,0.15)' : 'transparent',
                  color: view === v ? '#a855f7' : mutedColor,
                }}
              >
                {v}
              </button>
            ))}
          </div>

          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => openCreateEvent()}
            data-testid="calendar-add-event-btn"
            className="btn-primary text-xs py-2 px-3.5"
          >
            ＋ Add Event
          </motion.button>
        </div>
      </div>

      {/* Calendar Grid Card */}
      <div className="glass-card p-0 overflow-hidden" style={{ border: `1px solid ${borderColor}` }}>
        <div className="flex items-center justify-between p-4 sm:p-5 border-b" style={{ borderColor }}>
          <motion.button
            type="button"
            whileHover={{ scale: 1.08 }}
            whileTap={{ scale: 0.92 }}
            onClick={prev}
            aria-label="Previous period"
            className="w-8 h-8 rounded-lg flex items-center justify-center"
            style={{ background: isDark ? '#2a2a3a' : '#e5e2f0', color: textColor }}
          >
            ←
          </motion.button>
          <h2 className="text-base sm:text-lg font-semibold" style={{ color: textColor }}>{monthName}</h2>
          <motion.button
            type="button"
            whileHover={{ scale: 1.08 }}
            whileTap={{ scale: 0.92 }}
            onClick={next}
            aria-label="Next period"
            className="w-8 h-8 rounded-lg flex items-center justify-center"
            style={{ background: isDark ? '#2a2a3a' : '#e5e2f0', color: textColor }}
          >
            →
          </motion.button>
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[600px]">
            <div className="grid grid-cols-7 border-b" style={{ borderColor }}>
              {daysOfWeek.map((d) => (
                <div key={d} className="text-center text-[11px] font-semibold py-2.5 uppercase tracking-wider border-r last:border-r-0" style={{ color: mutedColor, borderColor }}>
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7">
              {calendarDays.map((cell, i) => {
                const dayItems = getItemsForDateStr(cell.dateStr);
                const isToday = cell.dateStr === todayStr;
                const maxVisible = view === 'week' ? 10 : 4;
                return (
                  <div
                    key={cell.dateStr + i}
                    onClick={() => setSelectedDayStr(cell.dateStr)}
                    data-testid={`calendar-cell-${cell.dateStr}`}
                    className={`${view === 'week' ? 'min-h-[260px]' : 'min-h-[125px]'} p-1.5 transition-colors group relative border-r border-b cursor-pointer hover:bg-purple-500/5`}
                    style={{
                      background: isDark ? 'rgba(15,15,22,0.4)' : '#ffffff',
                      borderColor,
                      opacity: cell.isCurrentMonth ? 1 : 0.55,
                    }}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openCreateEvent(cell.dateStr);
                        }}
                        className="w-5 h-5 rounded-md text-[11px] font-bold flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-purple-500/20 text-purple-500"
                        title={`Add event on ${cell.dateStr}`}
                        aria-label={`Add event on ${cell.dateStr}`}
                      >
                        ＋
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDayStr(cell.dateStr);
                        }}
                        data-testid={`calendar-day-btn-${cell.dateStr}`}
                        title={`Open schedule for ${cell.dateStr}`}
                        className={`text-xs font-semibold w-7 h-7 flex items-center justify-center rounded-full hover:bg-purple-500/15 transition-colors ${isToday ? 'text-white' : ''}`}
                        style={{
                          background: isToday ? '#8b5cf6' : 'transparent',
                          color: isToday ? '#ffffff' : textColor,
                        }}
                      >
                        {cell.day}
                      </button>
                    </div>

                    <div className="flex flex-col gap-1">
                      {dayItems.slice(0, maxVisible).map((item) => (
                        <button
                          type="button"
                          key={`${item.kind}-${item.id}`}
                          onClick={(e) => handleItemClick(item, e)}
                          className="w-full text-left text-[10px] px-2 py-1 rounded-[5px] truncate font-medium shadow-xs transition-transform hover:scale-[1.02]"
                          style={{
                            background: item.color,
                            color: '#ffffff',
                          }}
                          title={`${item.kind === 'task' ? 'Task' : 'Event'}: ${item.title}`}
                        >
                          <span className="mr-1">{item.kind === 'task' ? (item.isCompleted ? '✓' : '📋') : '📅'}</span>
                          <span className={item.isCompleted ? 'line-through opacity-80' : ''}>{item.title}</span>
                        </button>
                      ))}
                      {dayItems.length > maxVisible && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedDayStr(cell.dateStr);
                          }}
                          className="text-[10px] font-bold px-2 text-left hover:underline"
                          style={{ color: '#a855f7' }}
                        >
                          +{dayItems.length - maxVisible} more
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Upcoming Events & Tasks List */}
      <div className="glass-card p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold" style={{ color: textColor }}>📅 Upcoming Events &amp; Tasks</h3>
          <span className="text-xs" style={{ color: mutedColor }}>Click any item to edit</span>
        </div>
        <div className="space-y-2.5">
          {upcomingItems.length === 0 ? (
            <p className="text-xs py-4 text-center" style={{ color: mutedColor }}>No upcoming events or tasks from today onwards.</p>
          ) : (
            upcomingItems.map((item) => (
              <div
                key={`${item.kind}-${item.id}`}
                onClick={(e) => handleItemClick(item, e)}
                className="flex items-center gap-3.5 py-2.5 px-4 rounded-xl cursor-pointer shadow-xs border border-transparent hover:border-purple-500/25 transition-all"
                style={{ background: isDark ? 'rgba(26,26,37,0.45)' : 'rgba(248,247,255,0.7)' }}
              >
                <div className="w-1.5 h-9 rounded-full" style={{ background: item.color, opacity: item.isCompleted ? 0.5 : 1 }} />
                <div className="flex items-center justify-center w-8 h-8 rounded-full text-sm" style={{ background: `${item.color}18`, color: item.color }}>
                  {item.kind === 'task' ? (item.isCompleted ? '✓' : '📋') : '📅'}
                </div>
                <div className="flex-1 min-w-0">
                  <p className={`text-sm font-semibold truncate ${item.isCompleted ? 'line-through opacity-60' : ''}`} style={{ color: textColor }}>
                    {item.title}
                  </p>
                  <p className="text-[11px]" style={{ color: mutedColor }}>
                    {parseLocalDate(item.dateStr).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                    {item.kind === 'event' && ` · ${new Date(item.start_time).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`}
                  </p>
                </div>
                <span className="text-[10px] px-2.5 py-1 rounded-full capitalize font-bold" style={{ background: `${item.color}18`, color: item.color }}>
                  {item.kind === 'task' ? 'task' : item.eventType || 'event'}
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Day Detail Modal (View all items + Add Task or Event on selected day) */}
      <AnimatePresence>
        {selectedDayStr && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
            onClick={() => setSelectedDayStr(null)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="day-modal-heading"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-2xl p-5 shadow-2xl border max-h-[85vh] flex flex-col"
              style={{ background: isDark ? '#12121a' : '#fff', borderColor }}
            >
              <div className="flex items-center justify-between pb-3 mb-4 border-b" style={{ borderColor }}>
                <div>
                  <h3 id="day-modal-heading" className="text-base font-bold" style={{ color: textColor }}>
                    📅 {parseLocalDate(selectedDayStr).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
                  </h3>
                  <p className="text-xs" style={{ color: mutedColor }}>{selectedDayItems.length} item(s) scheduled</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDayStr(null)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-sm hover:bg-purple-500/10"
                  style={{ color: mutedColor }}
                >
                  ✕
                </button>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2 mb-4">
                {selectedDayItems.length === 0 ? (
                  <p className="text-xs text-center py-8" style={{ color: mutedColor }}>
                    Nothing scheduled for this day yet.
                  </p>
                ) : (
                  selectedDayItems.map((item) => (
                    <button
                      type="button"
                      key={`${item.kind}-${item.id}`}
                      onClick={() => {
                        setSelectedDayStr(null);
                        handleItemClick(item);
                      }}
                      className="w-full text-left flex items-center justify-between gap-3 p-3 rounded-xl border transition-colors hover:border-purple-500/40"
                      style={{ background: inputBg, borderColor }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: item.color }} />
                        <div className="min-w-0">
                          <p className={`text-xs font-semibold truncate ${item.isCompleted ? 'line-through opacity-60' : ''}`} style={{ color: textColor }}>
                            {item.title}
                          </p>
                          <p className="text-[10px]" style={{ color: mutedColor }}>
                            {item.kind === 'task'
                              ? `Task · ${teamMembers.find((m) => m.id === item.rawTask?.assignee_id)?.full_name || 'Unassigned'}`
                              : `Event · ${new Date(item.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}
                          </p>
                        </div>
                      </div>
                      <span className="text-[11px] font-semibold text-purple-500 flex-shrink-0">Edit →</span>
                    </button>
                  ))
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 pt-3 border-t" style={{ borderColor }}>
                <button
                  type="button"
                  onClick={() => {
                    const d = selectedDayStr;
                    setSelectedDayStr(null);
                    setSelectedTaskId(`new:${d}`);
                  }}
                  className="px-3 py-2.5 rounded-xl text-xs font-semibold border transition-colors hover:bg-purple-500/10"
                  style={{ borderColor, color: '#a855f7' }}
                >
                  ＋ Add Task on Day
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const d = selectedDayStr;
                    setSelectedDayStr(null);
                    openCreateEvent(d);
                  }}
                  className="btn-primary text-xs py-2.5"
                >
                  ＋ Add Event on Day
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Add / Edit Event Modal */}
      <AnimatePresence>
        {eventModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm"
            onClick={() => setEventModalOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="event-modal-heading"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl p-5 sm:p-6 shadow-2xl border max-h-[90vh] overflow-y-auto"
              style={{ background: isDark ? '#12121a' : '#fff', borderColor }}
            >
              <div className="flex items-center justify-between mb-4">
                <h3 id="event-modal-heading" className="text-lg font-bold" style={{ color: textColor }}>
                  {editingEvent ? '✏️ Edit Calendar Event' : '📅 Add Calendar Event'}
                </h3>
                <button
                  type="button"
                  onClick={() => setEventModalOpen(false)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-sm hover:bg-purple-500/10"
                  style={{ color: mutedColor }}
                >
                  ✕
                </button>
              </div>

              {evError && (
                <div role="alert" className="mb-3 p-2.5 rounded-xl bg-rose-500/10 text-rose-500 text-xs font-medium border border-rose-500/20">
                  ⚠️ {evError}
                </div>
              )}

              <form onSubmit={handleSaveEvent} className="space-y-3.5">
                <div>
                  <label htmlFor="ev-title-input" className="text-xs font-semibold block mb-1" style={{ color: mutedColor }}>
                    Title *
                  </label>
                  <input
                    id="ev-title-input"
                    data-testid="calendar-event-title-input"
                    value={evTitle}
                    onChange={(e) => setEvTitle(e.target.value)}
                    placeholder="e.g. Yoga Shoot Planning"
                    className="input-field text-sm"
                    autoFocus
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="ev-date-input" className="text-xs font-semibold block mb-1" style={{ color: mutedColor }}>
                      Date
                    </label>
                    <input
                      id="ev-date-input"
                      type="date"
                      value={evDate}
                      onChange={(e) => setEvDate(e.target.value)}
                      className="input-field text-xs py-2"
                    />
                  </div>
                  <div>
                    <label htmlFor="ev-type-select" className="text-xs font-semibold block mb-1" style={{ color: mutedColor }}>
                      Type
                    </label>
                    <select
                      id="ev-type-select"
                      value={evType}
                      onChange={(e) => setEvType(e.target.value as CalendarEvent['type'])}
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
                    <label htmlFor="ev-start-input" className="text-xs font-semibold block mb-1" style={{ color: mutedColor }}>
                      Start Time
                    </label>
                    <input
                      id="ev-start-input"
                      type="time"
                      value={evStartTime}
                      onChange={(e) => setEvStartTime(e.target.value)}
                      className="input-field text-xs py-2"
                    />
                  </div>
                  <div>
                    <label htmlFor="ev-end-input" className="text-xs font-semibold block mb-1" style={{ color: mutedColor }}>
                      End Time
                    </label>
                    <input
                      id="ev-end-input"
                      type="time"
                      value={evEndTime}
                      onChange={(e) => setEvEndTime(e.target.value)}
                      className="input-field text-xs py-2"
                    />
                  </div>
                </div>

                <div>
                  <span className="text-xs font-semibold block mb-1.5" style={{ color: mutedColor }}>Color</span>
                  <div className="flex gap-2">
                    {EVENT_COLORS.map((c) => (
                      <button
                        type="button"
                        key={c}
                        onClick={() => setEvColor(c)}
                        className="w-6 h-6 rounded-full border-2 transition-transform"
                        style={{
                          background: c,
                          borderColor: evColor === c ? (isDark ? '#fff' : '#1e1b2e') : 'transparent',
                          transform: evColor === c ? 'scale(1.15)' : 'scale(1)',
                        }}
                        aria-label={`Select color ${c}`}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="ev-location-input" className="text-xs font-semibold block mb-1" style={{ color: mutedColor }}>
                    Location / Link
                  </label>
                  <input
                    id="ev-location-input"
                    value={evLocation}
                    onChange={(e) => setEvLocation(e.target.value)}
                    placeholder="Studio, Teams link, etc."
                    className="input-field text-xs py-2"
                  />
                </div>

                <div>
                  <label htmlFor="ev-desc-input" className="text-xs font-semibold block mb-1" style={{ color: mutedColor }}>
                    Notes / Description
                  </label>
                  <textarea
                    id="ev-desc-input"
                    rows={2}
                    value={evDescription}
                    onChange={(e) => setEvDescription(e.target.value)}
                    placeholder="Agenda or instructions..."
                    className="input-field text-xs py-2"
                  />
                </div>

                <div className="flex items-center justify-between pt-2">
                  {editingEvent ? (
                    <button
                      type="button"
                      onClick={handleDeleteEvent}
                      disabled={evSaving}
                      data-testid="calendar-event-delete-btn"
                      className="px-3 py-2 rounded-xl text-xs font-semibold text-rose-500 border border-rose-500/25 hover:bg-rose-500/10"
                    >
                      {confirmDeleteEv ? 'Confirm Delete?' : '🗑️ Delete'}
                    </button>
                  ) : (
                    <div />
                  )}

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setEventModalOpen(false)}
                      className="px-4 py-2 rounded-xl text-xs font-medium"
                      style={{ color: mutedColor }}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={evSaving}
                      data-testid="calendar-event-save-btn"
                      className="btn-primary text-xs px-5 py-2 disabled:opacity-50"
                    >
                      {evSaving ? 'Saving...' : editingEvent ? 'Update Event' : 'Save Event'}
                    </button>
                  </div>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
