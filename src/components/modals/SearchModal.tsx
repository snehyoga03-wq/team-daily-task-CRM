'use client';

import { useAppStore } from '@/lib/store';
import { useAuthStore } from '@/lib/auth';
import { motion, AnimatePresence } from 'framer-motion';
import { useEffect, useMemo, useRef } from 'react';

export default function SearchModal() {
  const {
    theme,
    searchOpen,
    setSearchOpen,
    searchQuery,
    setSearchQuery,
    tasks,
    events,
    teamMembers,
    channels,
    setActiveView,
    setSelectedTaskId,
    setActiveChannel,
    setTaskPrefillMemberId,
  } = useAppStore();
  const { currentUser } = useAuthStore();
  const inputRef = useRef<HTMLInputElement>(null);

  const isDark = theme === 'dark';
  const textColor = isDark ? '#e4e4e7' : '#1e1b2e';
  const mutedColor = isDark ? '#71717a' : '#6b6880';
  const borderColor = isDark ? '#2a2a3a' : '#e5e2f0';

  useEffect(() => {
    if (searchOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [searchOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && searchOpen) {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [searchOpen, setSearchOpen]);

  const query = searchQuery.trim().toLowerCase();

  const matchingTasks = useMemo(() => {
    const nonTemplates = tasks.filter((t) => !(t.is_recurring && !t.source_task_id));
    if (!query) return nonTemplates.slice(0, 5);
    return nonTemplates
      .filter((t) => {
        const assigneeName = teamMembers.find((m) => m.id === t.assignee_id)?.full_name || '';
        return (
          t.title?.toLowerCase().includes(query) ||
          t.description?.toLowerCase().includes(query) ||
          t.remark?.toLowerCase().includes(query) ||
          t.reason?.toLowerCase().includes(query) ||
          assigneeName.toLowerCase().includes(query) ||
          (t.tags || []).some((tag) => tag.toLowerCase().includes(query))
        );
      })
      .slice(0, 8);
  }, [tasks, teamMembers, query]);

  const matchingEvents = useMemo(() => {
    if (!query) return events.slice(0, 3);
    return events
      .filter(
        (ev) =>
          ev.title?.toLowerCase().includes(query) ||
          ev.description?.toLowerCase().includes(query) ||
          ev.location?.toLowerCase().includes(query)
      )
      .slice(0, 5);
  }, [events, query]);

  const matchingMembers = useMemo(() => {
    if (!query) return teamMembers.slice(0, 4);
    return teamMembers
      .filter(
        (m) =>
          m.full_name?.toLowerCase().includes(query) ||
          m.department?.toLowerCase().includes(query) ||
          m.designation?.toLowerCase().includes(query) ||
          m.phone?.includes(query)
      )
      .slice(0, 6);
  }, [teamMembers, query]);

  const matchingChannels = useMemo(() => {
    if (!query) return [];
    return channels
      .filter((c) => {
        if (c.type === 'direct') {
          const otherId = c.members?.find((id) => id !== currentUser?.id);
          const otherName = teamMembers.find((m) => m.id === otherId)?.full_name || '';
          return otherName.toLowerCase().includes(query);
        }
        return c.name?.toLowerCase().includes(query);
      })
      .slice(0, 5);
  }, [channels, teamMembers, currentUser, query]);

  const totalMatches =
    matchingTasks.length + matchingEvents.length + matchingMembers.length + matchingChannels.length;

  return (
    <AnimatePresence>
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] p-4 bg-black/50 backdrop-blur-sm"
          onClick={() => setSearchOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="global-search-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -12 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl overflow-hidden shadow-2xl border"
            style={{
              background: isDark ? '#12121a' : '#ffffff',
              borderColor,
            }}
          >
            <h2 id="global-search-title" className="sr-only">
              Global Workspace Search
            </h2>

            {/* Search Input */}
            <div className="flex items-center gap-3 px-4 py-3.5 border-b" style={{ borderColor }}>
              <span className="text-lg">🔍</span>
              <input
                ref={inputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tasks, remarks, events, team members, or channels..."
                aria-label="Search workspace"
                className="flex-1 bg-transparent outline-none text-sm"
                style={{ color: textColor }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-xs px-2 py-1 rounded-lg hover:bg-purple-500/10"
                  style={{ color: mutedColor }}
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="text-xs px-2 py-1 rounded-lg border"
                style={{ borderColor, color: mutedColor }}
              >
                Esc
              </button>
            </div>

            {/* Results */}
            <div className="max-h-[60vh] overflow-y-auto p-3 space-y-4">
              {totalMatches === 0 && (
                <div className="text-center py-10">
                  <p className="text-2xl mb-2">🔎</p>
                  <p className="text-sm font-medium" style={{ color: textColor }}>
                    No results found for &ldquo;{searchQuery}&rdquo;
                  </p>
                  <p className="text-xs mt-1" style={{ color: mutedColor }}>
                    Try searching by task title, assignee, remark, or team member name.
                  </p>
                </div>
              )}

              {/* Tasks */}
              {matchingTasks.length > 0 && (
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider px-2 mb-1.5" style={{ color: mutedColor }}>
                    ✅ Tasks ({matchingTasks.length})
                  </p>
                  <div className="space-y-1">
                    {matchingTasks.map((t) => {
                      const assignee = teamMembers.find((m) => m.id === t.assignee_id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            setActiveView('tasks');
                            setSelectedTaskId(t.id);
                          }}
                          className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors hover:bg-purple-500/10"
                        >
                          <div className="min-w-0 flex-1">
                            <p className={`text-sm font-medium truncate ${t.status === 'done' ? 'line-through opacity-70' : ''}`} style={{ color: textColor }}>
                              {t.title}
                            </p>
                            <p className="text-[11px] truncate" style={{ color: mutedColor }}>
                              {assignee?.full_name || 'Unassigned'}
                              {t.due_date ? ` · Due ${t.due_date}` : ''}
                              {t.remark ? ` · Remark: ${t.remark}` : ''}
                            </p>
                          </div>
                          <span className={`badge badge-${t.priority} flex-shrink-0`}>{t.priority}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Events */}
              {matchingEvents.length > 0 && (
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider px-2 mb-1.5" style={{ color: mutedColor }}>
                    📅 Calendar Events ({matchingEvents.length})
                  </p>
                  <div className="space-y-1">
                    {matchingEvents.map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          setActiveView('calendar');
                        }}
                        className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors hover:bg-purple-500/10"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium truncate" style={{ color: textColor }}>{ev.title}</p>
                          <p className="text-[11px] truncate" style={{ color: mutedColor }}>
                            {new Date(ev.start_time).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                            {ev.location ? ` · ${ev.location}` : ''}
                          </p>
                        </div>
                        <span className="text-[10px] px-2 py-0.5 rounded-full capitalize font-medium bg-cyan-500/15 text-cyan-500">
                          {ev.type}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Team Members */}
              {matchingMembers.length > 0 && (
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider px-2 mb-1.5" style={{ color: mutedColor }}>
                    👥 Team Members ({matchingMembers.length})
                  </p>
                  <div className="space-y-1">
                    {matchingMembers.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          setTaskPrefillMemberId(m.id);
                          setActiveView('team');
                        }}
                        className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-left transition-colors hover:bg-purple-500/10"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold text-white flex-shrink-0"
                            style={{ background: 'linear-gradient(135deg, #9333ea, #06b6d4)' }}
                          >
                            {m.full_name?.charAt(0) || '?'}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium truncate" style={{ color: textColor }}>{m.full_name}</p>
                            <p className="text-[11px] truncate" style={{ color: mutedColor }}>
                              {m.designation || m.role}{m.department ? ` · ${m.department}` : ''}{m.phone ? ` · ${m.phone}` : ''}
                            </p>
                          </div>
                        </div>
                        <span className="text-[11px] font-semibold text-purple-500 flex-shrink-0">Open →</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Channels */}
              {matchingChannels.length > 0 && (
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider px-2 mb-1.5" style={{ color: mutedColor }}>
                    💬 Chat Channels ({matchingChannels.length})
                  </p>
                  <div className="space-y-1">
                    {matchingChannels.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          setActiveChannel(c.id);
                          setActiveView('chat');
                        }}
                        className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-left transition-colors hover:bg-purple-500/10"
                      >
                        <span className="text-sm font-medium truncate" style={{ color: textColor }}>
                          # {c.name}
                        </span>
                        <span className="text-[11px] text-purple-500">Jump to chat →</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
