import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/lib/AuthContext";
import axiosInstance from "@/lib/axiosinstance";
import { useI18n } from "@/lib/i18n";
import { Laptop, ShieldCheck, Smartphone, Tablet } from "lucide-react";
import React, { useEffect, useState } from "react";
import { toast } from "react-toastify";

const DEVICE_ICON: Record<string, any> = { mobile: Smartphone, tablet: Tablet };

/** Active sessions (revocable remotely), trusted devices, and recent sign-ins. */
export default function SessionsPanel() {
  const { t, formatDateTime, timeAgo, errorText, serverText } = useI18n();
  const { clearLocalSession } = useAuth();
  const [data, setData] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [showHistory, setShowHistory] = useState(false);

  const load = async () => {
    const [s, h] = await Promise.all([
      axiosInstance.get("/user/sessions"),
      axiosInstance.get("/user/login-history"),
    ]);
    setData(s.data);
    setHistory(h.data.activity || []);
  };
  useEffect(() => {
    load().catch(() => {});
  }, []);

  const revoke = async (id: string) => {
    try {
      const res = await axiosInstance.delete(`/user/sessions/${id}`);
      if (res.data.current) {
        clearLocalSession();
        window.location.href = "/auth";
        return;
      }
      toast.success(t("sessions.revoked"));
      load();
    } catch (err: any) {
      toast.error(errorText(err, "common.error"));
    }
  };

  const revokeOthers = async () => {
    if (!window.confirm(t("sessions.confirmOthers"))) return;
    const res = await axiosInstance.post("/user/sessions/revoke-others");
    toast.success(serverText(res.data, "common.saved"));
    load();
  };

  const forget = async (deviceId: string) => {
    await axiosInstance.delete(`/user/trusted-devices/${encodeURIComponent(deviceId)}`);
    toast.success(t("sessions.deviceForgotten"));
    load();
  };

  if (!data) return null;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between flex-wrap gap-2">
        <CardTitle className="text-base flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-green-700" /> {t("sessions.title")}
        </CardTitle>
        {data.sessions.length > 1 && (
          <Button size="sm" variant="outline" className="text-red-700" onClick={revokeOthers}>
            {t("sessions.revokeOthers")}
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-5">
        <p className="text-xs text-gray-600">
          {t("sessions.idleNotice", { minutes: data.idleTimeoutMinutes })}
        </p>
        <ul className="divide-y">
          {data.sessions.map((s: any) => {
            const Icon = DEVICE_ICON[s.deviceType] || Laptop;
            return (
              <li key={s._id} className="py-3 flex items-start gap-3">
                <Icon className="w-5 h-5 text-gray-500 mt-0.5" />
                <div className="flex-1 min-w-0 text-sm">
                  <div className="font-medium flex flex-wrap items-center gap-2">
                    {s.browser} · {s.os}
                    {s.current && <Badge className="bg-green-100 text-green-800">{t("sessions.thisDevice")}</Badge>}
                    {s.trustedDevice && <Badge variant="secondary">{t("sessions.trusted")}</Badge>}
                  </div>
                  <div className="text-xs text-gray-600">
                    {t(`sessions.type.${s.deviceType}`)} · {s.ip} · {s.location}
                  </div>
                  <div className="text-xs text-gray-500">
                    {t("sessions.signedIn", { when: formatDateTime(s.createdAt) })} ·{" "}
                    {t("sessions.lastActive", { when: timeAgo(s.lastActiveAt) })}
                  </div>
                </div>
                <Button size="sm" variant="outline" onClick={() => revoke(s._id)}>
                  {s.current ? t("nav.logout") : t("sessions.revoke")}
                </Button>
              </li>
            );
          })}
        </ul>

        <div>
          <h3 className="text-sm font-semibold mb-1">{t("sessions.trustedDevices")}</h3>
          <p className="text-xs text-gray-600 mb-2">{t("sessions.trustedHelp")}</p>
          {data.trustedDevices.length === 0 ? (
            <p className="text-sm text-gray-500">{t("sessions.noTrusted")}</p>
          ) : (
            <ul className="space-y-1">
              {data.trustedDevices.map((d: any) => (
                <li key={d.deviceId} className="flex items-center justify-between text-sm border rounded px-3 py-1.5">
                  <span>
                    {d.label || t("sessions.unknownDevice")}
                    {d.current && <span className="text-xs text-green-700"> · {t("sessions.thisDevice")}</span>}
                    <span className="block text-xs text-gray-500">
                      {t("sessions.lastUsed", { when: formatDateTime(d.lastUsedAt) })}
                    </span>
                  </span>
                  <Button size="sm" variant="ghost" className="text-red-700" onClick={() => forget(d.deviceId)}>
                    {t("sessions.forget")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <button className="text-sm text-blue-600 hover:underline" onClick={() => setShowHistory((s) => !s)}>
            {showHistory ? t("sessions.hideHistory") : t("sessions.showHistory")}
          </button>
          {showHistory && (
            <ul className="mt-2 text-xs divide-y">
              {history.map((h) => (
                <li key={h._id} className="py-1.5 flex flex-wrap gap-x-2">
                  <span className="text-gray-500">{formatDateTime(h.createdAt)}</span>
                  <span className={h.status === "success" ? "text-green-700" : "text-red-700"}>
                    {t(`admin.loginStatus.${h.status}`)}
                  </span>
                  <span>{h.browser} · {h.os}</span>
                  <span className="font-mono">{h.ip}</span>
                  <span>{h.location}</span>
                  {h.newDevice && <span className="text-amber-700">{t("admin.newDevice")}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
