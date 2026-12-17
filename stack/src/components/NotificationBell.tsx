import { useAuth } from "@/lib/AuthContext";
import axiosInstance from "@/lib/axiosinstance";
import { useI18n } from "@/lib/i18n";
import { Bell } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useEffect, useState } from "react";

const POLL_MS = 30000;

/** Navbar bell with an unread badge, polled every 30s while the tab is visible. */
export default function NotificationBell() {
  const { user } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!user?._id) return;
    let alive = true;
    const load = () => {
      if (document.visibilityState !== "visible") return;
      axiosInstance
        .get("/notifications/unread-count")
        .then((r) => alive && setCount(r.data.unreadCount || 0))
        .catch(() => {});
    };
    load();
    const timer = setInterval(load, POLL_MS);
    const onRead = () => setCount(0);
    window.addEventListener("notifications:read", onRead);
    document.addEventListener("visibilitychange", load);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("notifications:read", onRead);
      document.removeEventListener("visibilitychange", load);
    };
  }, [user?._id, router.asPath]);

  if (!user) return null;
  return (
    <Link
      href="/notifications"
      className="relative p-2 rounded hover:bg-gray-100"
      aria-label={count ? t("nav.notificationsUnread", { count }) : t("nav.notifications")}
      title={t("nav.notifications")}
    >
      <Bell className="w-5 h-5 text-gray-700" />
      {count > 0 && (
        <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}
