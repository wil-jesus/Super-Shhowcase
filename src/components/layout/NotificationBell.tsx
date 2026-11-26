"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { markNotificationRead, useNotifications, type NotificationItem } from "@/lib/hooks/use-notifications";
import { useSession } from "@/lib/use-session";
import { Badge } from "@/components/ui/Badge";

export function NotificationBell() {
  const router = useRouter();
  const { session } = useSession();
  const { notifications, unreadCount, isLoading, mutate } = useNotifications();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClick(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const handleRead = async (notification: NotificationItem) => {
    if (!notification.read) {
      try {
        await markNotificationRead(notification.id);
        await mutate();
      } catch (error) {
        console.error(error);
      }
    }

    if (session?.user.role === "ADMIN" && notification.type.startsWith("FEE_")) {
      setOpen(false);
      router.push("/admin/fees");
      return;
    }

    if (!notification.bookingId) {
      return;
    }
    const base = session?.user.role === "MUSICIAN" ? "/dashboard/musician/bookings" : "/dashboard/client/bookings";
    setOpen(false);
    router.push(`${base}/${notification.bookingId}`);
  };

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((currentOpen) => !currentOpen)}
        className="relative cursor-pointer rounded-lg p-2 text-gray-600 hover:bg-gray-100 hover:text-brand-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
        aria-label="Notificações"
        aria-expanded={open}
        aria-haspopup="true"
      >
        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 00-12 0v3.2a2 2 0 01-.6 1.4L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
          />
        </svg>
        {unreadCount > 0 && (
          <Badge
            color="gray"
            className="absolute right-0.5 top-0.5 h-4 min-w-4 justify-center bg-red-500 px-1 text-[10px] font-bold !text-accent-foreground"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </Badge>
        )}
      </button>

      {open && (
        <div
          className="absolute right-0 z-50 mt-2 max-h-96 w-80 overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg"
          role="menu"
          aria-label="Lista de notificações"
        >
          {isLoading ? (
            <div className="p-6 text-center text-sm text-gray-400">Carregando...</div>
          ) : notifications.length === 0 ? (
            <div className="p-6 text-center text-sm text-gray-400">Sem notificações</div>
          ) : (
            notifications.slice(0, 10).map((notification) => (
              <button
                type="button"
                key={notification.id}
                onClick={() => handleRead(notification)}
                className={`w-full cursor-pointer border-b border-gray-50 p-3 text-left hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-brand-500 ${
                  !notification.read ? "bg-brand-50" : ""
                }`}
                role="menuitem"
              >
                <p className="text-sm font-medium text-gray-900">{notification.title}</p>
                <p className="mt-0.5 text-xs text-gray-500">{notification.body}</p>
                <p className="mt-1 text-[10px] text-gray-400">
                  {new Date(notification.createdAt).toLocaleString("pt-BR")}
                </p>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}