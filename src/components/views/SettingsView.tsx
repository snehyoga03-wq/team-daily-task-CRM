'use client';

import { useAppStore } from '@/lib/store';
import { useAuthStore } from '@/lib/auth';
import { useIsAdmin } from '@/lib/useAdmin';
import { motion } from 'framer-motion';
import { useState } from 'react';

const ACCENT_COLORS = ['#8b5cf6', '#06b6d4', '#10b981', '#f59e0b', '#ec4899'];

export default function SettingsView() {
  const {
    theme,
    toggleTheme,
    accentColor,
    setAccentColor,
    notificationPrefs,
    setNotificationPref,
    tasks,
    events,
    teams,
    teamMembers,
    setActiveView,
  } = useAppStore();
  const { currentUser, logout } = useAuthStore();
  const isAdmin = useIsAdmin();
  const isDark = theme === 'dark';
  const textColor = isDark ? '#e4e4e7' : '#1e1b2e';
  const mutedColor = isDark ? '#71717a' : '#6b6880';
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const handleLogout = () => {
    if (!confirmLogout) {
      setConfirmLogout(true);
      return;
    }
    logout();
    useAppStore.getState().setDataLoaded(false);
    window.location.reload();
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      workspace: 'LeadsToSell CRM',
      tasksCount: tasks.length,
      eventsCount: events.length,
      tasks,
      events,
      teams,
      teamMembers: teamMembers.map((m) => ({
        id: m.id,
        full_name: m.full_name,
        role: m.role,
        department: m.department,
        designation: m.designation,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `leadstosell-workspace-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setExportMessage('Workspace JSON exported!');
    setTimeout(() => setExportMessage(null), 2500);
  };

  const handleExportIcs = () => {
    const formatIcsDate = (iso: string) =>
      new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//LeadsToSell CRM//Calendar Export//EN',
      ...events.flatMap((ev) => [
        'BEGIN:VEVENT',
        `UID:${ev.id}@leadstosell`,
        `DTSTAMP:${formatIcsDate(ev.created_at || ev.start_time)}`,
        `DTSTART:${formatIcsDate(ev.start_time)}`,
        `DTEND:${formatIcsDate(ev.end_time)}`,
        `SUMMARY:${(ev.title || '').replace(/\n/g, ' ')}`,
        ev.description ? `DESCRIPTION:${ev.description.replace(/\n/g, ' ')}` : '',
        ev.location ? `LOCATION:${ev.location.replace(/\n/g, ' ')}` : '',
        'END:VEVENT',
      ].filter(Boolean)),
      'END:VCALENDAR',
    ];

    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `leadstosell-calendar-${new Date().toISOString().slice(0, 10)}.ics`;
    a.click();
    URL.revokeObjectURL(url);
    setExportMessage('Calendar .ics exported!');
    setTimeout(() => setExportMessage(null), 2500);
  };

  const sections = [
    {
      title: '👤 Account',
      items: [
        {
          label: 'Name',
          description: currentUser?.full_name || 'Not set',
          action: <span className="text-xs px-2.5 py-1 rounded-lg font-medium" style={{ background: 'rgba(16,185,129,0.12)', color: '#10b981' }}>🟢 Active</span>,
        },
        { label: 'Phone', description: currentUser?.phone || 'Not set', action: null },
        {
          label: 'Role',
          description: currentUser?.role === 'admin' ? 'Administrator' : 'Team Member',
          action: (
            <span
              className="text-[10px] px-2.5 py-1 rounded-full font-bold uppercase"
              style={{
                background: currentUser?.role === 'admin' ? '#8b5cf615' : '#06b6d415',
                color: currentUser?.role === 'admin' ? '#8b5cf6' : '#06b6d4',
              }}
            >
              {currentUser?.role}
            </span>
          ),
        },
      ],
    },
    {
      title: '🎨 Appearance',
      items: [
        {
          label: 'Theme',
          description: 'Switch between dark and light mode',
          action: (
            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={toggleTheme}
              className="px-4 py-2 rounded-xl text-xs font-medium"
              style={{ background: 'rgba(139,92,246,0.15)', color: '#a855f7' }}
            >
              {isDark ? '☀️ Light Mode' : '🌙 Dark Mode'}
            </motion.button>
          ),
        },
        {
          label: 'Accent Color',
          description: 'Choose your highlight color preference',
          action: (
            <div className="flex gap-2">
              {ACCENT_COLORS.map((c) => (
                <button
                  type="button"
                  key={c}
                  onClick={() => setAccentColor(c)}
                  aria-label={`Select accent color ${c}`}
                  className="w-6 h-6 rounded-full cursor-pointer border-2 transition-transform"
                  style={{
                    background: c,
                    borderColor: accentColor === c ? (isDark ? '#fff' : '#1e1b2e') : 'transparent',
                    transform: accentColor === c ? 'scale(1.15)' : 'scale(1)',
                  }}
                />
              ))}
            </div>
          ),
        },
      ],
    },
    {
      title: '🔔 Notifications',
      items: [
        {
          label: 'Browser Reminders',
          description: 'Show desktop alerts for upcoming task deadlines',
          action: (
            <Toggle
              checked={notificationPrefs.push}
              onToggle={() => setNotificationPref('push', !notificationPrefs.push)}
            />
          ),
        },
        {
          label: 'Daily Summary Digests',
          description: 'Track daily task digest preference',
          action: (
            <Toggle
              checked={notificationPrefs.digests}
              onToggle={() => setNotificationPref('digests', !notificationPrefs.digests)}
            />
          ),
        },
        {
          label: 'Sound Alerts',
          description: 'Play subtle alert sound for notifications',
          action: (
            <Toggle
              checked={notificationPrefs.sound}
              onToggle={() => setNotificationPref('sound', !notificationPrefs.sound)}
            />
          ),
        },
      ],
    },
    {
      title: '🔗 Integrations & Exports',
      items: [
        ...(isAdmin
          ? [
              {
                label: 'WhatsApp Business Cloud API',
                description: 'Automated task reminders & template testing',
                action: (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.95 }}
                    onClick={() => setActiveView('admin')}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold text-white shadow"
                    style={{ background: 'linear-gradient(135deg, #10b981, #059669)' }}
                  >
                    💬 Setup &amp; Test
                  </motion.button>
                ),
              },
            ]
          : []),
        {
          label: 'Export Calendar (.ics)',
          description: 'Download scheduled events for Google / Apple Calendar',
          action: (
            <button
              type="button"
              onClick={handleExportIcs}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-purple-500/15 text-purple-500 hover:bg-purple-500/25"
            >
              📅 Export .ics
            </button>
          ),
        },
        {
          label: 'Supabase Backend',
          description: 'Real-time database sync',
          action: <span className="text-[10px] px-2 py-1 rounded-full" style={{ background: '#10b98115', color: '#10b981' }}>Connected</span>,
        },
      ],
    },
    {
      title: '🏢 Workspace',
      items: [
        {
          label: 'Workspace Name',
          description: 'LeadsToSell CRM',
          action: <span className="text-xs font-medium" style={{ color: mutedColor }}>Active</span>,
        },
        {
          label: 'Data Export (JSON)',
          description: 'Download all tasks, events & team roster',
          action: (
            <button
              type="button"
              onClick={handleExportJson}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-purple-500/15 text-purple-500 hover:bg-purple-500/25"
            >
              ⬇️ Export JSON
            </button>
          ),
        },
        ...(isAdmin
          ? [
              {
                label: 'Admin Panel',
                description: 'Manage teams, users, KPIs & WhatsApp settings',
                action: (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.95 }}
                    onClick={() => setActiveView('admin')}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white"
                    style={{ background: 'linear-gradient(135deg, #8b5cf6, #06b6d4)' }}
                  >
                    🛡️ Open
                  </motion.button>
                ),
              },
            ]
          : []),
      ],
    },
  ];

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold" style={{ color: textColor }}>Settings</h1>
          <p className="text-xs mt-1" style={{ color: mutedColor }}>Manage your workspace preferences &amp; exports</p>
        </div>
        {exportMessage && (
          <span className="text-xs px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-500 font-semibold">
            ✓ {exportMessage}
          </span>
        )}
      </div>

      {sections.map((section, si) => (
        <motion.div
          key={si}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: si * 0.04 }}
          className="glass-card p-5"
        >
          <h3 className="text-sm font-semibold mb-4" style={{ color: textColor }}>{section.title}</h3>
          <div className="space-y-4">
            {section.items.map((item, ii) => (
              <div key={ii} className="flex items-center justify-between gap-4 py-1.5">
                <div>
                  <p className="text-sm font-medium" style={{ color: textColor }}>{item.label}</p>
                  <p className="text-[11px]" style={{ color: mutedColor }}>{item.description}</p>
                </div>
                {item.action}
              </div>
            ))}
          </div>
        </motion.div>
      ))}

      <div className="flex gap-3">
        <motion.button
          type="button"
          whileHover={{ scale: 1.01 }}
          whileTap={{ scale: 0.98 }}
          onClick={handleLogout}
          className="flex-1 py-3 rounded-xl text-sm font-semibold transition-all"
          style={{
            background: 'rgba(244,63,94,0.1)',
            color: '#f43f5e',
            border: '1px solid rgba(244,63,94,0.2)',
          }}
        >
          {confirmLogout ? 'Confirm Log Out?' : '🚪 Log Out'}
        </motion.button>
        {confirmLogout && (
          <button
            type="button"
            onClick={() => setConfirmLogout(false)}
            className="px-5 py-3 rounded-xl text-sm font-medium border"
            style={{ color: mutedColor, borderColor: isDark ? '#2a2a3a' : '#e5e2f0' }}
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}

function Toggle({ checked, onToggle }: { checked: boolean; onToggle: () => void }) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.95 }}
      onClick={onToggle}
      role="switch"
      aria-checked={checked}
      className="w-10 h-6 rounded-full relative transition-colors"
      style={{ background: checked ? '#8b5cf6' : '#d1d5db' }}
    >
      <motion.div animate={{ x: checked ? 18 : 2 }} className="w-4 h-4 rounded-full bg-white absolute top-1" />
    </motion.button>
  );
}
