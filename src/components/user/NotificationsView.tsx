import React from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  markAllNotificationsRead,
  markNotificationRead,
} from '../../lib/firestoreService';
import { t } from '../../lib/i18n';

export function NotificationsView() {
  const { notifications, unreadCount, language } = useAuth();

  return (
    <div className="space-y-4 max-w-3xl">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-900">{t(language, 'notifications')}</h1>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={() => void markAllNotificationsRead(notifications)}
            className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-medium text-emerald-700 hover:bg-slate-50 flex items-center gap-1.5 shadow-2xs"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>{language === 'bn' ? 'সব পঠিত চিহ্নিত করুন' : 'Mark all read'}</span>
          </button>
        )}
      </div>

      {notifications.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2 shadow-2xs">
          <Bell className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm text-slate-500">
            {language === 'bn' ? 'কোনো নতুন নোটিফিকেশন নেই।' : 'You are all caught up.'}
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 shadow-2xs overflow-hidden">
          {notifications.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => !n.read && void markNotificationRead(n.id)}
              className={`w-full text-left p-4 flex items-start justify-between gap-4 transition-colors hover:bg-slate-50 ${
                n.read ? 'opacity-65' : ''
              }`}
            >
              <div className="space-y-1">
                <div className="text-sm font-semibold text-slate-900">
                  {language === 'bn' && n.titleBn ? n.titleBn : n.title}
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {language === 'bn' && n.messageBn ? n.messageBn : n.message}
                </p>
              </div>
              {!n.read && (
                <span className="text-[11px] font-semibold text-emerald-700 shrink-0">
                  {language === 'bn' ? 'নতুন' : 'New'}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
