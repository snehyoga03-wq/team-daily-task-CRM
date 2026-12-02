'use client';

import { useAppStore } from '@/lib/store';
import { useAuthStore } from '@/lib/auth';
import { motion } from 'framer-motion';
import * as dataService from '@/lib/dataService';

export default function NotificationsView() {
  const { theme, notifications, markNotificationRead, markAllNotificationsRead, setActiveView } = useAppStore();
  const { currentUser } = useAuthStore();
  const isDark = theme === 'dark';
  const textColor = isDark ? '#e4e4e7' : '#1e1b2e';
  const mutedColor = isDark ? '#71717a' : '#6b6880';
  const typeIcons: Record<string, string> = { task: '✅', crm: '💼', webinar: '🎥', mention: '💬', deadline: '⏰', announcement: '📢' };
  const typeColors: Record<string, string> = { task: '#10b981', crm: '#8b5cf6', webinar: '#06b6d4', mention: '#f59e0b', deadline: '#f43f5e', announcement: '#ec4899' };

  const handleMarkRead = async (id: string, actionUrl?: string | null) => {
    markNotificationRead(id);
    try {
      await dataService.markNotificationRead(id);
    } catch (err) {
      console.error('Failed to mark notification read:', err);
    }
    if (actionUrl) {
      if (actionUrl.includes('task')) setActiveView('tasks');
      else if (actionUrl.includes('calendar')) setActiveView('calendar');
      else if (actionUrl.includes('chat')) setActiveView('chat');
    }
  };

  const handleMarkAllRead = async () => {
    markAllNotificationsRead();
    if (currentUser?.id) {
      try {
        await dataService.markAllNotificationsRead(currentUser.id);
      } catch (err) {
        console.error('Failed to mark all notifications read:', err);
      }
    }
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold" style={{ color: textColor }}>Notifications</h1>
          <p className="text-xs mt-1" style={{ color: mutedColor }}>{notifications.filter((n) => !n.is_read).length} unread</p>
        </div>
        {notifications.some((n) => !n.is_read) && (
          <button type="button" className="text-xs font-semibold hover:underline" style={{ color: '#8b5cf6' }} onClick={handleMarkAllRead}>
            Mark all as read
          </button>
        )}
      </div>
      <div className="space-y-2">
        {notifications.length === 0 && (
          <div className="glass-card text-center py-12">
            <span className="text-4xl">🔔</span>
            <p className="text-sm mt-3" style={{ color: mutedColor }}>No notifications yet</p>
          </div>
        )}
        {notifications.map((n, i) => (
          <motion.div
            key={n.id}
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: Math.min(i * 0.04, 0.3) }}
            whileHover={{ x: 4 }}
            onClick={() => handleMarkRead(n.id, n.action_url)}
            className="flex items-start gap-4 p-4 rounded-xl cursor-pointer transition-all"
            style={{
              background: n.is_read ? 'transparent' : isDark ? 'rgba(139,92,246,0.06)' : 'rgba(139,92,246,0.05)',
              border: `1px solid ${n.is_read ? (isDark ? '#2a2a3a' : '#e5e2f0') : 'rgba(139,92,246,0.2)'}`,
            }}
          >
            <div className="w-9 h-9 rounded-xl flex items-center justify-center text-lg flex-shrink-0" style={{ background: `${typeColors[n.type] || '#8b5cf6'}15` }}>
              {typeIcons[n.type] || '📌'}
            </div>
            <div className="flex-1">
              <p className="text-sm font-medium" style={{ color: textColor }}>{n.title}</p>
              <p className="text-xs mt-0.5" style={{ color: mutedColor }}>{n.message}</p>
              <p className="text-[10px] mt-1" style={{ color: mutedColor }}>
                {new Date(n.created_at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
              </p>
            </div>
            {!n.is_read && <div className="w-2 h-2 rounded-full bg-purple-500 mt-2 flex-shrink-0" />}
          </motion.div>
        ))}
      </div>
    </div>
  );
}
