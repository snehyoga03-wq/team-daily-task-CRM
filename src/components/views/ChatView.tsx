'use client';

import { useAppStore } from '@/lib/store';
import { useAuthStore } from '@/lib/auth';
import { motion } from 'framer-motion';
import { useState, useEffect, useRef } from 'react';
import * as dataService from '@/lib/dataService';
import NewDMModal from '../modals/NewDMModal';
import CreateGroupModal from '../modals/CreateGroupModal';

interface ParsedAttachment {
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
}

function parseAttachment(raw: string): ParsedAttachment {
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.dataUrl) {
      return {
        name: parsed.name || 'Attachment',
        mimeType: parsed.mimeType || 'application/octet-stream',
        size: Number(parsed.size || 0),
        dataUrl: parsed.dataUrl,
      };
    }
  } catch {
    // Plain URL or filename fallback
  }
  return {
    name: raw.split('/').pop() || 'Attachment',
    mimeType: raw.match(/\.(png|jpe?g|gif|webp)$/i) ? 'image/png' : 'application/octet-stream',
    size: 0,
    dataUrl: raw,
  };
}

function formatFileSize(bytes: number): string {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024; // 2 MB per file for safe DB persistence
const QUICK_REACTIONS = ['👍', '❤️', '🎉', '🙏'];

export default function ChatView() {
  const {
    theme,
    channels,
    setChannels,
    activeChannel,
    setActiveChannel,
    messages,
    setChannelMessages,
    addMessage,
    updateMessageReactions,
    teamMembers,
  } = useAppStore();
  const { currentUser } = useAuthStore();

  const isDark = theme === 'dark';
  const textColor = isDark ? '#e4e4e7' : '#1e1b2e';
  const mutedColor = isDark ? '#71717a' : '#6b6880';
  const borderColor = isDark ? '#2a2a3a' : '#e5e2f0';

  const [newMessage, setNewMessage] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<ParsedAttachment[]>([]);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [showSidebarMobile, setShowSidebarMobile] = useState(false);

  const [isDMModalOpen, setIsDMModalOpen] = useState(false);
  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);

  const currentChannel = channels.find((c) => c.id === activeChannel) || channels[0];
  const currentChannelId = currentChannel?.id || '';
  const channelMessages = messages.filter((m) => m.channel_id === currentChannelId);

  const directChannels = channels.filter((c) => c.type === 'direct');
  const groupChannels = channels.filter((c) => c.type !== 'direct');

  // Ensure channels are synced from Supabase & activeChannel is valid
  useEffect(() => {
    dataService
      .fetchChannels()
      .then((fetched) => {
        if (fetched && fetched.length > 0) {
          setChannels(fetched as any);
          if (!activeChannel || !fetched.some((c) => c.id === activeChannel)) {
            setActiveChannel(fetched[0].id);
          }
        }
      })
      .catch(console.error);
  }, []);

  // Load persisted messages from Supabase whenever active channel changes, + realtime subscription
  useEffect(() => {
    if (!currentChannelId) return;
    let cancelled = false;
    setLoadingMsgs(true);

    dataService
      .fetchMessages(currentChannelId)
      .then((fetched) => {
        if (cancelled) return;
        const enriched = fetched.map((m) => {
          const member = teamMembers.find((tm) => tm.id === m.user_id);
          return {
            ...m,
            userName: m.userName || member?.full_name || 'Team member',
            userAvatar: m.userAvatar || member?.full_name?.charAt(0)?.toUpperCase() || '?',
          };
        });
        setChannelMessages(currentChannelId, enriched as any);
      })
      .catch((err) => {
        console.error('Failed to fetch chat messages:', err);
      })
      .finally(() => {
        if (!cancelled) setLoadingMsgs(false);
      });

    const sub = dataService.subscribeToMessages(currentChannelId, (payload) => {
      const inserted = payload.new;
      if (!inserted) return;
      const member = teamMembers.find((tm) => tm.id === inserted.user_id);
      addMessage({
        ...inserted,
        attachments: Array.isArray(inserted.attachments) ? inserted.attachments : [],
        reactions: inserted.reactions || {},
        status: 'read',
        read_by: {},
        userName: member?.full_name || 'Team member',
        userAvatar: member?.full_name?.charAt(0)?.toUpperCase() || '?',
      });
    });

    return () => {
      cancelled = true;
      sub.unsubscribe();
    };
  }, [currentChannelId, teamMembers.length]);

  useEffect(() => {
    const el = messagesContainerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [channelMessages.length, currentChannelId]);

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    setAttachError(null);
    if (files.length === 0) return;

    const loaded: ParsedAttachment[] = [];
    for (const file of files) {
      if (file.size > MAX_ATTACHMENT_BYTES) {
        setAttachError(`"${file.name}" exceeds the 2 MB attachment limit.`);
        continue;
      }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsDataURL(file);
      });
      loaded.push({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        size: file.size,
        dataUrl,
      });
    }

    if (loaded.length > 0) {
      setPendingAttachments((prev) => [...prev, ...loaded]);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const sendMsg = async () => {
    if ((!newMessage.trim() && pendingAttachments.length === 0) || !currentUser || !currentChannelId || sending) return;
    setSending(true);
    setAttachError(null);

    const contentText = newMessage.trim() || (pendingAttachments.length === 1 ? `📎 ${pendingAttachments[0].name}` : `📎 ${pendingAttachments.length} attachments`);
    const encodedAttachments = pendingAttachments.map((att) => JSON.stringify(att));

    try {
      const saved = await dataService.sendMessage({
        channel_id: currentChannelId,
        user_id: currentUser.id,
        content: contentText,
        attachments: encodedAttachments,
        reply_to: null,
      });

      addMessage({
        ...saved,
        userName: saved.userName || currentUser.full_name,
        userAvatar: saved.userAvatar || currentUser.full_name?.charAt(0)?.toUpperCase() || '?',
      } as any);

      setNewMessage('');
      setPendingAttachments([]);
    } catch (err: any) {
      console.error('Failed to send message:', err);
      setAttachError(err?.message || 'Failed to send message. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const handleToggleReaction = async (msg: any, emoji: string) => {
    if (!currentUser) return;
    const currentReactions: Record<string, string[]> = { ...(msg.reactions || {}) };
    const usersForEmoji = currentReactions[emoji] || [];
    const nextUsers = usersForEmoji.includes(currentUser.id)
      ? usersForEmoji.filter((id) => id !== currentUser.id)
      : [...usersForEmoji, currentUser.id];

    if (nextUsers.length === 0) {
      delete currentReactions[emoji];
    } else {
      currentReactions[emoji] = nextUsers;
    }

    updateMessageReactions(msg.id, currentReactions);
    try {
      await dataService.updateMessageReactions(msg.id, currentReactions);
    } catch (err) {
      console.error('Failed to update reaction:', err);
    }
  };

  const getChannelName = (ch: any) => {
    if (!ch) return 'Select a channel';
    if (ch.type !== 'direct') return ch.name;
    const otherUserId = ch.members?.find((id: string) => id !== currentUser?.id) || currentUser?.id;
    const otherUser = teamMembers.find((m) => m.id === otherUserId);
    return otherUser ? otherUser.full_name : 'Direct Message';
  };

  const getChannelAvatar = (ch: any) => {
    if (!ch) return '#';
    if (ch.type !== 'direct') return ch.type === 'private' ? '🔒' : '#';
    const otherUserId = ch.members?.find((id: string) => id !== currentUser?.id) || currentUser?.id;
    const otherUser = teamMembers.find((m) => m.id === otherUserId);
    return otherUser ? otherUser.full_name?.charAt(0)?.toUpperCase() : '?';
  };

  const isChannelOnline = (ch: any) => {
    if (!ch || ch.type !== 'direct') return false;
    const otherUserId = ch.members?.find((id: string) => id !== currentUser?.id);
    const otherUser = teamMembers.find((m) => m.id === otherUserId);
    return otherUser?.is_online || false;
  };

  return (
    <>
      <div className="flex h-[calc(100dvh-180px)] lg:h-[calc(100dvh-115px)] rounded-2xl overflow-hidden relative" style={{ border: `1px solid ${borderColor}` }}>
        {/* Channels Sidebar */}
        <div
          className={`${showSidebarMobile ? 'flex absolute inset-y-0 left-0 z-20 w-72 shadow-2xl' : 'hidden'} md:flex md:w-72 flex-shrink-0 border-r flex-col`}
          style={{
            background: isDark ? 'rgba(12,12,18,0.98)' : 'rgba(248,247,255,0.98)',
            borderColor,
          }}
        >
          <div className="p-4 border-b flex items-center justify-between" style={{ borderColor }}>
            <h2 className="text-base font-bold" style={{ color: textColor }}>💬 Team Chats</h2>
            <button
              type="button"
              onClick={() => setShowSidebarMobile(false)}
              className="md:hidden text-xs px-2 py-1 rounded-lg"
              style={{ color: mutedColor }}
            >
              ✕
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-6">
            {/* Direct Messages */}
            <div>
              <div className="flex items-center justify-between mb-2 px-1">
                <h3 className="text-[11px] font-bold uppercase tracking-wider" style={{ color: mutedColor }}>Direct Messages</h3>
                <button
                  type="button"
                  onClick={() => setIsDMModalOpen(true)}
                  data-testid="chat-new-dm-btn"
                  title="Start Direct Message"
                  className="w-6 h-6 rounded-lg flex items-center justify-center hover:bg-purple-500/20 text-purple-500 transition-colors font-bold"
                >
                  +
                </button>
              </div>
              <div className="space-y-1">
                {directChannels.map((ch) => (
                  <motion.button
                    type="button"
                    key={ch.id}
                    whileHover={{ x: 2 }}
                    onClick={() => {
                      setActiveChannel(ch.id);
                      setShowSidebarMobile(false);
                    }}
                    className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left transition-all"
                    style={{
                      background: currentChannelId === ch.id ? (isDark ? 'rgba(139,92,246,0.16)' : 'rgba(139,92,246,0.1)') : 'transparent',
                    }}
                  >
                    <div className="relative flex-shrink-0">
                      <div className="w-8 h-8 rounded-full bg-purple-500 flex items-center justify-center text-white text-xs font-bold">
                        {getChannelAvatar(ch)}
                      </div>
                      {isChannelOnline(ch) && (
                        <div className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-green-500 rounded-full border-2" style={{ borderColor: isDark ? '#1a1a24' : '#f8f7ff' }} />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate" style={{ color: currentChannelId === ch.id ? '#a855f7' : textColor }}>
                        {getChannelName(ch)}
                      </p>
                    </div>
                  </motion.button>
                ))}
                {directChannels.length === 0 && <p className="text-xs px-2" style={{ color: mutedColor }}>No direct messages yet.</p>}
              </div>
            </div>

            {/* Groups */}
            <div>
              <div className="flex items-center justify-between mb-2 px-1">
                <h3 className="text-[11px] font-bold uppercase tracking-wider" style={{ color: mutedColor }}>Channels &amp; Groups</h3>
                <button
                  type="button"
                  onClick={() => setIsGroupModalOpen(true)}
                  data-testid="chat-new-group-btn"
                  title="Create Group Channel"
                  className="w-6 h-6 rounded-lg flex items-center justify-center hover:bg-purple-500/20 text-purple-500 transition-colors font-bold"
                >
                  +
                </button>
              </div>
              <div className="space-y-1">
                {groupChannels.map((ch) => (
                  <motion.button
                    type="button"
                    key={ch.id}
                    whileHover={{ x: 2 }}
                    onClick={() => {
                      setActiveChannel(ch.id);
                      setShowSidebarMobile(false);
                    }}
                    className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left transition-all"
                    style={{
                      background: currentChannelId === ch.id ? (isDark ? 'rgba(139,92,246,0.16)' : 'rgba(139,92,246,0.1)') : 'transparent',
                    }}
                  >
                    <div className="w-8 h-8 rounded-xl bg-indigo-500/20 flex items-center justify-center text-indigo-500 text-sm font-bold flex-shrink-0">
                      {getChannelAvatar(ch)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate" style={{ color: currentChannelId === ch.id ? '#a855f7' : textColor }}>
                        {getChannelName(ch)}
                      </p>
                      {ch.description && <p className="text-[10px] truncate" style={{ color: mutedColor }}>{ch.description}</p>}
                    </div>
                  </motion.button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Chat Area */}
        <div className="flex-1 flex flex-col min-w-0" style={{ background: isDark ? 'rgba(18,18,26,0.35)' : 'rgba(255,255,255,0.45)' }}>
          {/* Chat Header */}
          <div className="px-4 sm:px-6 py-3.5 border-b flex items-center justify-between gap-3" style={{ background: isDark ? 'rgba(10,10,15,0.85)' : 'rgba(255,255,255,0.85)', borderColor }}>
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setShowSidebarMobile(true)}
                className="md:hidden w-8 h-8 rounded-lg flex items-center justify-center border text-sm"
                style={{ borderColor, color: textColor }}
                aria-label="Show channels"
              >
                ☰
              </button>
              <div className="w-9 h-9 rounded-full bg-purple-500 flex items-center justify-center text-white text-sm font-bold flex-shrink-0">
                {getChannelAvatar(currentChannel)}
              </div>
              <div className="min-w-0">
                <p className="text-sm sm:text-base font-bold truncate" style={{ color: textColor }}>{getChannelName(currentChannel)}</p>
                <p className="text-[11px]" style={{ color: mutedColor }}>
                  {currentChannel?.type !== 'direct'
                    ? `${currentChannel?.members?.length ? `${currentChannel.members.length} members` : 'Public workspace channel'}`
                    : isChannelOnline(currentChannel)
                    ? 'Online'
                    : 'Direct message'}
                </p>
              </div>
            </div>
          </div>

          {/* Messages */}
          <div ref={messagesContainerRef} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
            {loadingMsgs && channelMessages.length === 0 && (
              <div className="text-center py-8 text-xs" style={{ color: mutedColor }}>Loading conversation...</div>
            )}

            {!loadingMsgs && channelMessages.length === 0 && (
              <div className="text-center py-12">
                <p className="text-2xl mb-2">💬</p>
                <p className="text-sm font-medium" style={{ color: textColor }}>No messages here yet</p>
                <p className="text-xs mt-1" style={{ color: mutedColor }}>Send a message or attach a file to start the conversation.</p>
              </div>
            )}

            {channelMessages.map((msg, idx) => {
              const isMe = msg.user_id === currentUser?.id;
              const showAvatar = !isMe && (idx === 0 || channelMessages[idx - 1].user_id !== msg.user_id);
              const senderMember = teamMembers.find((m) => m.id === msg.user_id);
              const senderName = msg.userName || senderMember?.full_name || 'Team member';
              const senderInitial = msg.userAvatar || senderName.charAt(0).toUpperCase();

              return (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={`flex items-end gap-2 group ${isMe ? 'flex-row-reverse' : ''}`}
                >
                  {!isMe && (
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs flex-shrink-0 text-white font-bold ${showAvatar ? 'bg-purple-500' : 'bg-transparent'}`}>
                      {showAvatar ? senderInitial : ''}
                    </div>
                  )}

                  <div className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} max-w-[78%]`}>
                    {!isMe && showAvatar && (
                      <span className="text-[11px] mb-1 ml-1 font-medium" style={{ color: mutedColor }}>{senderName}</span>
                    )}

                    <div
                      className={`px-4 py-2.5 rounded-2xl relative ${isMe ? 'bg-purple-600 text-white rounded-br-sm' : 'rounded-bl-sm'}`}
                      style={!isMe ? { background: isDark ? '#2a2a3a' : '#ffffff', color: textColor, border: `1px solid ${borderColor}` } : {}}
                    >
                      {msg.content && <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">{msg.content}</p>}

                      {/* Attachments */}
                      {msg.attachments && msg.attachments.length > 0 && (
                        <div className="mt-2 space-y-2">
                          {msg.attachments.map((rawAtt, aIdx) => {
                            const att = parseAttachment(rawAtt);
                            const isImage = att.mimeType.startsWith('image/');
                            if (isImage) {
                              return (
                                <a
                                  key={aIdx}
                                  href={att.dataUrl}
                                  download={att.name}
                                  className="block rounded-xl overflow-hidden border border-white/20 max-w-[260px]"
                                  title={`Download ${att.name}`}
                                >
                                  <img src={att.dataUrl} alt={att.name} className="max-h-52 w-auto object-cover" />
                                  <div className="px-2 py-1 text-[10px] bg-black/30 text-white truncate">
                                    🖼️ {att.name} {att.size ? `(${formatFileSize(att.size)})` : ''}
                                  </div>
                                </a>
                              );
                            }
                            return (
                              <a
                                key={aIdx}
                                href={att.dataUrl}
                                download={att.name}
                                className="flex items-center gap-2 px-3 py-2 rounded-xl border text-xs transition-opacity hover:opacity-90"
                                style={{
                                  background: isMe ? 'rgba(255,255,255,0.14)' : isDark ? '#1a1a25' : '#f3f0ff',
                                  borderColor: isMe ? 'rgba(255,255,255,0.2)' : borderColor,
                                }}
                              >
                                <span>📄</span>
                                <span className="truncate max-w-[180px] font-medium">{att.name}</span>
                                {att.size > 0 && <span className="text-[10px] opacity-75">({formatFileSize(att.size)})</span>}
                                <span className="ml-auto text-[10px] underline">Download</span>
                              </a>
                            );
                          })}
                        </div>
                      )}

                      <div className={`flex items-center gap-1 mt-1 justify-end ${isMe ? 'text-purple-200' : 'text-gray-400'}`}>
                        <span className="text-[10px]">
                          {new Date(msg.created_at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    </div>

                    {/* Quick Reaction picker on hover + existing reactions */}
                    <div className={`flex flex-wrap items-center gap-1 mt-1 ${isMe ? 'justify-end' : 'justify-start'}`}>
                      {Object.entries(msg.reactions || {}).map(([emoji, users]) => (
                        <button
                          type="button"
                          key={emoji}
                          onClick={() => handleToggleReaction(msg, emoji)}
                          className="text-[11px] px-2 py-0.5 rounded-full border cursor-pointer"
                          style={{
                            background: isDark ? '#1e1e2d' : '#f8f7ff',
                            borderColor: users.includes(currentUser?.id || '') ? '#8b5cf6' : borderColor,
                            color: textColor,
                          }}
                        >
                          {emoji} {users.length}
                        </button>
                      ))}
                      <div className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5">
                        {QUICK_REACTIONS.map((emoji) => (
                          <button
                            type="button"
                            key={emoji}
                            onClick={() => handleToggleReaction(msg, emoji)}
                            className="text-xs px-1 py-0.5 rounded hover:bg-purple-500/15"
                            title={`React ${emoji}`}
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>

          {/* Pending Attachments Preview + Input */}
          <div className="p-3 sm:p-4 border-t space-y-2" style={{ borderColor }}>
            {attachError && (
              <div role="alert" className="text-xs px-3 py-2 rounded-xl bg-rose-500/10 text-rose-500 border border-rose-500/20">
                ⚠️ {attachError}
              </div>
            )}

            {pendingAttachments.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {pendingAttachments.map((att, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs border"
                    style={{ background: isDark ? '#1e1e2d' : '#f5f3ff', borderColor, color: textColor }}
                  >
                    <span>{att.mimeType.startsWith('image/') ? '🖼️' : '📄'}</span>
                    <span className="truncate max-w-[160px] font-medium">{att.name}</span>
                    <span className="text-[10px]" style={{ color: mutedColor }}>{formatFileSize(att.size)}</span>
                    <button
                      type="button"
                      onClick={() => setPendingAttachments((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-rose-500 hover:underline ml-1"
                      aria-label={`Remove ${att.name}`}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div
              className="flex items-center gap-2 p-2 rounded-2xl"
              style={{ background: isDark ? '#1e1e2d' : '#ffffff', border: `1px solid ${borderColor}` }}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                onChange={handleFilePick}
                className="hidden"
                data-testid="chat-file-input"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                data-testid="chat-attach-btn"
                title="Attach file or image (max 2 MB)"
                aria-label="Attach file"
                className="p-2 rounded-xl text-gray-400 hover:text-purple-500 hover:bg-purple-500/10 transition-colors"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"></path>
                </svg>
              </button>

              <input
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    sendMsg();
                  }
                }}
                data-testid="chat-message-input"
                placeholder={`Message ${getChannelName(currentChannel)}...`}
                className="flex-1 bg-transparent border-none focus:outline-none text-sm"
                style={{ color: textColor }}
              />

              <motion.button
                type="button"
                whileHover={{ scale: 1.04 }}
                whileTap={{ scale: 0.96 }}
                onClick={sendMsg}
                data-testid="chat-send-btn"
                disabled={sending || (!newMessage.trim() && pendingAttachments.length === 0)}
                aria-label="Send message"
                className="w-10 h-10 rounded-xl bg-purple-600 text-white flex items-center justify-center shadow-lg hover:bg-purple-700 transition-colors disabled:opacity-40"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="22" y1="2" x2="11" y2="13"></line>
                  <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
                </svg>
              </motion.button>
            </div>
          </div>
        </div>
      </div>

      <NewDMModal isOpen={isDMModalOpen} onClose={() => setIsDMModalOpen(false)} />
      <CreateGroupModal isOpen={isGroupModalOpen} onClose={() => setIsGroupModalOpen(false)} />
    </>
  );
}
