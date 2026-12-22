import { CodeBlock } from "@/components/feed/RichText";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import Mainlayout from "@/layout/Mainlayout";
import { useAuth } from "@/lib/AuthContext";
import axiosInstance, { assetUrl } from "@/lib/axiosinstance";
import { useI18n } from "@/lib/i18n";
import { Loader2, ShieldAlert } from "lucide-react";
import Link from "next/link";
import React, { useEffect, useState } from "react";
import { toast } from "react-toastify";

type Tab = "reports" | "users" | "logins" | "support";

function ReportsTab() {
  const { t, formatDateTime, errorText } = useI18n();
  const [status, setStatus] = useState("pending");
  const [reports, setReports] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await axiosInstance.get("/admin/reports", { params: { status } });
      setReports(res.data.reports);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  const act = async (fn: () => Promise<any>) => {
    try {
      const res = await fn();
      toast.success(t("common.saved"));
      if (res.data.autoSuspendedUntil) toast.warn(t("admin.autoSuspended"));
      load();
    } catch (err: any) {
      toast.error(errorText(err, "common.error"));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {["pending", "actioned", "dismissed"].map((s) => (
          <Button key={s} size="sm" variant={status === s ? "default" : "outline"} onClick={() => setStatus(s)}>
            {t(`admin.status.${s}`)}
          </Button>
        ))}
      </div>
      {loading && <Loader2 className="w-6 h-6 animate-spin" />}
      {!loading && reports.length === 0 && <p className="text-sm text-gray-500">{t("admin.noReports")}</p>}
      {reports.map((r) => (
        <Card key={r.postId}>
          <CardContent className="p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge className="bg-red-100 text-red-800">{t("admin.reportCount", { count: r.count })}</Badge>
              {r.reasons.map((x: string) => (
                <Badge key={x} variant="secondary">{t(`report.reasons.${x}`)}</Badge>
              ))}
              {r.author && (
                <span className="text-gray-600">
                  {t("admin.by")}{" "}
                  <Link href={`/users/${r.author._id}`} className="text-blue-600 hover:underline">{r.author.name}</Link>{" "}
                  · {t("admin.strikes", { count: r.author.strikes })} · {r.author.reputation} {t("common.rep")}
                  {r.author.suspendedUntil && new Date(r.author.suspendedUntil) > new Date() && (
                    <Badge className="ml-2 bg-red-600 text-white">{t("admin.suspended")}</Badge>
                  )}
                </span>
              )}
            </div>
            {r.post ? (
              <div className="rounded border bg-gray-50 p-3 space-y-2">
                <p className="text-sm whitespace-pre-wrap break-words">{r.post.content}</p>
                {r.post.code?.snippet && <CodeBlock language={r.post.code.language} snippet={r.post.code.snippet} />}
                {r.post.images?.length > 0 && (
                  <div className="flex gap-2">
                    {r.post.images.map((src: string) => (
                      <img key={src} src={assetUrl(src)} alt="" className="w-20 h-20 object-cover rounded" />
                    ))}
                  </div>
                )}
                {r.post.deletedAt && <p className="text-xs text-red-600">{t("admin.postRemoved")}</p>}
              </div>
            ) : (
              <p className="text-xs text-gray-500">{t("admin.postMissing")}</p>
            )}
            <ul className="text-xs text-gray-600 space-y-1">
              {r.reports.map((rep: any) => (
                <li key={rep._id}>
                  <strong>{rep.reporterName}</strong> · {t(`report.reasons.${rep.reason}`)} · {formatDateTime(rep.createdAt)}
                  {rep.details && <span>: “{rep.details}”</span>}
                </li>
              ))}
            </ul>
            {status === "pending" && (
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  className="bg-red-600 hover:bg-red-700 text-white"
                  onClick={() => {
                    const reason = window.prompt(t("admin.removeReasonPrompt"), "Violates community guidelines");
                    if (reason) act(() => axiosInstance.post(`/admin/posts/${r.postId}/remove`, { reason }));
                  }}
                >
                  {t("admin.removePost")}
                </Button>
                <Button size="sm" variant="outline" onClick={() => act(() => axiosInstance.post(`/admin/reports/${r.postId}/dismiss`))}>
                  {t("admin.dismiss")}
                </Button>
                {r.author && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-red-700 border-red-300"
                    onClick={() => {
                      const days = window.prompt(t("admin.suspendDaysPrompt"), "7");
                      if (!days) return;
                      const reason = window.prompt(t("admin.suspendReasonPrompt"), "Repeated guideline violations");
                      if (reason)
                        act(() => axiosInstance.post(`/admin/users/${r.author._id}/suspend`, { days: Number(days), reason }));
                    }}
                  >
                    {t("admin.suspendAuthor")}
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function UsersTab() {
  const { t, formatDateTime, errorText } = useI18n();
  const [q, setQ] = useState("");
  const [flagged, setFlagged] = useState(false);
  const [users, setUsers] = useState<any[]>([]);

  const load = async () => {
    const res = await axiosInstance.get("/admin/users", { params: { q, flagged: flagged ? "true" : undefined } });
    setUsers(res.data.users);
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flagged]);

  const suspend = async (u: any) => {
    const days = window.prompt(t("admin.suspendDaysPrompt"), "7");
    if (!days) return;
    const reason = window.prompt(t("admin.suspendReasonPrompt"), "");
    if (!reason) return;
    try {
      await axiosInstance.post(`/admin/users/${u._id}/suspend`, { days: Number(days), reason });
      toast.success(t("admin.userSuspended"));
      load();
    } catch (err: any) {
      toast.error(errorText(err, "common.error"));
    }
  };
  const unsuspend = async (u: any) => {
    await axiosInstance.post(`/admin/users/${u._id}/unsuspend`);
    toast.success(t("admin.suspensionLifted"));
    load();
  };

  return (
    <div className="space-y-3">
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          load();
        }}
      >
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("admin.searchUsers")} className="max-w-xs" />
        <Button type="submit" size="sm">{t("common.search")}</Button>
        <label className="flex items-center gap-1 text-sm">
          <input type="checkbox" checked={flagged} onChange={(e) => setFlagged(e.target.checked)} />
          {t("admin.withStrikes")}
        </label>
      </form>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-gray-500 border-b">
            <tr>
              <th className="py-2 pr-3">{t("admin.user")}</th>
              <th className="py-2 pr-3">{t("admin.reputation")}</th>
              <th className="py-2 pr-3">{t("admin.strikesCol")}</th>
              <th className="py-2 pr-3">{t("admin.statusCol")}</th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const suspended = u.suspendedUntil && new Date(u.suspendedUntil) > new Date();
              return (
                <tr key={u._id} className="border-b">
                  <td className="py-2 pr-3">
                    <Link href={`/users/${u._id}`} className="text-blue-600 hover:underline">{u.name}</Link>
                    <div className="text-xs text-gray-500">{u.email}</div>
                  </td>
                  <td className="py-2 pr-3">{u.reputation}</td>
                  <td className="py-2 pr-3">{u.strikes}</td>
                  <td className="py-2 pr-3 text-xs">
                    {suspended ? (
                      <span className="text-red-600">{t("admin.suspendedUntil", { date: formatDateTime(u.suspendedUntil) })}</span>
                    ) : (
                      <span className="text-green-700">{t("admin.active")}</span>
                    )}
                  </td>
                  <td className="py-2 text-right">
                    {suspended ? (
                      <Button size="sm" variant="outline" onClick={() => unsuspend(u)}>{t("admin.unsuspend")}</Button>
                    ) : (
                      <Button size="sm" variant="outline" className="text-red-700" onClick={() => suspend(u)}>
                        {t("admin.suspend")}
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const STATUS_STYLE: Record<string, string> = {
  success: "bg-green-100 text-green-800",
  failed: "bg-red-100 text-red-800",
  otp_failed: "bg-red-100 text-red-800",
  otp_required: "bg-amber-100 text-amber-800",
  blocked: "bg-gray-200 text-gray-800",
};

function LoginsTab() {
  const { t, formatDateTime } = useI18n();
  const [rows, setRows] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [before, setBefore] = useState<string | null>(null);
  const [filters, setFilters] = useState({ email: "", status: "" });

  const load = async (cursor?: string | null) => {
    const res = await axiosInstance.get("/admin/login-activity", {
      params: { before: cursor || undefined, email: filters.email || undefined, status: filters.status || undefined },
    });
    setRows((prev) => (cursor ? [...prev, ...res.data.activity] : res.data.activity));
    setBefore(res.data.nextBefore);
    setSummary(res.data.summary);
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.status]);

  return (
    <div className="space-y-4">
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {[
            ["success24h", summary.success24h],
            ["failed24h", summary.failed24h],
            ["newDevices24h", summary.newDevices24h],
            ["uniqueIps24h", summary.uniqueIps24h],
            ["activeSessions", summary.activeSessions],
          ].map(([k, v]) => (
            <div key={k} className="rounded border bg-gray-50 p-3">
              <div className="text-xs text-gray-500">{t(`admin.summary.${k}`)}</div>
              <div className="text-xl font-bold">{v}</div>
            </div>
          ))}
        </div>
      )}
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          load();
        }}
      >
        <Input
          value={filters.email}
          onChange={(e) => setFilters({ ...filters, email: e.target.value })}
          placeholder={t("admin.filterEmail")}
          className="max-w-xs"
        />
        <select
          value={filters.status}
          onChange={(e) => setFilters({ ...filters, status: e.target.value })}
          className="border rounded px-2 text-sm"
        >
          <option value="">{t("admin.allStatuses")}</option>
          {Object.keys(STATUS_STYLE).map((s) => (
            <option key={s} value={s}>{t(`admin.loginStatus.${s}`)}</option>
          ))}
        </select>
        <Button type="submit" size="sm">{t("common.search")}</Button>
      </form>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="text-left text-gray-500 border-b">
            <tr>
              <th className="py-2 pr-2">{t("admin.time")}</th>
              <th className="py-2 pr-2">{t("admin.account")}</th>
              <th className="py-2 pr-2">{t("admin.statusCol")}</th>
              <th className="py-2 pr-2">{t("sessions.device")}</th>
              <th className="py-2 pr-2">{t("sessions.ip")}</th>
              <th className="py-2 pr-2">{t("sessions.location")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r._id} className="border-b align-top">
                <td className="py-1.5 pr-2 whitespace-nowrap">{formatDateTime(r.createdAt)}</td>
                <td className="py-1.5 pr-2">{r.email || "—"}</td>
                <td className="py-1.5 pr-2">
                  <span className={`px-1.5 py-0.5 rounded ${STATUS_STYLE[r.status]}`}>{t(`admin.loginStatus.${r.status}`)}</span>
                  {r.newDevice && <span className="ml-1 text-amber-700">{t("admin.newDevice")}</span>}
                  {r.detail && <div className="text-gray-500">{r.detail}</div>}
                </td>
                <td className="py-1.5 pr-2">{r.browser} · {r.os} · {t(`sessions.type.${r.deviceType}`)}</td>
                <td className="py-1.5 pr-2 font-mono">{r.ip}</td>
                <td className="py-1.5 pr-2">{r.location}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {before && (
        <Button variant="outline" size="sm" onClick={() => load(before)}>{t("common.loadMore")}</Button>
      )}
    </div>
  );
}

const TICKET_STATUSES = ["open", "in_progress", "resolved"];

/** Priority-support inbox: Gold (VIP) tickets first, then Silver, oldest first. */
function SupportTab() {
  const { t, formatDateTime, errorText } = useI18n();
  const [status, setStatus] = useState<string>("");
  const [tickets, setTickets] = useState<any[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await axiosInstance.get("/admin/support", { params: { status: status || undefined } });
      setTickets(res.data.tickets);
      setCounts(res.data.counts || {});
    } catch (err: any) {
      toast.error(errorText(err, "common.error"));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  const update = async (ticketId: string, body: { reply?: string; status?: string }) => {
    setBusy(ticketId);
    try {
      await axiosInstance.patch(`/admin/support/${ticketId}`, body);
      toast.success(t("common.saved"));
      if (body.reply) setDrafts((d) => ({ ...d, [ticketId]: "" }));
      load();
    } catch (err: any) {
      toast.error(errorText(err, "common.error"));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={status === "" ? "default" : "outline"} onClick={() => setStatus("")}>
          {t("admin.support.unresolved")} ({(counts.open || 0) + (counts.in_progress || 0)})
        </Button>
        {TICKET_STATUSES.map((s) => (
          <Button key={s} size="sm" variant={status === s ? "default" : "outline"} onClick={() => setStatus(s)}>
            {t(`support.status.${s}`)} ({counts[s] || 0})
          </Button>
        ))}
      </div>
      {loading && <Loader2 className="w-6 h-6 animate-spin" />}
      {!loading && tickets.length === 0 && <p className="text-sm text-gray-500">{t("admin.support.empty")}</p>}
      {tickets.map((ticket) => (
        <Card key={ticket._id}>
          <CardContent className="p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge className={ticket.priority === "vip" ? "bg-amber-500 text-white" : "bg-slate-500 text-white"}>
                {t(`admin.support.priority.${ticket.priority}`)}
              </Badge>
              <Badge variant="outline">{t(`support.status.${ticket.status}`)}</Badge>
              <span className="font-semibold">{ticket.subject}</span>
              <span className="text-gray-500 text-xs">
                {t("admin.by")}{" "}
                <Link href={`/users/${ticket.userId}`} className="text-blue-600 hover:underline">{ticket.userName}</Link>{" "}
                · {ticket.userEmail} · {formatDateTime(ticket.createdAt)}
              </span>
            </div>
            <p className="text-sm whitespace-pre-wrap break-words rounded border bg-gray-50 p-3">{ticket.message}</p>
            {ticket.adminReply && (
              <div className="text-sm rounded border border-indigo-200 bg-indigo-50 p-3">
                <p className="text-xs font-semibold text-indigo-800">
                  {t("support.staffReply")} · {formatDateTime(ticket.repliedAt)}
                </p>
                <p className="whitespace-pre-wrap break-words">{ticket.adminReply}</p>
              </div>
            )}
            <Textarea
              rows={3}
              value={drafts[ticket._id] || ""}
              onChange={(e) => setDrafts((d) => ({ ...d, [ticket._id]: e.target.value }))}
              placeholder={t("admin.support.replyPlaceholder")}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                disabled={busy === ticket._id || !(drafts[ticket._id] || "").trim()}
                onClick={() => update(ticket._id, { reply: drafts[ticket._id] })}
              >
                {t("admin.support.send")}
              </Button>
              {ticket.status !== "resolved" ? (
                <Button size="sm" variant="outline" disabled={busy === ticket._id} onClick={() => update(ticket._id, { status: "resolved" })}>
                  {t("admin.support.resolve")}
                </Button>
              ) : (
                <Button size="sm" variant="outline" disabled={busy === ticket._id} onClick={() => update(ticket._id, { status: "open" })}>
                  {t("admin.support.reopen")}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export default function AdminPage() {
  const { user } = useAuth();
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>("reports");
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!mounted) return null;
  if (!user?.isAdmin) {
    return (
      <Mainlayout>
        <p className="text-center text-gray-600 py-10">{t("admin.forbidden")}</p>
      </Mainlayout>
    );
  }

  return (
    <Mainlayout>
      <div className="max-w-6xl space-y-4">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <ShieldAlert className="w-6 h-6 text-red-600" /> {t("admin.title")}
        </h1>
        <div role="tablist" className="flex gap-1 border-b">
          {(["reports", "users", "logins", "support"] as Tab[]).map((k) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={`px-3 py-2 text-sm border-b-2 -mb-px ${
                tab === k ? "border-red-600 text-red-700 font-semibold" : "border-transparent text-gray-600"
              }`}
            >
              {t(`admin.tab.${k}`)}
            </button>
          ))}
        </div>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{t(`admin.tab.${tab}`)}</CardTitle>
          </CardHeader>
          <CardContent>
            {tab === "reports" && <ReportsTab />}
            {tab === "users" && <UsersTab />}
            {tab === "logins" && <LoginsTab />}
            {tab === "support" && <SupportTab />}
          </CardContent>
        </Card>
      </div>
    </Mainlayout>
  );
}
