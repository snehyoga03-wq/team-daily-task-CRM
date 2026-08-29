'use client';

import { useState, useEffect } from 'react';
import { useAuthStore } from '@/lib/auth';
import { useAppStore } from '@/lib/store';
import * as dataService from '@/lib/dataService';
import { DbAttendance } from '@/lib/supabase';
import { motion, AnimatePresence } from 'framer-motion';

export default function AttendanceCheckInModal() {
  const { currentUser } = useAuthStore();
  const { theme, dataLoaded, modalOpen, setModalOpen } = useAppStore();
  const isDark = theme === 'dark';

  const [showModal, setShowModal] = useState(false);
  const [checking, setChecking] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState<Date | null>(null);
  const [todayRecord, setTodayRecord] = useState<DbAttendance | null>(null);

  // Keep live time updated
  useEffect(() => {
    setCurrentTime(new Date());
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Check attendance requirements for current logged-in user
  const checkAttendanceStatus = async () => {
    if (!currentUser) {
      setChecking(false);
      setShowModal(false);
      setTodayRecord(null);
      return;
    }

    try {
      setChecking(true);
      setErrorMsg(null);
      const record = await dataService.fetchUserTodayAttendance(currentUser.id);
      setTodayRecord(record);

      console.log('[AttendanceCheckInModal] User today attendance record:', record);

      const nowHours = new Date().getHours();
      const isNotCheckedIn = !record || !record.check_in;
      const isPendingCheckOut = !!record?.check_in && !record?.check_out && nowHours >= 17;

      // Show modal automatically if:
      // 1. User has not checked in today
      // 2. User checked in, has not checked out, and it's past 5:00 PM (17:00)
      // 3. User explicitly clicked the header button (modalOpen === 'attendance')
      if (isNotCheckedIn || isPendingCheckOut || modalOpen === 'attendance') {
        setShowModal(true);
      } else {
        setShowModal(false);
      }
    } catch (err) {
      console.error('[AttendanceCheckInModal] Error checking attendance:', err);
      // On error, show modal to ensure check-in option is available
      setShowModal(true);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (currentUser) {
      checkAttendanceStatus();

      // Listen for window focus to re-check when user opens or switches back to the tab
      const handleFocus = () => {
        checkAttendanceStatus();
      };
      window.addEventListener('focus', handleFocus);
      return () => window.removeEventListener('focus', handleFocus);
    } else {
      setShowModal(false);
      setChecking(false);
      setTodayRecord(null);
    }
  }, [currentUser, currentUser?.id, dataLoaded, modalOpen]);

  const handleCheckIn = async () => {
    if (!currentUser || submitting) return;
    try {
      setSubmitting(true);
      setErrorMsg(null);
      const result = await dataService.checkIn(currentUser.id);
      console.log('[AttendanceCheckInModal] Check-in successful:', result);
      setTodayRecord(result);
      setShowModal(false);
      if (modalOpen === 'attendance') setModalOpen(null);
    } catch (err: any) {
      console.error('[AttendanceCheckInModal] Check-in failed:', err);
      setErrorMsg(err?.message || 'Failed to check in. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckOut = async () => {
    if (!currentUser || submitting) return;
    try {
      setSubmitting(true);
      setErrorMsg(null);
      const result = await dataService.checkOut(currentUser.id);
      console.log('[AttendanceCheckInModal] Check-out successful:', result);
      setTodayRecord(result);
      setShowModal(false);
      if (modalOpen === 'attendance') setModalOpen(null);
    } catch (err: any) {
      console.error('[AttendanceCheckInModal] Check-out failed:', err);
      setErrorMsg(err?.message || 'Failed to check out. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    setShowModal(false);
    if (modalOpen === 'attendance') setModalOpen(null);
  };

  const isExplicitOpen = modalOpen === 'attendance';
  if ((checking || !showModal || !currentUser) && !isExplicitOpen) {
    return null;
  }

  const now = currentTime || new Date();
  const dateStr = now.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const timeStr = now.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const isCheckedIn = !!todayRecord?.check_in;
  const isCheckedOut = !!todayRecord?.check_out;
  const isLate = !isCheckedIn && now.getHours() >= 10;

  const checkInFormatted = todayRecord?.check_in
    ? new Date(todayRecord.check_in).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
    : null;

  const checkOutFormatted = todayRecord?.check_out
    ? new Date(todayRecord.check_out).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md select-none">
        <motion.div
          initial={{ opacity: 0, scale: 0.9, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.9, y: 20 }}
          transition={{ duration: 0.3, ease: 'easeOut' }}
          className="w-full max-w-md p-6 sm:p-8 rounded-3xl shadow-2xl relative border"
          style={{
            background: isDark
              ? 'linear-gradient(135deg, rgba(26,26,38,0.98), rgba(16,16,24,0.98))'
              : 'linear-gradient(135deg, #ffffff, #f8f9ff)',
            borderColor: isDark ? 'rgba(139,92,246,0.3)' : 'rgba(139,92,246,0.2)',
            boxShadow: '0 25px 50px -12px rgba(139, 92, 246, 0.3)',
          }}
        >
          {/* Close / Cross (X) Button */}
          <button
            onClick={handleClose}
            className="absolute top-4 right-4 w-9 h-9 rounded-full flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer z-10 font-bold text-lg"
            aria-label="Close"
            title="Close attendance popup"
          >
            ✕
          </button>

          {/* Header Icon */}
          <div className="w-16 h-16 rounded-2xl mx-auto mb-5 flex items-center justify-center text-3xl shadow-lg bg-gradient-to-tr from-purple-600 to-indigo-500 text-white animate-pulse">
            {isCheckedOut ? '🔵' : isCheckedIn ? '🟢' : '⏰'}
          </div>

          {/* Title & Greeting */}
          <div className="text-center space-y-2 mb-6">
            <h2
              className="text-2xl font-bold tracking-tight"
              style={{ color: isDark ? '#f4f4f5' : '#1e1b2e' }}
            >
              Daily Attendance Check-In / Check-Out
            </h2>
            <p className="text-sm" style={{ color: isDark ? '#a1a1aa' : '#6b6880' }}>
              Welcome,{' '}
              <span className="font-semibold text-purple-600 dark:text-purple-400">
                {currentUser?.full_name}
              </span>
            </p>
          </div>

          {errorMsg && (
            <div className="p-3 mb-4 rounded-xl text-xs font-semibold bg-rose-500/10 text-rose-500 border border-rose-500/20 text-center">
              ⚠️ {errorMsg}
            </div>
          )}

          {/* Time & Date Display Box */}
          <div
            className="p-4 rounded-2xl mb-6 text-center border"
            style={{
              background: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(139,92,246,0.04)',
              borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(139,92,246,0.12)',
            }}
          >
            <p className="text-xs uppercase tracking-wider font-semibold mb-1" style={{ color: isDark ? '#71717a' : '#8e8aa0' }}>
              {dateStr}
            </p>
            <p className="text-3xl font-extrabold font-mono tracking-tight text-purple-600 dark:text-purple-400">
              {timeStr}
            </p>
          </div>

          {/* Attendance Details & Action Button */}
          {!isCheckedIn ? (
            <>
              {/* Status Note for Check In */}
              <div
                className={`p-3.5 rounded-xl text-xs font-medium mb-6 flex items-start gap-2.5 ${
                  isLate
                    ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
                    : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                }`}
              >
                <span className="text-base">{isLate ? '🟠' : '🟢'}</span>
                <div>
                  {isLate ? (
                    <span>
                      Standard start time is 10:00 AM. Checking in now will mark attendance as <strong>Late</strong>.
                    </span>
                  ) : (
                    <span>
                      You are checking in on time today! (Official start: 10:00 AM)
                    </span>
                  )}
                </div>
              </div>

              {/* Check-In Button */}
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={handleCheckIn}
                disabled={submitting}
                className="w-full py-4 px-6 rounded-2xl font-bold text-white shadow-xl flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                style={{
                  background: 'linear-gradient(135deg, #8b5cf6, #6366f1)',
                  boxShadow: '0 10px 25px -5px rgba(139, 92, 246, 0.4)',
                }}
              >
                {submitting ? (
                  <>
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Recording Check-In...</span>
                  </>
                ) : (
                  <>
                    <span>🚀 Check In Now</span>
                  </>
                )}
              </motion.button>
            </>
          ) : !isCheckedOut ? (
            <>
              {/* Status Note for Check Out */}
              <div className="p-3.5 rounded-xl text-xs font-medium mb-6 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex flex-col gap-1">
                <div className="flex items-center gap-2 font-bold text-sm">
                  <span>🟢</span>
                  <span>Checked In Today at {checkInFormatted}</span>
                </div>
                <p className="text-[11px] opacity-90 pl-6">
                  Ready to end your workday? Click below to record your Check-Out time.
                </p>
              </div>

              {/* Check-Out Button */}
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={handleCheckOut}
                disabled={submitting}
                className="w-full py-4 px-6 rounded-2xl font-bold text-white shadow-xl flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                style={{
                  background: 'linear-gradient(135deg, #ef4444, #f43f5e)',
                  boxShadow: '0 10px 25px -5px rgba(239, 68, 68, 0.4)',
                }}
              >
                {submitting ? (
                  <>
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Recording Check-Out...</span>
                  </>
                ) : (
                  <>
                    <span>🚪 Check Out Now</span>
                  </>
                )}
              </motion.button>
            </>
          ) : (
            <>
              {/* Checked Out State */}
              <div className="p-4 rounded-xl text-xs font-medium mb-6 bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 text-center space-y-1">
                <p className="font-bold text-sm">🔵 You are Checked Out for Today</p>
                <p className="text-[11px]">
                  Checked In: <strong>{checkInFormatted}</strong> • Checked Out: <strong>{checkOutFormatted}</strong>
                </p>
              </div>

              <button
                onClick={handleClose}
                className="w-full py-3.5 px-6 rounded-2xl font-bold text-xs border transition-all cursor-pointer"
                style={{
                  borderColor: isDark ? '#2a2a3a' : '#e5e2f0',
                  color: isDark ? '#e4e4e7' : '#1e1b2e',
                }}
              >
                Close Window
              </button>
            </>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

