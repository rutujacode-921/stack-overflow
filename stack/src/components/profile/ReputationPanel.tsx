import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import axiosInstance from "@/lib/axiosinstance";
import { useI18n } from "@/lib/i18n";
import { Lock, Trophy, Unlock } from "lucide-react";
import React, { useEffect, useState } from "react";

/** Public reputation summary: balance, privileges, and every change with its reason. */
export default function ReputationPanel({ userId, refreshKey }: { userId: string; refreshKey?: number }) {
  const { t, formatDateTime } = useI18n();
  const [data, setData] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [before, setBefore] = useState<string | null>(null);

  const load = async (cursor?: string | null) => {
    const res = await axiosInstance.get(`/reputation/${userId}`, {
      params: { before: cursor || undefined, limit: 20 },
    });
    setData(res.data);
    setHistory((prev) => (cursor ? [...prev, ...res.data.history] : res.data.history));
    setBefore(res.data.nextBefore);
  };

  useEffect(() => {
    if (userId) load().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, refreshKey]);

  if (!data) return null;

  // History entries store their rule key; translate it, keeping the stored
  // English reason for transfers (which carry the sender's own text).
  const describe = (h: any) =>
    h.type === "transfer_received" || h.type === "transfer_sent"
      ? h.reason
      : t(`rep.rule.${h.type}`) === `rep.rule.${h.type}`
      ? h.reason
      : t(`rep.rule.${h.type}`);

  return (
    <Card id="reputation">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Trophy className="w-5 h-5 text-amber-600" /> {t("rep.title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="rounded border bg-amber-50 p-3">
            <div className="text-2xl font-bold text-amber-700">{data.reputation}</div>
            <div className="text-xs text-gray-600">{t("rep.current")}</div>
          </div>
          <div className="rounded border p-3">
            <div className="text-2xl font-bold text-green-700">+{data.totals.earned}</div>
            <div className="text-xs text-gray-600">{t("rep.earned")}</div>
          </div>
          <div className="rounded border p-3">
            <div className="text-2xl font-bold text-red-700">{data.totals.lost}</div>
            <div className="text-xs text-gray-600">{t("rep.lost")}</div>
          </div>
        </div>

        <div>
          <h3 className="text-sm font-semibold mb-2">{t("rep.privileges")}</h3>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {data.privileges.map((p: any) => (
              <li
                key={p.key}
                className={`flex items-center gap-2 text-sm rounded border px-3 py-2 ${
                  p.unlocked ? "bg-green-50 border-green-200" : "bg-gray-50"
                }`}
              >
                {p.unlocked ? (
                  <Unlock className="w-4 h-4 text-green-700" />
                ) : (
                  <Lock className="w-4 h-4 text-gray-400" />
                )}
                <span className="flex-1">{t(`rep.priv.${p.key}`)}</span>
                <span className="text-xs text-gray-500">{p.min}</span>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-semibold mb-2">{t("rep.history")}</h3>
          {history.length === 0 ? (
            <p className="text-sm text-gray-500">{t("rep.noHistory")}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-gray-500 text-left border-b">
                  <tr>
                    <th className="py-1.5 pr-2">{t("rep.when")}</th>
                    <th className="py-1.5 pr-2">{t("rep.reason")}</th>
                    <th className="py-1.5 pr-2 text-right">{t("rep.change")}</th>
                    <th className="py-1.5 text-right">{t("rep.balance")}</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((h) => (
                    <tr key={h._id} className="border-b last:border-0">
                      <td className="py-1.5 pr-2 text-xs text-gray-500 whitespace-nowrap">{formatDateTime(h.createdAt)}</td>
                      <td className="py-1.5 pr-2">{describe(h)}</td>
                      <td className={`py-1.5 pr-2 text-right font-semibold ${h.delta > 0 ? "text-green-700" : "text-red-700"}`}>
                        {h.delta > 0 ? `+${h.delta}` : h.delta}
                      </td>
                      <td className="py-1.5 text-right text-gray-700">{h.balanceAfter}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {before && (
            <Button variant="outline" size="sm" className="mt-2" onClick={() => load(before)}>
              {t("common.loadMore")}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
