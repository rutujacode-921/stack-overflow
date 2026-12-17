import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/AuthContext";
import axiosInstance from "@/lib/axiosinstance";
import { useI18n } from "@/lib/i18n";
import { ArrowDownLeft, ArrowUpRight, Send } from "lucide-react";
import Link from "next/link";
import React, { useEffect, useState } from "react";
import { toast } from "react-toastify";

/** Send reputation to another member, and see every transfer in and out. */
export default function TransferPanel({ onTransferred }: { onTransferred?: () => void }) {
  const { t, formatDateTime } = useI18n();
  const { refreshUser } = useAuth();
  const [info, setInfo] = useState<any>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<any[]>([]);
  const [receiver, setReceiver] = useState<any>(null);
  const [amount, setAmount] = useState("10");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () =>
    axiosInstance.get("/reputation/transfers").then((r) => setInfo(r.data)).catch(() => {});
  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!query.trim() || receiver) return setResults([]);
    const h = setTimeout(() => {
      axiosInstance
        .get("/feed/users/search", { params: { q: query } })
        .then((r) => setResults(r.data.users || []))
        .catch(() => {});
    }, 200);
    return () => clearTimeout(h);
  }, [query, receiver]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiver) return toast.error(t("transfer.pickReceiver"));
    setBusy(true);
    try {
      const res = await axiosInstance.post("/reputation/transfer", {
        receiverId: receiver._id,
        amount: Number(amount),
        reason,
      });
      toast.success(t("transfer.sent", { amount, name: receiver.name }));
      setReason("");
      setReceiver(null);
      setQuery("");
      await load();
      await refreshUser();
      onTransferred?.();
      return res;
    } catch (err: any) {
      toast.error(err.response?.data?.message || t("transfer.failed"));
    } finally {
      setBusy(false);
    }
  };

  if (!info) return null;
  const { rules } = info;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Send className="w-4 h-4 text-blue-600" /> {t("transfer.title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-gray-600">
          {t("transfer.rules", {
            min: rules.minBalanceExclusive,
            perTx: rules.maxPerTransaction,
            perDay: rules.maxPerDay,
          })}
        </p>
        <div className="flex gap-4 text-sm">
          <span>
            {t("transfer.balance")}: <strong>{info.balance}</strong>
          </span>
          <span>
            {t("transfer.remainingToday")}: <strong>{info.remainingToday}</strong>
          </span>
        </div>

        {!info.eligible ? (
          <p className="text-sm rounded bg-gray-50 border px-3 py-2 text-gray-700">
            {t("transfer.notEligible", { min: rules.minBalanceExclusive })}
          </p>
        ) : (
          <form onSubmit={submit} className="space-y-2">
            <div className="relative">
              {receiver ? (
                <div className="flex items-center justify-between border rounded px-3 py-2 text-sm">
                  <span>
                    {t("transfer.to")} <strong>{receiver.name}</strong>
                  </span>
                  <button type="button" className="text-xs text-blue-600" onClick={() => setReceiver(null)}>
                    {t("common.change")}
                  </button>
                </div>
              ) : (
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("transfer.searchUser")}
                  aria-label={t("transfer.searchUser")}
                />
              )}
              {!receiver && results.length > 0 && (
                <ul className="absolute z-10 w-full mt-1 bg-white border rounded shadow text-sm max-h-48 overflow-auto">
                  {results.map((u) => (
                    <li key={u._id}>
                      <button
                        type="button"
                        className="w-full text-left px-3 py-1.5 hover:bg-gray-50"
                        onClick={() => {
                          setReceiver(u);
                          setResults([]);
                        }}
                      >
                        {u.name} <span className="text-xs text-gray-500">· {u.reputation} {t("common.rep")}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="flex gap-2">
              <Input
                type="number"
                min={1}
                max={Math.min(rules.maxPerTransaction, info.remainingToday, info.balance)}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-28"
                aria-label={t("transfer.amount")}
              />
              <Input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={t("transfer.reasonPlaceholder")}
                maxLength={200}
                required
                minLength={3}
                aria-label={t("transfer.reason")}
              />
            </div>
            <Button type="submit" disabled={busy || info.remainingToday <= 0} className="bg-blue-600 hover:bg-blue-700 text-white">
              {busy ? t("transfer.sending") : t("transfer.send")}
            </Button>
          </form>
        )}

        <div>
          <h3 className="text-sm font-semibold mb-2">{t("transfer.history")}</h3>
          {info.transfers.length === 0 ? (
            <p className="text-sm text-gray-500">{t("transfer.none")}</p>
          ) : (
            <ul className="divide-y text-sm max-h-72 overflow-auto">
              {info.transfers.map((tr: any) => {
                const sent = tr.direction === "sent";
                return (
                  <li key={tr._id} className="py-2 flex items-start gap-2">
                    {sent ? (
                      <ArrowUpRight className="w-4 h-4 text-red-600 mt-0.5" />
                    ) : (
                      <ArrowDownLeft className="w-4 h-4 text-green-600 mt-0.5" />
                    )}
                    <div className="flex-1 min-w-0">
                      <div>
                        {sent ? t("transfer.sentTo") : t("transfer.receivedFrom")}{" "}
                        <Link
                          href={`/users/${sent ? tr.receiverId : tr.senderId}`}
                          className="text-blue-600 hover:underline"
                        >
                          {sent ? tr.receiverName : tr.senderName}
                        </Link>
                      </div>
                      <div className="text-xs text-gray-600 break-words">“{tr.reason}”</div>
                      <div className="text-xs text-gray-400">{formatDateTime(tr.createdAt)}</div>
                    </div>
                    <span className={`font-semibold ${sent ? "text-red-700" : "text-green-700"}`}>
                      {sent ? "-" : "+"}
                      {tr.amount}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
