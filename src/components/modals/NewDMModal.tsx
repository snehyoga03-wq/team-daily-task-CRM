'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAppStore } from '@/lib/store';
import { useAuthStore } from '@/lib/auth';
import * as dataService from '@/lib/dataService';

interface NewDMModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function NewDMModal({ isOpen, onClose }: NewDMModalProps) {
  const { theme, teamMembers, addChannel, setActiveChannel } = useAppStore();
  const { currentUser } = useAuthStore();
  const isDark = theme === 'dark';
  const [loadingId, setLoadingId] = useState<string | null>(null);

  const handleStartDM = async (userId: string) => {
    if (!currentUser || loadingId) return;
    setLoadingId(userId);
    try {
      const ch = await dataService.findOrCreateDirectChannel(userId, currentUser.id);
      addChannel(ch as any);
      setActiveChannel(ch.id);
      onClose();
    } catch (err) {
      console.error('Failed to open direct message:', err);
    } finally {
      setLoadingId(null);
    }
  };

  const availableMembers = teamMembers.filter((m) => m.id !== currentUser?.id);

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.95 }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-md rounded-2xl p-6 shadow-xl"
          style={{
            background: isDark ? '#1e1e2d' : '#ffffff',
            border: `1px solid ${isDark ? '#2a2a3a' : '#e5e2f0'}`,
            color: isDark ? '#e4e4e7' : '#1e1b2e',
          }}
        >
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-xl font-semibold">Start Direct Message</h2>
            <button type="button" onClick={onClose} className="text-gray-500 hover:text-gray-700">✕</button>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-2" style={{ color: isDark ? '#a1a1aa' : '#52525b' }}>
                Select Teammate
              </label>
              <div className="max-h-60 overflow-y-auto space-y-2 pr-2">
                {availableMembers.map((member) => (
                  <button
                    type="button"
                    key={member.id}
                    disabled={loadingId === member.id}
                    onClick={() => handleStartDM(member.id)}
                    className="w-full text-left flex items-center justify-between p-3 rounded-xl cursor-pointer transition-colors hover:bg-purple-500/10"
                    style={{
                      background: isDark ? '#151521' : '#f4f4f5',
                    }}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-purple-500 flex items-center justify-center text-white font-semibold">
                        {member.full_name?.charAt(0) || '?'}
                      </div>
                      <div>
                        <span className="text-sm font-medium block">{member.full_name}</span>
                        <span className="text-xs" style={{ color: isDark ? '#a1a1aa' : '#71717a' }}>
                          {member.designation || member.department || member.role}
                        </span>
                      </div>
                    </div>
                    <span className="text-xs text-purple-500 font-semibold">
                      {loadingId === member.id ? 'Opening...' : 'Message →'}
                    </span>
                  </button>
                ))}
                {availableMembers.length === 0 && (
                  <p className="text-sm text-center py-4" style={{ color: isDark ? '#a1a1aa' : '#52525b' }}>
                    No other team members found.
                  </p>
                )}
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
