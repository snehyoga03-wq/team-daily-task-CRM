'use client';

import { useAppStore, Task } from '@/lib/store';
import { useAuthStore } from '@/lib/auth';
import { motion, AnimatePresence } from 'framer-motion';
import { useEffect, useState } from 'react';
import * as dataService from '@/lib/dataService';

interface BulkTaskRow {
  localId: string;
  title: string;
  priority: Task['priority'];
  planType: 'Planned' | 'Unplanned';
  dueDate: string;
  assigneeId: string;
  remark: string;
  reason: string;
}

const createEmptyRow = (
  assigneeId: string,
  dueDate: string,
  priority: Task['priority'] = 'medium',
  planType: 'Planned' | 'Unplanned' = 'Planned'
): BulkTaskRow => ({
  localId: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
  title: '',
  priority,
  planType,
  dueDate,
  assigneeId,
  remark: '',
  reason: '',
});

export default function BulkAddTasksModal() {
  const { theme, bulkAddOpen, setBulkAddOpen, addTasks, teamMembers, taskPrefillMemberId, setTaskPrefillMemberId } = useAppStore();
  const { currentUser } = useAuthStore();
  const isAdmin = currentUser?.role === 'admin';

  const isDark = theme === 'dark';
  const textColor = isDark ? '#e4e4e7' : '#1e1b2e';
  const mutedColor = isDark ? '#71717a' : '#6b6880';
  const borderColor = isDark ? '#2a2a3a' : '#e5e2f0';
  const inputBg = isDark ? '#181824' : '#f8f7ff';

  const todayStr = new Date().toISOString().slice(0, 10);

  const [defaultAssigneeId, setDefaultAssigneeId] = useState<string>('');
  const [defaultDueDate, setDefaultDueDate] = useState<string>(todayStr);
  const [defaultPriority, setDefaultPriority] = useState<Task['priority']>('medium');
  const [defaultPlanType, setDefaultPlanType] = useState<'Planned' | 'Unplanned'>('Planned');
  const [pasteText, setPasteText] = useState('');
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [rows, setRows] = useState<BulkTaskRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (bulkAddOpen) {
      const targetUser = taskPrefillMemberId || currentUser?.id || '';
      setDefaultAssigneeId(targetUser);
      setDefaultDueDate(todayStr);
      setDefaultPriority('medium');
      setDefaultPlanType('Planned');
      setErrorMsg(null);
      setPasteText('');
      setShowPasteBox(false);
      setRows([
        createEmptyRow(targetUser, todayStr, 'medium', 'Planned'),
        createEmptyRow(targetUser, todayStr, 'medium', 'Planned'),
        createEmptyRow(targetUser, todayStr, 'medium', 'Planned'),
      ]);
    }
  }, [bulkAddOpen, currentUser?.id, taskPrefillMemberId, todayStr]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && bulkAddOpen) {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [bulkAddOpen]);

  const handleClose = () => {
    setBulkAddOpen(false);
    if (taskPrefillMemberId) setTaskPrefillMemberId(null);
  };

  const updateRow = (localId: string, patch: Partial<BulkTaskRow>) => {
    setRows((prev) => prev.map((r) => (r.localId === localId ? { ...r, ...patch } : r)));
  };

  const removeRow = (localId: string) => {
    setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.localId !== localId) : prev));
  };

  const applyDefaultsToAll = () => {
    setRows((prev) =>
      prev.map((r) => ({
        ...r,
        assigneeId: defaultAssigneeId,
        dueDate: defaultDueDate,
        priority: defaultPriority,
        planType: defaultPlanType,
      }))
    );
  };

  const handleParsePaste = () => {
    const lines = pasteText
      .split(/\r?\n/)
      .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const newRows = lines.map((line) => ({
      ...createEmptyRow(defaultAssigneeId, defaultDueDate, defaultPriority, defaultPlanType),
      title: line,
    }));

    setRows((prev) => {
      const nonEmpty = prev.filter((r) => r.title.trim().length > 0);
      return [...nonEmpty, ...newRows];
    });
    setPasteText('');
    setShowPasteBox(false);
  };

  const validRows = rows.filter((r) => r.title.trim().length > 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    if (validRows.length === 0) {
      setErrorMsg('Please enter at least one task title.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      const payloads = validRows.map((row, idx) => ({
        title: row.title.trim(),
        status: 'todo' as const,
        priority: row.priority,
        assignee_id: row.assigneeId || currentUser.id,
        creator_id: currentUser.id,
        due_date: row.dueDate || null,
        tags: [row.planType],
        remark: row.remark.trim() || null,
        reason: row.reason.trim() || null,
        order_index: idx,
      }));

      const created = await dataService.createTasksBatch(payloads);
      const enriched = created.map((t) => ({
        ...t,
        subtasks: [],
        assignee: teamMembers.find((m) => m.id === t.assignee_id) || null,
      }));
      addTasks(enriched);
      handleClose();
    } catch (err: any) {
      console.error('Failed to bulk create tasks:', err);
      setErrorMsg(err?.message || 'Failed to save tasks. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {bulkAddOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/55 backdrop-blur-sm"
          onClick={handleClose}
          role="dialog"
          aria-modal="true"
          aria-labelledby="bulk-add-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[90vh] rounded-2xl flex flex-col overflow-hidden shadow-2xl border"
            style={{
              background: isDark ? '#12121a' : '#ffffff',
              borderColor,
            }}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor }}>
              <div>
                <h2 id="bulk-add-title" className="text-lg font-bold" style={{ color: textColor }}>
                  ＋＋ Add Multiple Tasks
                </h2>
                <p className="text-xs mt-0.5" style={{ color: mutedColor }}>
                  Create several tasks at once with assignees, due dates, remarks &amp; reasons
                </p>
              </div>
              <button
                type="button"
                onClick={handleClose}
                className="w-8 h-8 rounded-xl flex items-center justify-center text-sm font-bold hover:bg-purple-500/10"
                style={{ color: mutedColor }}
                aria-label="Close modal"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* Defaults & Quick Paste Controls */}
              <div
                className="p-3.5 rounded-xl border space-y-3"
                style={{ background: inputBg, borderColor }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider" style={{ color: mutedColor }}>
                    Shared Defaults for New Rows
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowPasteBox((v) => !v)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors hover:bg-purple-500/10"
                      style={{ borderColor, color: '#a855f7' }}
                    >
                      📋 {showPasteBox ? 'Hide Quick Paste' : 'Paste List of Tasks'}
                    </button>
                    <button
                      type="button"
                      onClick={applyDefaultsToAll}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors hover:bg-purple-500/10"
                      style={{ borderColor, color: textColor }}
                    >
                      Apply Defaults to All Rows
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label htmlFor="bulk-def-assignee" className="text-[11px] font-medium block mb-1" style={{ color: mutedColor }}>
                      Assignee
                    </label>
                    <select
                      id="bulk-def-assignee"
                      value={defaultAssigneeId}
                      onChange={(e) => setDefaultAssigneeId(e.target.value)}
                      disabled={!isAdmin && teamMembers.length > 0 && false}
                      className="input-field py-2 text-xs"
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
                    <label htmlFor="bulk-def-date" className="text-[11px] font-medium block mb-1" style={{ color: mutedColor }}>
                      Due Date
                    </label>
                    <input
                      id="bulk-def-date"
                      type="date"
                      value={defaultDueDate}
                      onChange={(e) => setDefaultDueDate(e.target.value)}
                      className="input-field py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="bulk-def-priority" className="text-[11px] font-medium block mb-1" style={{ color: mutedColor }}>
                      Priority
                    </label>
                    <select
                      id="bulk-def-priority"
                      value={defaultPriority}
                      onChange={(e) => setDefaultPriority(e.target.value as Task['priority'])}
                      className="input-field py-2 text-xs"
                    >
                      <option value="low">🟢 Low</option>
                      <option value="medium">🟡 Medium</option>
                      <option value="high">🟠 High</option>
                      <option value="urgent">🔴 Urgent</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="bulk-def-plan" className="text-[11px] font-medium block mb-1" style={{ color: mutedColor }}>
                      Plan Type
                    </label>
                    <select
                      id="bulk-def-plan"
                      value={defaultPlanType}
                      onChange={(e) => setDefaultPlanType(e.target.value as 'Planned' | 'Unplanned')}
                      className="input-field py-2 text-xs"
                    >
                      <option value="Planned">📅 Planned</option>
                      <option value="Unplanned">⚡ Unplanned</option>
                    </select>
                  </div>
                </div>

                {showPasteBox && (
                  <div className="pt-2 border-t space-y-2" style={{ borderColor }}>
                    <textarea
                      rows={3}
                      value={pasteText}
                      onChange={(e) => setPasteText(e.target.value)}
                      placeholder={"Paste one task per line:\nEdit podcast reel #14\nUpdate client tracker sheet\nReview social media calendar"}
                      className="input-field text-xs"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={handleParsePaste}
                        disabled={!pasteText.trim()}
                        className="btn-primary text-xs py-1.5 px-3 disabled:opacity-50"
                      >
                        Convert Lines to Task Rows
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {errorMsg && (
                <div role="alert" className="p-3 rounded-xl text-xs font-medium bg-rose-500/10 text-rose-500 border border-rose-500/20">
                  ⚠️ {errorMsg}
                </div>
              )}

              {/* Rows */}
              <div className="space-y-3">
                {rows.map((row, index) => (
                  <div
                    key={row.localId}
                    className="p-3.5 rounded-xl border space-y-2.5"
                    style={{
                      background: isDark ? 'rgba(26,26,37,0.55)' : '#ffffff',
                      borderColor,
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="w-6 h-6 rounded-lg flex items-center justify-center text-[11px] font-bold flex-shrink-0"
                        style={{ background: 'rgba(139,92,246,0.12)', color: '#a855f7' }}
                      >
                        {index + 1}
                      </span>
                      <input
                        type="text"
                        value={row.title}
                        onChange={(e) => updateRow(row.localId, { title: e.target.value })}
                        placeholder={`Task #${index + 1} title...`}
                        aria-label={`Task ${index + 1} title`}
                        className="input-field py-2 text-sm flex-1"
                        autoFocus={index === 0}
                      />
                      <button
                        type="button"
                        onClick={() => removeRow(row.localId)}
                        disabled={rows.length <= 1}
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-xs hover:bg-rose-500/10 hover:text-rose-500 disabled:opacity-30"
                        style={{ color: mutedColor }}
                        title="Remove row"
                      >
                        ✕
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pl-8">
                      <select
                        value={row.assigneeId}
                        onChange={(e) => updateRow(row.localId, { assigneeId: e.target.value })}
                        aria-label={`Task ${index + 1} assignee`}
                        className="input-field py-1.5 text-xs"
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

                      <input
                        type="date"
                        value={row.dueDate}
                        onChange={(e) => updateRow(row.localId, { dueDate: e.target.value })}
                        aria-label={`Task ${index + 1} due date`}
                        className="input-field py-1.5 text-xs"
                      />

                      <select
                        value={row.priority}
                        onChange={(e) => updateRow(row.localId, { priority: e.target.value as Task['priority'] })}
                        aria-label={`Task ${index + 1} priority`}
                        className="input-field py-1.5 text-xs"
                      >
                        <option value="low">🟢 Low</option>
                        <option value="medium">🟡 Medium</option>
                        <option value="high">🟠 High</option>
                        <option value="urgent">🔴 Urgent</option>
                      </select>

                      <select
                        value={row.planType}
                        onChange={(e) => updateRow(row.localId, { planType: e.target.value as 'Planned' | 'Unplanned' })}
                        aria-label={`Task ${index + 1} plan type`}
                        className="input-field py-1.5 text-xs"
                      >
                        <option value="Planned">📅 Planned</option>
                        <option value="Unplanned">⚡ Unplanned</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pl-8">
                      <input
                        type="text"
                        value={row.remark}
                        onChange={(e) => updateRow(row.localId, { remark: e.target.value })}
                        placeholder="Remark (optional status / execution note)..."
                        aria-label={`Task ${index + 1} remark`}
                        className="input-field py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        value={row.reason}
                        onChange={(e) => updateRow(row.localId, { reason: e.target.value })}
                        placeholder="Reason (optional context / blocker / delay reason)..."
                        aria-label={`Task ${index + 1} reason`}
                        className="input-field py-1.5 text-xs"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() =>
                  setRows((prev) => [
                    ...prev,
                    createEmptyRow(defaultAssigneeId, defaultDueDate, defaultPriority, defaultPlanType),
                  ])
                }
                className="w-full py-2.5 rounded-xl text-xs font-semibold border border-dashed transition-colors hover:bg-purple-500/10"
                style={{ borderColor, color: '#a855f7' }}
              >
                ＋ Add Another Task Row
              </button>

              {/* Footer Actions */}
              <div className="flex items-center justify-between pt-3 border-t" style={{ borderColor }}>
                <span className="text-xs" style={{ color: mutedColor }}>
                  {validRows.length} task{validRows.length === 1 ? '' : 's'} ready to create
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleClose}
                    className="px-4 py-2 rounded-xl text-xs font-semibold"
                    style={{ color: mutedColor }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    data-testid="bulk-submit-btn"
                    className="btn-primary text-xs px-5 py-2.5 disabled:opacity-50"
                  >
                    {saving ? 'Creating...' : `Create ${validRows.length || ''} Task${validRows.length === 1 ? '' : 's'}`}
                  </button>
                </div>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
