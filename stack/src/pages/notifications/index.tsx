import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import Mainlayout from "@/layout/Mainlayout";
import { useAuth } from "@/lib/AuthContext";
import axiosInstance from "@/lib/axiosinstance";
import { useI18n } from "@/lib/i18n";
import {
  AtSign,
  Ban,
  Gift,
  Headphones,
  Heart,
  Loader2,
  MessageCircle,
  Reply,
  ShieldAlert,
  UserPlus,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useEffect, useState } from "react";

const ICONS: Record<string, any> = {
  like: { Icon: Heart, cls: "text-red-500" },
  comment: { Icon: MessageCircle, cls: "text-blue-600" },
  reply: { Icon: Reply, cls: "text-blue-600" },
  mention: { Icon: AtSign, cls: "text-purple-600" },
  follow: { Icon: UserPlus, cls: "text-green-600" },
  reputation_transfer: { Icon: Gift, cls: "text-amber-600" },
  content_removed: { Icon: ShieldAlert, cls: "text-red-600" },
  suspended: { Icon: Ban, cls: "text-red-600" },
  support_reply: { Icon: Headphones, cls: "text-indigo-600" },
};

export default function NotificationsPage() {
  const { user } = useAuth();
  const { t, timeAgo } = useI18n();
  const router = useRouter();
  const [items, setItems] = useState<any[]>([]);
  const [before, setBefore] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [unreadOnly, setUnreadOnly] = useState(false);

  const load = async (cursor?: string | null) => {
    setLoading(true);
    try {
      const res = await axiosInstance.get("/notifications", {
        params: { before: cursor || undefined, unread: unreadOnly ? "true" : undefined },
      });
      setItems((prev) => (cursor ? [...prev, ...res.data.notifications] : res.data.notifications));
      setBefore(res.data.nextBefore);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?._id, unreadOnly]);

  const markAll = async () => {
    await axiosInstance.post("/notifications/read-all");
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    window.dispatchEvent(new Event("notifications:read"));
  };

  const open = async (n: any) => {
    if (!n.read) {
      axiosInstance.post(`/notifications/${n._id}/read`).catch(() => {});
      setItems((prev) => prev.map((x) => (x._id === n._id ? { ...x, read: true } : x)));
    }
    if (n.postId) router.push(`/feed/${n.postId}`);
    else if (n.type === "follow" && n.actorId) router.push(`/users/${n.actorId}`);
    else if (n.type === "reputation_transfer" && user) router.push(`/users/${user._id}#reputation`);
    else if (n.type === "support_reply" && user) router.push(`/users/${user._id}#support`);
  };

  if (!user) {
    return (
      <Mainlayout>
        <p className="text-center text-gray-600 py-10">
          <Link href="/auth" className="text-blue-600 hover:underline">{t("nav.login")}</Link>{" "}
          {t("notifications.loginPrompt")}
        </p>
      </Mainlayout>
    );
  }

  return (
    <Mainlayout>
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-bold text-gray-900">{t("nav.notifications")}</h1>
          <div className="flex gap-2">
            <Button size="sm" variant={unreadOnly ? "default" : "outline"} onClick={() => setUnreadOnly((u) => !u)}>
              {t("notifications.unreadOnly")}
            </Button>
            <Button size="sm" variant="outline" onClick={markAll}>
              {t("notifications.markAll")}
            </Button>
          </div>
        </div>
        <Card>
          <CardContent className="p-0 divide-y">
            {items.map((n) => {
              const { Icon, cls } = ICONS[n.type] || ICONS.comment;
              return (
                <button
                  key={n._id}
                  onClick={() => open(n)}
                  className={`w-full text-left flex gap-3 px-4 py-3 hover:bg-gray-50 ${n.read ? "" : "bg-blue-50/60"}`}
                >
                  <Icon className={`w-5 h-5 mt-0.5 shrink-0 ${cls}`} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-gray-900">
                      {t(`notifications.type.${n.type}`, { name: n.actorName || t("notifications.someone") })}
                    </p>
                    {n.preview && <p className="text-xs text-gray-600 truncate">{n.preview}</p>}
                    <p className="text-xs text-gray-400 mt-0.5">{timeAgo(n.createdAt)}</p>
                  </div>
                  {!n.read && <span className="w-2 h-2 mt-2 rounded-full bg-blue-600 shrink-0" aria-label={t("notifications.unread")} />}
                </button>
              );
            })}
            {!loading && items.length === 0 && (
              <p className="text-center text-sm text-gray-500 py-10">{t("notifications.empty")}</p>
            )}
          </CardContent>
        </Card>
        {loading && <Loader2 className="w-6 h-6 animate-spin text-blue-600 mx-auto" />}
        {!loading && before && (
          <div className="text-center">
            <Button variant="outline" size="sm" onClick={() => load(before)}>
              {t("common.loadMore")}
            </Button>
          </div>
        )}
      </div>
    </Mainlayout>
  );
}
