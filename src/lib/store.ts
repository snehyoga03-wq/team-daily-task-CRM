import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DbTask, DbSubtask, DbLead, DbCalendarEvent, DbUser, DbChannel, DbMessage, DbNotification, DbAttendance, DbTeam } from './supabase';

// ─── Types ───────────────────────────────────────────────────────────
export type View = 
  | 'dashboard' 
  | 'tasks' 
  | 'calendar' 
  | 'crm' 
  | 'leads' 
  | 'team' 
  | 'analytics' 
  | 'chat' 
  | 'notifications' 
  | 'settings'
  | 'ai'
  | 'admin';

export type TaskView = 'list' | 'kanban' | 'gantt';
export type Theme = 'dark' | 'light';
export type CRMStage = 'new_lead' | 'interested' | 'follow_up' | 'joined_webinar' | 'converted' | 'not_interested';

// Re-export DB types with friendly aliases used by components
export type Task = DbTask & { subtasks?: DbSubtask[]; assignee?: DbUser | null };
export type CRMLead = DbLead;
export type CalendarEvent = DbCalendarEvent;
export type TeamMember = DbUser;
export type Channel = DbChannel & { unreadCount?: number; lastMessage?: string; lastMessageAt?: string };
export type Message = DbMessage & { userName?: string; userAvatar?: string };
export type Notification = DbNotification;

// Legacy interfaces still used by some components
export interface SubTask {
  id: string;
  title: string;
  isCompleted: boolean;
}

export interface Comment {
  id: string;
  userId: string;
  userName: string;
  content: string;
  createdAt: string;
}

export interface FocusSession {
  id: string;
  duration: number;
  completedMinutes: number;
  type: string;
  startedAt: string;
  endedAt?: string;
}

// ─── Store ───────────────────────────────────────────────────────────
interface AppState {
  // Navigation
  activeView: View;
  setActiveView: (view: View) => void;
  
  // Theme
  theme: Theme;
  toggleTheme: () => void;
  
  // Sidebar
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  
  // Right Panel
  rightPanelOpen: boolean;
  toggleRightPanel: () => void;
  
  // Task View
  taskView: TaskView;
  setTaskView: (view: TaskView) => void;
  
  // Tasks (from Supabase)
  tasks: Task[];
  setTasks: (tasks: Task[]) => void;
  addTask: (task: Task) => void;
  addTasks: (tasks: Task[]) => void;
  updateTask: (id: string, updates: Partial<Task>) => void;
  deleteTask: (id: string) => void;
  
  // CRM (from Supabase)
  leads: CRMLead[];
  setLeads: (leads: CRMLead[]) => void;
  addLead: (lead: CRMLead) => void;
  updateLead: (id: string, updates: Partial<CRMLead>) => void;
  
  // Calendar (from Supabase)
  events: CalendarEvent[];
  setEvents: (events: CalendarEvent[]) => void;
  addEvent: (event: CalendarEvent) => void;
  updateEvent: (id: string, updates: Partial<CalendarEvent>) => void;
  deleteEvent: (id: string) => void;
  
  // Team (from Supabase)
  teamMembers: TeamMember[];
  setTeamMembers: (members: TeamMember[]) => void;
  
  // Teams (from Supabase)
  teams: DbTeam[];
  setTeams: (teams: DbTeam[]) => void;

  // Bulk Add Modal & Task Filter overrides
  bulkAddOpen: boolean;
  setBulkAddOpen: (open: boolean) => void;
  taskPrefillMemberId: string | null;
  setTaskPrefillMemberId: (id: string | null) => void;
  
  // Chat (from Supabase)
  channels: Channel[];
  setChannels: (channels: Channel[]) => void;
  addChannel: (channel: Channel) => void;
  activeChannel: string | null;
  setActiveChannel: (id: string | null) => void;
  createGroupChannel: (name: string, members: string[], createdBy: string) => void;
  createDirectChannel: (userId: string, currentUserId: string) => void;
  messages: Message[];
  setMessages: (messages: Message[]) => void;
  setChannelMessages: (channelId: string, messages: Message[]) => void;
  addMessage: (message: Message) => void;
  updateMessageReactions: (messageId: string, reactions: Record<string, string[]>) => void;
  updateMessageStatus: (messageId: string, status: 'sent' | 'delivered' | 'read') => void;
  markMessageAsReadBy: (messageId: string, userId: string) => void;
  updateUserOnlineStatus: (userId: string, isOnline: boolean) => void;
  
  // Notifications (from Supabase)
  notifications: Notification[];
  setNotifications: (notifications: Notification[]) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;

  // Preferences
  accentColor: string;
  setAccentColor: (color: string) => void;
  notificationPrefs: { push: boolean; digests: boolean; sound: boolean };
  setNotificationPref: (key: 'push' | 'digests' | 'sound', value: boolean) => void;
  
  // Data Loading
  dataLoaded: boolean;
  setDataLoaded: (loaded: boolean) => void;
  
  // Search
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  
  // Quick Add
  quickAddOpen: boolean;
  setQuickAddOpen: (open: boolean) => void;
  
  // Modal
  modalOpen: string | null;
  setModalOpen: (modal: string | null) => void;

  // Mobile Drawer
  mobileDrawerOpen: boolean;
  setMobileDrawerOpen: (open: boolean) => void;

  // Selected Task
  selectedTaskId: string | null;
  setSelectedTaskId: (id: string | null) => void;
}

const priorityRank: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };

const sortTasksBySchedule = (tasksList: Task[]) => {
  const todayStr = new Date().toISOString().slice(0, 10);

  const getSection = (t: Task) => {
    const isDone = t.status === 'done';
    if (isDone) return 99; // completed always last

    const isOverdue = t.due_date && t.due_date < todayStr;
    if (isOverdue) return 0; // carry-forward first

    const pattern = (t.recurrence_pattern || '').toLowerCase();
    if (!t.is_recurring) return 1; // one-time
    if (pattern === 'daily') return 2;
    if (pattern === 'weekly') return 3;
    if (pattern === 'monthly') return 4;
    return 5;
  };

  return [...tasksList].sort((a, b) => {
    const sA = getSection(a);
    const sB = getSection(b);
    if (sA !== sB) return sA - sB;

    // Carry-forward: oldest first
    if (sA === 0) {
      const dateA = a.due_date || '';
      const dateB = b.due_date || '';
      if (dateA !== dateB) return dateA < dateB ? -1 : 1;
    }

    // Within same section: priority then creation time
    const pA = priorityRank[a.priority] ?? 2;
    const pB = priorityRank[b.priority] ?? 2;
    if (pA !== pB) return pA - pB;

    return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
  });
};

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      // Navigation
      activeView: 'dashboard',
      setActiveView: (view) => set({ activeView: view }),
      
      // Theme
      theme: 'light',
      toggleTheme: () => set((s) => ({ theme: s.theme === 'dark' ? 'light' : 'dark' })),
      
      // Sidebar
      sidebarCollapsed: false,
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      
      // Right Panel
      rightPanelOpen: true,
      toggleRightPanel: () => set((s) => ({ rightPanelOpen: !s.rightPanelOpen })),
      
      // Task View
      taskView: 'kanban',
      setTaskView: (view) => set({ taskView: view }),
      
      // Tasks
      tasks: [],
      setTasks: (tasks) => set({ tasks: sortTasksBySchedule(tasks) }),
      addTask: (task) => set((s) => ({
        tasks: sortTasksBySchedule([task, ...s.tasks.filter((t) => t.id !== task.id)]),
      })),
      addTasks: (newTasks) => set((s) => {
        const newIds = new Set(newTasks.map((t) => t.id));
        return { tasks: sortTasksBySchedule([...newTasks, ...s.tasks.filter((t) => !newIds.has(t.id))]) };
      }),
      updateTask: (id, updates) => set((s) => ({
        tasks: sortTasksBySchedule(s.tasks.map((t) => (t.id === id ? { ...t, ...updates } : t))),
      })),
      deleteTask: (id) => set((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) })),
      
      // CRM
      leads: [],
      setLeads: (leads) => set({ leads }),
      addLead: (lead) => set((s) => ({ leads: [lead, ...s.leads] })),
      updateLead: (id, updates) => set((s) => ({
        leads: s.leads.map((l) => (l.id === id ? { ...l, ...updates } : l)),
      })),
      
      // Calendar
      events: [],
      setEvents: (events) => set({ events }),
      addEvent: (event) => set((s) => ({ events: [...s.events.filter((e) => e.id !== event.id), event] })),
      updateEvent: (id, updates) => set((s) => ({
        events: s.events.map((e) => (e.id === id ? { ...e, ...updates } : e)),
      })),
      deleteEvent: (id) => set((s) => ({ events: s.events.filter((e) => e.id !== id) })),
      
      // Team
      teamMembers: [],
      setTeamMembers: (members) => set({ teamMembers: members }),
      
      // Teams
      teams: [],
      setTeams: (teams) => set({ teams }),

      // Bulk Add & Prefill
      bulkAddOpen: false,
      setBulkAddOpen: (open) => set({ bulkAddOpen: open }),
      taskPrefillMemberId: null,
      setTaskPrefillMemberId: (id) => set({ taskPrefillMemberId: id }),
      
      // Chat
      channels: [],
      setChannels: (channels) => set({ channels }),
      addChannel: (channel) => set((s) => ({
        channels: [...s.channels.filter((c) => c.id !== channel.id), channel],
      })),
      activeChannel: null,
      setActiveChannel: (id) => set({ activeChannel: id }),
      createGroupChannel: (name, members, createdBy) => set((s) => ({
        channels: [...s.channels, {
          id: `ch_${Date.now()}`,
          name,
          description: null,
          type: 'private',
          is_group: true,
          avatar_url: null,
          admin_ids: [createdBy],
          members: [...members, createdBy],
          created_by: createdBy,
          created_at: new Date().toISOString()
        }]
      })),
      createDirectChannel: (userId, currentUserId) => set((s) => {
        const existing = s.channels.find(c => !c.is_group && c.type === 'direct' && c.members.includes(userId) && c.members.includes(currentUserId));
        if (existing) return { activeChannel: existing.id };
        const newChannel: Channel = {
          id: `ch_${Date.now()}`,
          name: 'Direct Message',
          description: null,
          type: 'direct',
          is_group: false,
          avatar_url: null,
          admin_ids: [],
          members: [userId, currentUserId],
          created_by: currentUserId,
          created_at: new Date().toISOString()
        };
        return { channels: [...s.channels, newChannel], activeChannel: newChannel.id };
      }),
      messages: [],
      setMessages: (messages) => set({ messages }),
      setChannelMessages: (channelId, channelMsgs) => set((s) => {
        const otherMsgs = s.messages.filter((m) => m.channel_id !== channelId);
        const merged = [...otherMsgs, ...channelMsgs].sort(
          (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
        );
        return { messages: merged };
      }),
      addMessage: (message) => set((s) => {
        if (s.messages.some((m) => m.id === message.id)) return s;
        return { messages: [...s.messages, message] };
      }),
      updateMessageReactions: (messageId, reactions) => set((s) => ({
        messages: s.messages.map((m) => (m.id === messageId ? { ...m, reactions } : m)),
      })),
      updateMessageStatus: (messageId, status) => set((s) => ({
        messages: s.messages.map(m => m.id === messageId ? { ...m, status } : m)
      })),
      markMessageAsReadBy: (messageId, userId) => set((s) => ({
        messages: s.messages.map(m => {
          if (m.id === messageId) {
            return {
              ...m,
              read_by: { ...(m.read_by || {}), [userId]: new Date().toISOString() },
              status: 'read'
            };
          }
          return m;
        })
      })),
      updateUserOnlineStatus: (userId, isOnline) => set((s) => ({
        teamMembers: s.teamMembers.map(tm => tm.id === userId ? { ...tm, is_online: isOnline, last_seen: isOnline ? null : new Date().toISOString() } : tm)
      })),
      
      // Notifications
      notifications: [],
      setNotifications: (notifications) => set({ notifications }),
      markNotificationRead: (id) => set((s) => ({
        notifications: s.notifications.map((n) =>
          n.id === id ? { ...n, is_read: true } : n
        ),
      })),
      markAllNotificationsRead: () => set((s) => ({
        notifications: s.notifications.map((n) => ({ ...n, is_read: true })),
      })),

      // Preferences
      accentColor: '#8b5cf6',
      setAccentColor: (color) => set({ accentColor: color }),
      notificationPrefs: { push: false, digests: false, sound: true },
      setNotificationPref: (key, value) => set((s) => ({
        notificationPrefs: { ...s.notificationPrefs, [key]: value },
      })),
      
      // Data Loading
      dataLoaded: false,
      setDataLoaded: (loaded) => set({ dataLoaded: loaded }),
      
      // Search
      searchQuery: '',
      setSearchQuery: (query) => set({ searchQuery: query }),
      searchOpen: false,
      setSearchOpen: (open) => set({ searchOpen: open }),
      
      // Quick Add
      quickAddOpen: false,
      setQuickAddOpen: (open) => set({ quickAddOpen: open }),
      
      // Modal
      modalOpen: null,
      setModalOpen: (modal) => set({ modalOpen: modal }),

      // Mobile Drawer
      mobileDrawerOpen: false,
      setMobileDrawerOpen: (open) => set({ mobileDrawerOpen: open }),

      // Selected Task
      selectedTaskId: null,
      setSelectedTaskId: (id) => set({ selectedTaskId: id }),
    }),
    {
      name: 'snehyoga-crm-store',
      partialize: (state) => ({
        theme: state.theme,
        sidebarCollapsed: state.sidebarCollapsed,
        taskView: state.taskView,
        activeView: state.activeView,
        activeChannel: state.activeChannel,
        accentColor: state.accentColor,
        notificationPrefs: state.notificationPrefs,
      }),
    }
  )
);
