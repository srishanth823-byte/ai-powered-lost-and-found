import React, { useState } from 'react';
import { Bell, CheckCheck, ArrowRight, AlertCircle } from 'lucide-react';
import type { AppNotification } from '../types';
import { markNotificationRead } from '../lib/firestoreService';

interface NotificationsPageProps {
  notifications: AppNotification[];
  onRefresh: () => Promise<void>;
  onOpenNotification: (notif: AppNotification) => void;
}

export function NotificationsPage({
  notifications,
  onRefresh,
  onOpenNotification,
}: NotificationsPageProps) {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const visible = notifications.filter((n) => (filter === 'unread' ? !n.isRead : true));
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const handleMarkRead = async (notif: AppNotification) => {
    setError('');
    try {
      if (!notif.isRead) {
        await markNotificationRead(notif.id);
        await onRefresh();
      }
      onOpenNotification(notif);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update notification.');
    }
  };

  const handleMarkAllRead = async () => {
    setBusy(true);
    setError('');
    try {
      const unread = notifications.filter((n) => !n.isRead);
      await Promise.all(unread.map((n) => markNotificationRead(n.id)));
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not mark notifications as read.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-7">
      {error && (
        <div className="p-4 rounded-2xl bg-[#FFF2F2] dark:bg-[#FF453A]/15 text-xs text-[#B91C1C] dark:text-[#FF6961] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-[-0.018em] text-[#1D1D1F] dark:text-[#F5F5F7]">
            Notifications
          </h1>
          <p className="text-sm text-[#86868B] dark:text-[#A1A1A6] mt-1">
            Real-time alerts for AI matches, claim updates, and relay messages.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="inline-flex items-center p-1 bg-[#F5F5F7] dark:bg-[#1C1C1F] rounded-xl">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-[10px] transition-all cursor-pointer ${
                filter === 'all'
                  ? 'bg-white dark:bg-[#2C2C2E] text-[#1D1D1F] dark:text-[#F5F5F7] shadow-sm'
                  : 'text-[#86868B] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
              }`}
            >
              All ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-[10px] transition-all cursor-pointer ${
                filter === 'unread'
                  ? 'bg-white dark:bg-[#2C2C2E] text-[#1D1D1F] dark:text-[#F5F5F7] shadow-sm'
                  : 'text-[#86868B] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
              }`}
            >
              Unread ({unreadCount})
            </button>
          </div>

          {unreadCount > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={handleMarkAllRead}
              className="apple-btn apple-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] bg-[#F5F5F7] dark:bg-[#1C1C1F] hover:bg-[#EBEBF0] dark:hover:bg-[#2C2C2E] rounded-full whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <CheckCheck className="w-3.5 h-3.5 btn-icon" />
              Mark All Read
            </button>
          )}
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="apple-card rounded-[26px] p-14 text-center">
          <Bell className="w-8 h-8 text-[#86868B] dark:text-[#A1A1A6] mx-auto mb-3" />
          <p className="text-base font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] mb-1">All caught up</p>
          <p className="text-sm text-[#86868B] dark:text-[#A1A1A6]">
            Potential AI match alerts and recovery updates will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((notif) => (
            <div
              key={notif.id}
              className={`apple-card-hover rounded-[20px] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                notif.isRead
                  ? 'apple-card'
                  : 'bg-[#F4F9FF] dark:bg-[#0A84FF]/12 border border-[#0071E3]/20 dark:border-[#0A84FF]/30 shadow-(--apple-shadow-rest)'
              }`}
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-[#0071E3] dark:text-[#0A84FF] capitalize">
                    {notif.type.replace('_', ' ')}
                  </span>
                  {!notif.isRead && (
                    <>
                      <span aria-hidden="true" className="text-[#86868B] dark:text-[#A1A1A6]">
                        ·
                      </span>
                      <span className="font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">Unread</span>
                    </>
                  )}
                </div>
                <p className="text-[15px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">{notif.title}</p>
                <p className="text-xs text-[#86868B] dark:text-[#A1A1A6] leading-relaxed max-w-2xl">
                  {notif.message}
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleMarkRead(notif)}
                className="apple-btn apple-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] bg-[#F5F5F7] dark:bg-[#1C1C1F] hover:bg-[#EBEBF0] dark:hover:bg-[#2C2C2E] rounded-full whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open
                <ArrowRight className="w-3.5 h-3.5 btn-arrow" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
