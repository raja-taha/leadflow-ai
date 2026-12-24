import { markNotificationReadAction } from "@/app/dashboard/follow-ups/actions";
import type { OrganizationNotification } from "@/types/followup";

export function NotificationList({
  notifications,
}: {
  notifications: OrganizationNotification[];
}) {
  const unread = notifications.filter((item) => !item.read_at);

  return (
    <section className="rounded-2xl border border-[#e4e9ef] bg-white p-5 shadow-[0_10px_30px_rgba(16,32,51,0.04)]">
      <h2 className="text-lg font-semibold text-slate-950">Notifications</h2>
      {notifications.length === 0 ? (
        <p className="mt-3 text-sm text-slate-600">
          No follow-up notifications yet.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-100">
          {notifications.map((notification) => (
            <li className="py-3" key={notification.id}>
              <p className="text-sm font-semibold text-slate-900">
                {notification.title}
                {!notification.read_at ? " · New" : ""}
              </p>
              <p className="mt-1 text-sm text-slate-600">{notification.body}</p>
              {!notification.read_at && (
                <form action={markNotificationReadAction} className="mt-2">
                  <input
                    name="notificationId"
                    type="hidden"
                    value={notification.id}
                  />
                  <button
                    className="text-xs font-semibold text-[#1f4f8a]"
                    type="submit"
                  >
                    Mark read
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
      {unread.length > 0 && (
        <p className="mt-3 text-xs text-slate-500">{unread.length} unread</p>
      )}
    </section>
  );
}
