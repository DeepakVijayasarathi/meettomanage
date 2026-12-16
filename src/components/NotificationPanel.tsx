import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, CheckCheck, AlertTriangle, Info, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { NOTIFICATIONS } from "@/data/notifications";
import type { NotificationItem } from "@/types";
import { cn } from "@/lib/utils";
import { apiEnabled } from "@/lib/api";
import { useSession } from "@/state/session";
import {
  getMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  toNotificationItem,
} from "@/api/notifications";

const ICON_BY_TYPE: Record<NotificationItem["type"], typeof Info> = {
  info: Info,
  success: CheckCheck,
  warning: AlertTriangle,
  danger: XCircle,
};

const COLOR_BY_TYPE: Record<NotificationItem["type"], string> = {
  info: "bg-primary/10 text-primary",
  success: "bg-success/15 text-success",
  warning: "bg-warning/20 text-warning-foreground",
  danger: "bg-destructive/10 text-destructive",
};

export function NotificationPanel() {
  const navigate = useNavigate();
  const { role } = useSession();
  // Demo mode (no API) keeps the mock feed; with the API configured the bell
  // shows the signed-in user's real notifications.
  const [items, setItems] = useState<NotificationItem[]>(apiEnabled() ? [] : NOTIFICATIONS);
  const [unreadCount, setUnreadCount] = useState(
    apiEnabled() ? 0 : NOTIFICATIONS.filter((item) => !item.read).length,
  );
  const [open, setOpen] = useState(false);

  const load = useCallback(() => {
    if (!apiEnabled()) return;
    getMyNotifications()
      .then((feed) => {
        setItems(feed.items.map((n) => toNotificationItem(n, role)));
        // The feed contains only the latest 30 items, while unreadCount covers the
        // user's complete notification history. Counting the loaded items made the
        // badge incorrectly stop at 30 even when many more notifications were unread.
        setUnreadCount(feed.unreadCount);
      })
      .catch(() => {
        /* leave the current list on a transient failure */
      });
  }, [role]);

  useEffect(() => {
    load();
  }, [load]);

  // Unread count on the installed app's icon.
  useEffect(() => {
    const badge = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (!apiEnabled()) return;
    void (unreadCount > 0 ? badge.setAppBadge?.(unreadCount) : badge.clearAppBadge?.())?.catch(() => undefined);
  }, [unreadCount]);

  async function markAllRead() {
    setItems((prev) => prev.map((i) => ({ ...i, read: true })));
    setUnreadCount(0);
    if (apiEnabled()) {
      try {
        await markAllNotificationsRead();
      } catch {
        load(); // reconcile with server truth if it failed
      }
    }
  }

  async function markOneRead(id: string) {
    const target = items.find((i) => i.id === id);
    if (!target || target.read) return;
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, read: true } : i)));
    setUnreadCount((prev) => Math.max(0, prev - 1));
    if (apiEnabled()) {
      try {
        await markNotificationRead(id);
      } catch {
        load();
      }
    }
  }

  /** Marks it read same as before, and — when this notification has a known
   *  destination — closes the popover and takes the viewer there. */
  function handleClick(item: NotificationItem) {
    markOneRead(item.id);
    if (item.route) {
      setOpen(false);
      navigate(item.route);
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) load();
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative h-9 w-9 rounded-md text-muted-foreground"
          aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ""}`}
        >
          <Bell className="h-[18px] w-[18px]" />
          {unreadCount > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-destructive px-1 text-2xs font-bold text-destructive-foreground">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <p className="text-sm font-bold">Notifications</p>
          {unreadCount > 0 && (
            <button onClick={markAllRead} className="text-xs font-semibold text-primary hover:underline">
              Mark all read
            </button>
          )}
        </div>
        <div className="max-h-80 overflow-y-auto">
          {items.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-muted-foreground">You're all caught up.</div>
          ) : (
            items.map((item) => {
              const Icon = ICON_BY_TYPE[item.type];
              return (
                <button
                  key={item.id}
                  onClick={() => handleClick(item)}
                  className={cn(
                    "flex w-full gap-3 border-b border-border/60 px-4 py-3 text-left last:border-0 hover:bg-muted/40",
                    !item.read && "bg-primary/[0.03]",
                    item.route && "cursor-pointer"
                  )}
                >
                  <span className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full", COLOR_BY_TYPE[item.type])}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold leading-snug">{item.title}</p>
                    <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{item.description}</p>
                    <p className="mt-1 text-2xs text-muted-foreground">{item.time}</p>
                  </div>
                  {!item.read && <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />}
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
