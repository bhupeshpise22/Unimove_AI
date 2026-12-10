import { Bell, Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  listNotifications,
  markNotificationRead,
} from '../../core/api/unimoveApi';
import { EmptyStateView } from '../../core/components/StateViews';
import { UnimoveCard } from '../../core/components/UnimoveCard';
import type { NotificationItem } from '../../core/models/domain';
import { useAppState } from '../../core/state/AppStateContext';

export function NotificationsPage() {
  const { token } = useAppState();
  const [items, setItems] = useState<NotificationItem[]>([]);

  useEffect(() => {
    listNotifications(token)
      .then(({ notifications }) => setItems(notifications))
      .catch(() => {});
  }, [token]);

  const handleMarkRead = async (id: string) => {
    await markNotificationRead(id);
    setItems((prev) =>
      prev.map((n) => (n.notification_id === id ? { ...n, is_read: true } : n)),
    );
  };

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Notifications</h1>

      {items.length === 0 ? (
        <EmptyStateView
          title="No alerts right now"
          subtitle="Departure reminders and service disruption notices appear here."
        />
      ) : (
        items.map((n) => (
          <UnimoveCard key={n.notification_id} className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell
                  className={`h-4 w-4 ${
                    n.is_read ? 'text-slate-400' : 'text-[#2563EB]'
                  }`}
                />
                <span className="text-sm font-bold">{n.title}</span>
              </div>
              {!n.is_read && (
                <button
                  type="button"
                  onClick={() => handleMarkRead(n.notification_id)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#10B981]"
                >
                  <Check className="h-3.5 w-3.5" />
                  Read
                </button>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {n.body}
            </p>
          </UnimoveCard>
        ))
      )}
    </div>
  );
}
