'use client';

import { useAppStore } from '@/lib/store';
import { useAuthStore } from '@/lib/auth';
import { motion } from 'framer-motion';

export default function Header() {
  const {
    theme,
    toggleTheme,
    searchOpen,
    setSearchOpen,
    setQuickAddOpen,
    notifications,
    setMobileDrawerOpen,
    setActiveView,
    activeView,
  } = useAppStore();
  const { currentUser } = useAuthStore();
  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const isDark = theme === 'dark';
  const userInitial = currentUser?.full_name?.charAt(0)?.toUpperCase() || '?';
  const textColor = isDark ? '#e4e4e7' : '#1e1b2e';
  const mutedColor = isDark ? '#a1a1aa' : '#6b6880';
  const borderColor = isDark ? '#2a2a3a' : '#e5e2f0';
  const pillBg = isDark ? 'rgba(26,26,37,0.75)' : 'rgba(255,255,255,0.85)';

  return (
    <header
      className="sticky top-0 z-30 flex items-center justify-between px-2.5 sm:px-4 md:px-6 py-3 border-b gap-2"
      style={{
        background: isDark ? 'rgba(10,10,15,0.88)' : 'rgba(248,247,255,0.9)',
        borderColor,
        backdropFilter: 'blur(20px)',
      }}
    >
      <div className="flex items-center gap-1.5 sm:gap-2 flex-1 min-w-0 max-w-md lg:max-w-lg">
        {/* Mobile Menu Hamburger */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.92 }}
          onClick={() => setMobileDrawerOpen(true)}
          className="lg:hidden w-9 h-9 rounded-xl flex items-center justify-center text-lg flex-shrink-0"
          style={{
            background: pillBg,
            border: `1px solid ${borderColor}`,
            color: textColor,
          }}
          aria-label="Open Navigation Menu"
          title="Open Menu"
        >
          ☰
        </motion.button>

        {/* Global Search */}
        <motion.button
          type="button"
          whileHover={{ scale: 1.01 }}
          onClick={() => setSearchOpen(!searchOpen)}
          data-testid="header-search-btn"
          aria-label="Search workspace"
          className="flex items-center gap-2 md:gap-3 px-2.5 sm:px-3 md:px-4 py-2 rounded-xl text-sm cursor-pointer flex-1 min-w-0 text-left"
          style={{
            background: pillBg,
            border: `1px solid ${borderColor}`,
            color: mutedColor,
          }}
        >
          <span className="flex-shrink-0">🔍</span>
          <span className="hidden sm:inline truncate">Search tasks, events, team...</span>
          <span className="inline sm:hidden truncate text-xs">Search...</span>
          <span
            className="hidden md:block ml-auto text-[11px] px-2 py-0.5 rounded-md font-medium"
            style={{ background: isDark ? '#2a2a3a' : '#e5e2f0', color: mutedColor }}
          >
            ⌘K
          </span>
        </motion.button>
      </div>

      {/* Actions with clear labels */}
      <div className="flex items-center gap-1.5 md:gap-2.5 flex-shrink-0">
        {/* Quick Add */}
        <motion.button
          type="button"
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.96 }}
          onClick={() => setQuickAddOpen(true)}
          data-testid="header-quick-add-btn"
          aria-label="Quick Add Task or Event"
          title="Quick Add Task or Event (Ctrl+N)"
          className="btn-primary flex items-center justify-center gap-1.5 text-xs md:text-sm h-9 w-9 p-0 sm:w-auto sm:px-3.5"
        >
          <span className="text-base leading-none">＋</span>
          <span className="hidden sm:inline font-semibold">Quick Add</span>
        </motion.button>

        {/* Theme Toggle */}
        <motion.button
          type="button"
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.95 }}
          onClick={toggleTheme}
          data-testid="header-theme-btn"
          aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          className="h-9 w-9 sm:w-auto sm:px-3 rounded-xl flex items-center justify-center gap-1.5 text-xs font-medium transition-colors"
          style={{
            background: pillBg,
            border: `1px solid ${borderColor}`,
            color: textColor,
          }}
        >
          <span className="text-base leading-none">{isDark ? '☀️' : '🌙'}</span>
          <span className="hidden md:inline">{isDark ? 'Light' : 'Dark'}</span>
        </motion.button>

        {/* Notifications */}
        <motion.button
          type="button"
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.95 }}
          onClick={() => setActiveView('notifications')}
          data-testid="header-notifications-btn"
          aria-label={`Notifications (${unreadCount} unread)`}
          title="Notifications & Alerts"
          className="h-9 w-9 sm:w-auto sm:px-3 rounded-xl flex items-center justify-center gap-1.5 text-xs font-medium relative transition-colors"
          style={{
            background: activeView === 'notifications' ? 'rgba(139,92,246,0.14)' : pillBg,
            border: `1px solid ${activeView === 'notifications' ? '#8b5cf6' : borderColor}`,
            color: activeView === 'notifications' ? '#a855f7' : textColor,
          }}
        >
          <span className="text-base leading-none">🔔</span>
          <span className="hidden md:inline">Alerts</span>
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 sm:static min-w-[16px] h-[16px] sm:min-w-[18px] sm:h-[18px] px-1 rounded-full bg-rose-500 text-white text-[9px] sm:text-[10px] font-bold flex items-center justify-center">
              {unreadCount}
            </span>
          )}
        </motion.button>

        {/* User Profile */}
        <motion.button
          type="button"
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.96 }}
          onClick={() => setActiveView('settings')}
          data-testid="header-profile-btn"
          aria-label="Account & Settings"
          title={`${currentUser?.full_name || 'Profile'} — Open Settings`}
          className="h-9 w-9 justify-center lg:w-auto lg:pl-1.5 lg:pr-2.5 rounded-xl flex items-center gap-2 cursor-pointer border transition-colors flex-shrink-0"
          style={{
            background: pillBg,
            borderColor,
            color: textColor,
          }}
        >
          <span
            className="w-6 h-6 rounded-lg flex items-center justify-center text-xs font-bold text-white"
            style={{ background: 'linear-gradient(135deg, #9333ea, #06b6d4)' }}
          >
            {userInitial}
          </span>
          <span className="hidden lg:inline text-xs font-semibold max-w-[100px] truncate">
            {currentUser?.full_name?.split(' ')[0] || 'Profile'}
          </span>
        </motion.button>
      </div>
    </header>
  );
}
