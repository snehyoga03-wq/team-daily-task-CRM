'use client';

import { useAppStore, TeamMember } from '@/lib/store';
import { useAuthStore, cleanPhoneNumber } from '@/lib/auth';
import { useIsAdmin } from '@/lib/useAdmin';
import { motion, AnimatePresence } from 'framer-motion';
import { useState, useMemo, useEffect } from 'react';
import * as dataService from '@/lib/dataService';

export default function TeamView() {
  const {
    theme,
    teamMembers,
    teams,
    tasks,
    setTeamMembers,
    setActiveView,
    addChannel,
    setActiveChannel,
    setTaskPrefillMemberId,
    setSelectedTaskId,
    taskPrefillMemberId,
  } = useAppStore();
  const { currentUser } = useAuthStore();
  const isAdmin = useIsAdmin();
  const isDark = theme === 'dark';
  const textColor = isDark ? '#e4e4e7' : '#1e1b2e';
  const mutedColor = isDark ? '#71717a' : '#6b6880';
  const borderColor = isDark ? '#2a2a3a' : '#e5e2f0';

  const [editingMember, setEditingMember] = useState<string | null>(null);
  const [selectedName, setSelectedName] = useState<string>('');
  const [selectedPhone, setSelectedPhone] = useState<string>('');
  const [selectedTeam, setSelectedTeam] = useState<string>('');
  const [selectedRole, setSelectedRole] = useState<string>('');
  const [selectedDepartment, setSelectedDepartment] = useState<string>('');
  const [selectedDesignation, setSelectedDesignation] = useState<string>('');
  const [selectedShift, setSelectedShift] = useState<string>('');
  const [activeTab, setActiveTab] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Selected Member Action Modal
  const [selectedMember, setSelectedMember] = useState<TeamMember | null>(null);
  const [openingChat, setOpeningChat] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);

  // Create Member Modal State
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [newMemberForm, setNewMemberForm] = useState({
    full_name: '',
    phone: '',
    email: '',
    role: 'member',
    team_id: '',
    department: '',
    designation: '',
    shift: '',
  });
  const [loading, setLoading] = useState<boolean>(false);

  // If navigated from Search with a prefilled member ID, open their detail card
  useEffect(() => {
    if (taskPrefillMemberId) {
      const m = teamMembers.find((tm) => tm.id === taskPrefillMemberId);
      if (m) {
        setSelectedMember(m);
        setTaskPrefillMemberId(null);
      }
    }
  }, [taskPrefillMemberId, teamMembers, setTaskPrefillMemberId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedMember) setSelectedMember(null);
        else if (showCreateModal) setShowCreateModal(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedMember, showCreateModal]);

  const getTeamName = (teamId: string | null) => {
    if (!teamId) return 'Unassigned';
    return teams.find((t) => t.id === teamId)?.name || 'Unknown';
  };

  const getTeamColor = (teamId: string | null) => {
    if (!teamId) return '#71717a';
    return teams.find((t) => t.id === teamId)?.color || '#71717a';
  };

  const handleSaveEdit = async (memberId: string) => {
    try {
      const updates: Record<string, any> = {};
      if (selectedName.trim()) updates.full_name = selectedName.trim();
      if (selectedPhone !== undefined) updates.phone = cleanPhoneNumber(selectedPhone);
      if (selectedTeam !== undefined) updates.team_id = selectedTeam || null;
      if (selectedRole) updates.role = selectedRole;
      if (selectedDepartment !== undefined) updates.department = selectedDepartment.trim() || null;
      if (selectedDesignation !== undefined) updates.designation = selectedDesignation.trim() || null;
      if (selectedShift !== undefined) updates.shift = selectedShift.trim() || null;
      await dataService.updateUser(memberId, updates);
      const members = await dataService.fetchTeamMembers();
      setTeamMembers(members);
      setEditingMember(null);
    } catch (err) {
      console.error('Failed to update member:', err);
    }
  };

  const startEditing = (member: TeamMember) => {
    setEditingMember(member.id);
    setSelectedName(member.full_name || '');
    setSelectedPhone(member.phone || '');
    setSelectedTeam(member.team_id || '');
    setSelectedRole(member.role || 'member');
    setSelectedDepartment(member.department || '');
    setSelectedDesignation(member.designation || '');
    setSelectedShift(member.shift || '');
  };

  const handleCreateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemberForm.full_name.trim() || !newMemberForm.phone.trim()) return;
    setLoading(true);
    try {
      const cleanPhone = cleanPhoneNumber(newMemberForm.phone);
      await dataService.createUser({
        full_name: newMemberForm.full_name.trim(),
        phone: cleanPhone,
        email: newMemberForm.email.trim() || null,
        role: newMemberForm.role as 'admin' | 'member',
        team_id: newMemberForm.team_id || null,
        department: newMemberForm.department.trim() || null,
        designation: newMemberForm.designation.trim() || null,
        shift: newMemberForm.shift.trim() || null,
        xp_points: 0,
        level: 1,
        streak_days: 0,
        is_active: true,
      });
      const members = await dataService.fetchTeamMembers();
      setTeamMembers(members);
      setShowCreateModal(false);
      setNewMemberForm({ full_name: '', phone: '', email: '', role: 'member', team_id: '', department: '', designation: '', shift: '' });
    } catch (err: any) {
      alert(err.message || 'Failed to create member');
    }
    setLoading(false);
  };

  const handleMessageMember = async (member: TeamMember) => {
    if (!currentUser || openingChat) return;
    setOpeningChat(true);
    try {
      const ch = await dataService.findOrCreateDirectChannel(member.id, currentUser.id);
      addChannel(ch as any);
      setActiveChannel(ch.id);
      setSelectedMember(null);
      setActiveView('chat');
    } catch (err) {
      console.error('Failed to open chat with member:', err);
    } finally {
      setOpeningChat(false);
    }
  };

  const handleCopyPhone = async (phone: string) => {
    try {
      await navigator.clipboard.writeText(phone);
      setCopiedPhone(true);
      setTimeout(() => setCopiedPhone(false), 1800);
    } catch {
      // ignore
    }
  };

  const filteredMembers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return teamMembers.filter((m) => {
      if (!q) return true;
      return (
        m.full_name?.toLowerCase().includes(q) ||
        m.department?.toLowerCase().includes(q) ||
        m.designation?.toLowerCase().includes(q) ||
        m.phone?.includes(q) ||
        getTeamName(m.team_id).toLowerCase().includes(q)
      );
    });
  }, [teamMembers, searchTerm, teams]);

  const todayStr = new Date().toISOString().slice(0, 10);

  const selectedMemberTasks = useMemo(() => {
    if (!selectedMember) return [];
    return tasks.filter((t) => !(t.is_recurring && !t.source_task_id) && t.assignee_id === selectedMember.id);
  }, [tasks, selectedMember]);

  const renderMemberCard = (member: TeamMember, i: number) => {
    const memberTasks = tasks.filter((t) => !(t.is_recurring && !t.source_task_id) && t.assignee_id === member.id);
    const pendingCount = memberTasks.filter((t) => t.status !== 'done').length;
    const doneCount = memberTasks.filter((t) => t.status === 'done').length;

    return (
      <motion.div
        key={member.id}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: Math.min(i * 0.03, 0.3) }}
        whileHover={{ y: -3, scale: 1.01 }}
        onClick={() => {
          if (editingMember !== member.id) {
            setCopiedPhone(false);
            setSelectedMember(member);
          }
        }}
        data-testid={`team-member-card-${member.id}`}
        className="glass-card glass-card-hover p-5 cursor-pointer group relative"
      >
        <div className="flex items-center gap-3.5 mb-3.5">
          <div className="relative">
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center text-sm font-bold text-white"
              style={{ background: `linear-gradient(135deg, ${getTeamColor(member.team_id)}, ${getTeamColor(member.team_id)}99)` }}
            >
              {member.full_name?.charAt(0)?.toUpperCase() || '?'}
            </div>
            <div className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 bg-green-400" style={{ borderColor: isDark ? '#12121a' : '#fff' }} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold truncate" style={{ color: textColor }}>{member.full_name}</p>
              {member.role === 'admin' && (
                <span className="text-[8px] px-1.5 py-0.5 rounded-full font-bold flex-shrink-0" style={{ background: 'rgba(139,92,246,0.12)', color: '#8b5cf6' }}>
                  ADMIN
                </span>
              )}
            </div>
            <p className="text-[11px] truncate" style={{ color: mutedColor }}>
              {member.designation || getTeamName(member.team_id)} {member.department && `• ${member.department}`}
            </p>
          </div>
          {isAdmin && editingMember !== member.id && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              onClick={(e) => {
                e.stopPropagation();
                startEditing(member);
              }}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-xs opacity-70 sm:opacity-0 group-hover:opacity-100 transition-opacity"
              style={{ background: isDark ? '#2a2a3a' : '#e5e2f0' }}
              title="Edit member details"
            >
              ✏️
            </motion.button>
          )}
        </div>

        {/* Admin inline edit */}
        {isAdmin && editingMember === member.id ? (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            onClick={(e) => e.stopPropagation()}
            className="mb-3 space-y-2 p-3 rounded-xl"
            style={{ background: isDark ? 'rgba(139,92,246,0.06)' : 'rgba(139,92,246,0.04)', border: `1px solid ${borderColor}` }}
          >
            <div>
              <label className="text-[9px] font-medium block mb-1" style={{ color: mutedColor }}>Name</label>
              <input
                type="text"
                value={selectedName}
                onChange={(e) => setSelectedName(e.target.value)}
                className="w-full px-2 py-1.5 rounded-lg text-[11px] outline-none"
                style={{ background: isDark ? '#12121a' : '#f5f3ff', color: textColor, border: `1px solid ${borderColor}` }}
              />
            </div>
            <div>
              <label className="text-[9px] font-medium block mb-1" style={{ color: mutedColor }}>Phone (Login Number)</label>
              <input
                type="tel"
                value={selectedPhone}
                onChange={(e) => setSelectedPhone(e.target.value)}
                placeholder="10 digit mobile"
                className="w-full px-2 py-1.5 rounded-lg text-[11px] outline-none"
                style={{ background: isDark ? '#12121a' : '#f5f3ff', color: textColor, border: `1px solid ${borderColor}` }}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[9px] font-medium block mb-1" style={{ color: mutedColor }}>Team</label>
                <select
                  value={selectedTeam}
                  onChange={(e) => setSelectedTeam(e.target.value)}
                  className="w-full px-2 py-1.5 rounded-lg text-[11px] outline-none"
                  style={{ background: isDark ? '#12121a' : '#f5f3ff', color: textColor, border: `1px solid ${borderColor}` }}
                >
                  <option value="">Unassigned</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[9px] font-medium block mb-1" style={{ color: mutedColor }}>Role</label>
                <select
                  value={selectedRole}
                  onChange={(e) => setSelectedRole(e.target.value)}
                  className="w-full px-2 py-1.5 rounded-lg text-[11px] outline-none"
                  style={{ background: isDark ? '#12121a' : '#f5f3ff', color: textColor, border: `1px solid ${borderColor}` }}
                >
                  <option value="member">Member</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="flex-1 text-[10px] py-1.5 rounded-lg font-medium"
                style={{ background: isDark ? '#2a2a3a' : '#e5e2f0', color: mutedColor }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleSaveEdit(member.id)}
                className="flex-1 text-[10px] py-1.5 rounded-lg font-semibold text-white"
                style={{ background: 'linear-gradient(135deg, #8b5cf6, #06b6d4)' }}
              >
                Save
              </button>
            </div>
          </motion.div>
        ) : null}

        <div className="flex items-center gap-2 mb-3 flex-wrap">
          {member.phone && (
            <span className="text-[10px] px-2 py-0.5 rounded-full" style={{ background: isDark ? '#2a2a3a' : '#e5e2f0', color: mutedColor }}>
              📱 {member.phone}
            </span>
          )}
          <span
            className="text-[10px] px-2 py-0.5 rounded-full capitalize"
            style={{ background: member.is_active ? '#10b98115' : '#6b728015', color: member.is_active ? '#10b981' : '#6b7280' }}
          >
            {member.is_active ? 'active' : 'inactive'}
          </span>
        </div>

        {/* Quick Actions Strip */}
        <div className="grid grid-cols-3 gap-1.5 pt-3 border-t text-center" style={{ borderColor }}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleMessageMember(member);
            }}
            className="py-1.5 rounded-lg text-[11px] font-semibold bg-purple-500/10 text-purple-500 hover:bg-purple-500/20 transition-colors"
            title={`Message ${member.full_name}`}
          >
            💬 Chat
          </button>
          {member.phone ? (
            <a
              href={`tel:${member.phone}`}
              onClick={(e) => e.stopPropagation()}
              className="py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500/20 transition-colors"
              title={`Call ${member.phone}`}
            >
              📞 Call
            </a>
          ) : (
            <span className="py-1.5 rounded-lg text-[11px] opacity-40" style={{ color: mutedColor }}>📞 N/A</span>
          )}
          <span className="py-1.5 rounded-lg text-[11px] font-medium" style={{ background: isDark ? '#1e1e2d' : '#f5f3ff', color: textColor }}>
            📋 {pendingCount}/{pendingCount + doneCount}
          </span>
        </div>
      </motion.div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold" style={{ color: textColor }}>Team Members</h1>
          <p className="text-xs mt-1" style={{ color: mutedColor }}>
            {teamMembers.length} active members · Click any member to message, call, view tasks, or assign work
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search name, team, phone..."
            className="input-field py-2 text-xs w-52"
          />
          {isAdmin && (
            <>
              <motion.button
                type="button"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => setShowCreateModal(true)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white flex items-center gap-1.5 shadow-md"
                style={{ background: 'linear-gradient(135deg, #10b981, #059669)' }}
              >
                <span>＋</span> Add Member
              </motion.button>
              <motion.button
                type="button"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => useAppStore.getState().setActiveView('admin')}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white flex items-center gap-1.5 shadow-md"
                style={{ background: 'linear-gradient(135deg, #8b5cf6, #06b6d4)' }}
              >
                <span>🛡️</span> Manage Team
              </motion.button>
            </>
          )}
        </div>
      </div>

      {/* Team Filter Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          onClick={() => setActiveTab('all')}
          className="px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5"
          style={{
            background: activeTab === 'all' ? (isDark ? '#8b5cf625' : '#8b5cf615') : isDark ? '#1e1e2d' : '#f4f4f5',
            color: activeTab === 'all' ? '#8b5cf6' : mutedColor,
            border: `1px solid ${activeTab === 'all' ? '#8b5cf6' : 'transparent'}`,
          }}
        >
          <span>All Teams</span>
          <span
            className="text-[10px] px-1.5 py-0.5 rounded-full"
            style={{ background: activeTab === 'all' ? '#8b5cf6' : isDark ? '#2a2a3a' : '#e5e2f0', color: activeTab === 'all' ? '#fff' : mutedColor }}
          >
            {filteredMembers.length}
          </span>
        </motion.button>

        {teams.map((team) => {
          const count = filteredMembers.filter((m) => m.team_id === team.id).length;
          return (
            <motion.button
              type="button"
              key={team.id}
              whileTap={{ scale: 0.96 }}
              onClick={() => setActiveTab(team.id)}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5"
              style={{
                background: activeTab === team.id ? `${team.color}25` : isDark ? '#1e1e2d' : '#f4f4f5',
                color: activeTab === team.id ? team.color : mutedColor,
                border: `1px solid ${activeTab === team.id ? team.color : 'transparent'}`,
              }}
            >
              <span className="w-2 h-2 rounded-full" style={{ background: team.color }} />
              <span>{team.name}</span>
              <span
                className="text-[10px] px-1.5 py-0.5 rounded-full"
                style={{ background: activeTab === team.id ? team.color : isDark ? '#2a2a3a' : '#e5e2f0', color: activeTab === team.id ? '#fff' : mutedColor }}
              >
                {count}
              </span>
            </motion.button>
          );
        })}

        {filteredMembers.some((m) => !m.team_id) && (
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => setActiveTab('unassigned')}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5"
            style={{
              background: activeTab === 'unassigned' ? (isDark ? '#71717a25' : '#71717a15') : isDark ? '#1e1e2d' : '#f4f4f5',
              color: activeTab === 'unassigned' ? '#71717a' : mutedColor,
              border: `1px solid ${activeTab === 'unassigned' ? '#71717a' : 'transparent'}`,
            }}
          >
            <span className="w-2 h-2 rounded-full" style={{ background: '#71717a' }} />
            <span>Unassigned</span>
            <span
              className="text-[10px] px-1.5 py-0.5 rounded-full"
              style={{ background: activeTab === 'unassigned' ? '#71717a' : isDark ? '#2a2a3a' : '#e5e2f0', color: activeTab === 'unassigned' ? '#fff' : mutedColor }}
            >
              {filteredMembers.filter((m) => !m.team_id).length}
            </span>
          </motion.button>
        )}
      </div>

      {/* Member Grids */}
      {activeTab === 'all' ? (
        <div className="space-y-8">
          {teams.map((team) => {
            const membersInTeam = filteredMembers.filter((m) => m.team_id === team.id);
            if (membersInTeam.length === 0) return null;
            return (
              <div key={team.id} className="space-y-3">
                <div className="flex items-center gap-2.5 pb-2 border-b" style={{ borderColor }}>
                  <div className="w-3 h-3 rounded-full" style={{ background: team.color }} />
                  <h2 className="text-sm font-bold tracking-wide uppercase" style={{ color: textColor }}>{team.name}</h2>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full" style={{ background: `${team.color}20`, color: team.color }}>
                    {membersInTeam.length}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {membersInTeam.map((member, idx) => renderMemberCard(member, idx))}
                </div>
              </div>
            );
          })}

          {filteredMembers.some((m) => !m.team_id) && (
            <div className="space-y-3">
              <div className="flex items-center gap-2.5 pb-2 border-b" style={{ borderColor }}>
                <div className="w-3 h-3 rounded-full" style={{ background: '#71717a' }} />
                <h2 className="text-sm font-bold tracking-wide uppercase" style={{ color: textColor }}>Unassigned</h2>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full" style={{ background: '#71717a20', color: '#71717a' }}>
                  {filteredMembers.filter((m) => !m.team_id).length}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {filteredMembers.filter((m) => !m.team_id).map((member, idx) => renderMemberCard(member, idx))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredMembers
            .filter((m) => (activeTab === 'unassigned' ? !m.team_id : m.team_id === activeTab))
            .map((member, idx) => renderMemberCard(member, idx))}
        </div>
      )}

      {/* Interactive Member Profile & Quick Actions Modal */}
      <AnimatePresence>
        {selectedMember && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm"
            onClick={() => setSelectedMember(null)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="member-detail-title"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-2xl p-6 shadow-2xl border max-h-[90vh] overflow-y-auto space-y-5"
              style={{ background: isDark ? '#12121a' : '#ffffff', borderColor }}
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div
                    className="w-16 h-16 rounded-2xl flex items-center justify-center text-2xl font-bold text-white shadow-md"
                    style={{ background: `linear-gradient(135deg, ${getTeamColor(selectedMember.team_id)}, #06b6d4)` }}
                  >
                    {selectedMember.full_name?.charAt(0)?.toUpperCase() || '?'}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 id="member-detail-title" className="text-lg font-bold" style={{ color: textColor }}>
                        {selectedMember.full_name}
                      </h2>
                      <span className="text-[10px] px-2 py-0.5 rounded-full uppercase font-bold bg-purple-500/15 text-purple-500">
                        {selectedMember.role}
                      </span>
                    </div>
                    <p className="text-xs mt-0.5" style={{ color: mutedColor }}>
                      {selectedMember.designation || getTeamName(selectedMember.team_id)}
                      {selectedMember.department ? ` · ${selectedMember.department}` : ''}
                      {selectedMember.shift ? ` · ${selectedMember.shift}` : ''}
                    </p>
                    <p className="text-xs mt-1" style={{ color: mutedColor }}>
                      {selectedMember.phone ? `📱 ${selectedMember.phone}` : 'No phone'}
                      {selectedMember.email ? ` · 📧 ${selectedMember.email}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedMember(null)}
                  className="w-8 h-8 rounded-xl flex items-center justify-center text-sm hover:bg-purple-500/10"
                  style={{ color: mutedColor }}
                >
                  ✕
                </button>
              </div>

              {/* Action Buttons Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5" data-testid="member-actions-grid">
                <button
                  type="button"
                  disabled={openingChat}
                  onClick={() => handleMessageMember(selectedMember)}
                  data-testid="member-action-chat"
                  className="btn-primary py-2.5 px-3 text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <span>💬</span>
                  <span>{openingChat ? 'Opening...' : 'Message'}</span>
                </button>

                {selectedMember.phone ? (
                  <a
                    href={`tel:${selectedMember.phone}`}
                    data-testid="member-action-call"
                    className="py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25 border border-emerald-500/25"
                  >
                    <span>📞</span>
                    <span>Call</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="py-2.5 px-3 rounded-xl text-xs font-semibold opacity-40 border"
                    style={{ borderColor, color: mutedColor }}
                  >
                    📞 No Number
                  </button>
                )}

                {selectedMember.phone && (
                  <a
                    href={`https://wa.me/91${cleanPhoneNumber(selectedMember.phone)}`}
                    target="_blank"
                    rel="noreferrer"
                    data-testid="member-action-whatsapp"
                    className="py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 bg-green-500/15 text-green-500 hover:bg-green-500/25 border border-green-500/25"
                  >
                    <span>💚</span>
                    <span>WhatsApp</span>
                  </a>
                )}

                {selectedMember.phone && (
                  <button
                    type="button"
                    onClick={() => handleCopyPhone(selectedMember.phone!)}
                    data-testid="member-action-copy"
                    className="py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border hover:bg-purple-500/10"
                    style={{ borderColor, color: textColor }}
                  >
                    <span>📋</span>
                    <span>{copiedPhone ? 'Copied!' : 'Copy Phone'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setTaskPrefillMemberId(selectedMember.id);
                    setSelectedMember(null);
                    setSelectedTaskId('new');
                  }}
                  data-testid="member-action-assign"
                  className="py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border hover:bg-purple-500/10"
                  style={{ borderColor, color: '#a855f7' }}
                >
                  <span>➕</span>
                  <span>Assign Task</span>
                </button>

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setTaskPrefillMemberId(selectedMember.id);
                      setSelectedMember(null);
                      setActiveView('tasks');
                    }}
                    data-testid="member-action-tasks"
                    className="py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border hover:bg-purple-500/10"
                    style={{ borderColor, color: textColor }}
                  >
                    <span>📋</span>
                    <span>View Tasks</span>
                  </button>
                )}
              </div>

              {/* Member Task Stats & Recent Tasks */}
              <div className="space-y-3 pt-2 border-t" style={{ borderColor }}>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2.5 rounded-xl" style={{ background: isDark ? '#1a1a25' : '#f5f3ff' }}>
                    <p className="text-base font-bold" style={{ color: '#8b5cf6' }}>
                      {selectedMemberTasks.filter((t) => t.status !== 'done').length}
                    </p>
                    <p className="text-[10px]" style={{ color: mutedColor }}>Pending</p>
                  </div>
                  <div className="p-2.5 rounded-xl" style={{ background: isDark ? '#1a1a25' : '#f5f3ff' }}>
                    <p className="text-base font-bold" style={{ color: '#f43f5e' }}>
                      {selectedMemberTasks.filter((t) => t.due_date && t.due_date < todayStr && t.status !== 'done').length}
                    </p>
                    <p className="text-[10px]" style={{ color: mutedColor }}>Overdue</p>
                  </div>
                  <div className="p-2.5 rounded-xl" style={{ background: isDark ? '#1a1a25' : '#f5f3ff' }}>
                    <p className="text-base font-bold" style={{ color: '#10b981' }}>
                      {selectedMemberTasks.filter((t) => t.status === 'done').length}
                    </p>
                    <p className="text-[10px]" style={{ color: mutedColor }}>Completed</p>
                  </div>
                </div>

                <div>
                  <p className="text-xs font-bold uppercase tracking-wider mb-2" style={{ color: mutedColor }}>
                    Recent Tasks ({selectedMemberTasks.length})
                  </p>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {selectedMemberTasks.slice(0, 6).map((t) => (
                      <button
                        type="button"
                        key={t.id}
                        onClick={() => {
                          setSelectedMember(null);
                          setSelectedTaskId(t.id);
                        }}
                        className="w-full text-left flex items-center justify-between gap-2 px-3 py-2 rounded-xl border hover:border-purple-500/40"
                        style={{ background: isDark ? '#1a1a25' : '#f8f7ff', borderColor }}
                      >
                        <span className={`text-xs truncate ${t.status === 'done' ? 'line-through opacity-60' : ''}`} style={{ color: textColor }}>
                          {t.title}
                        </span>
                        <span className={`badge badge-${t.priority}`}>{t.priority}</span>
                      </button>
                    ))}
                    {selectedMemberTasks.length === 0 && (
                      <p className="text-xs text-center py-3" style={{ color: mutedColor }}>No tasks assigned yet.</p>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Create Member Modal */}
      <AnimatePresence>
        {showCreateModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            style={{ background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(8px)' }}
            onClick={() => setShowCreateModal(false)}
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl p-6 space-y-5 shadow-2xl"
              style={{ background: isDark ? '#1a1a2e' : '#fff', border: `1px solid ${borderColor}`, color: textColor }}
            >
              <div className="flex justify-between items-center">
                <h2 className="text-lg font-bold">➕ Add Team Member</h2>
                <button type="button" onClick={() => setShowCreateModal(false)} className="text-gray-400 hover:text-gray-600">✕</button>
              </div>

              <form onSubmit={handleCreateMember} className="space-y-4">
                <div>
                  <label className="text-[11px] font-medium block mb-1.5" style={{ color: mutedColor }}>Full Name *</label>
                  <input
                    type="text"
                    value={newMemberForm.full_name}
                    onChange={(e) => setNewMemberForm({ ...newMemberForm, full_name: e.target.value })}
                    placeholder="Enter full name"
                    required
                    className="w-full px-4 py-2.5 rounded-xl text-sm outline-none"
                    style={{ background: isDark ? '#12121a' : '#f5f3ff', color: textColor, border: `1px solid ${borderColor}` }}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium block mb-1.5" style={{ color: mutedColor }}>Phone Number (Login ID) *</label>
                  <input
                    type="tel"
                    value={newMemberForm.phone}
                    onChange={(e) => setNewMemberForm({ ...newMemberForm, phone: e.target.value })}
                    placeholder="e.g. 9876543210"
                    required
                    className="w-full px-4 py-2.5 rounded-xl text-sm outline-none"
                    style={{ background: isDark ? '#12121a' : '#f5f3ff', color: textColor, border: `1px solid ${borderColor}` }}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-medium block mb-1.5" style={{ color: mutedColor }}>Role</label>
                    <select
                      value={newMemberForm.role}
                      onChange={(e) => setNewMemberForm({ ...newMemberForm, role: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-xl text-sm outline-none"
                      style={{ background: isDark ? '#12121a' : '#f5f3ff', color: textColor, border: `1px solid ${borderColor}` }}
                    >
                      <option value="member">Member</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-medium block mb-1.5" style={{ color: mutedColor }}>Team</label>
                    <select
                      value={newMemberForm.team_id}
                      onChange={(e) => setNewMemberForm({ ...newMemberForm, team_id: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-xl text-sm outline-none"
                      style={{ background: isDark ? '#12121a' : '#f5f3ff', color: textColor, border: `1px solid ${borderColor}` }}
                    >
                      <option value="">Unassigned</option>
                      {teams.map((t) => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="flex gap-3 pt-3">
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    className="flex-1 py-2.5 rounded-xl text-sm font-medium"
                    style={{ background: isDark ? '#2a2a3a' : '#e5e2f0', color: mutedColor }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={loading || !newMemberForm.full_name.trim() || !newMemberForm.phone.trim()}
                    className="flex-1 py-2.5 rounded-xl text-sm font-semibold text-white disabled:opacity-50"
                    style={{ background: 'linear-gradient(135deg, #10b981, #059669)' }}
                  >
                    {loading ? 'Creating...' : 'Add Member'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
