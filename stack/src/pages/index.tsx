import PlanBadge from "@/components/PlanBadge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import Mainlayout from "@/layout/Mainlayout";
import { useAuth } from "@/lib/AuthContext";
import axiosInstance from "@/lib/axiosinstance";
import { useI18n } from "@/lib/i18n";
import { Crown, Filter, Lock, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useEffect, useState } from "react";
import { toast } from "react-toastify";

export default function Home() {
  const { user } = useAuth();
  const router = useRouter();
  const { t, formatDate } = useI18n();
  const [question, setquestion] = useState<any[]>([]);
  const [loading, setloading] = useState(true);
  const [advancedAllowed, setAdvancedAllowed] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState({
    tag: "",
    status: "all",
    minVotes: "",
    dateRange: "all",
    sort: "newest",
  });

  const fetchQuestions = async (opts?: { resetFilters?: boolean }) => {
    setloading(true);
    try {
      const params: Record<string, string> = {};
      const qVal =
        typeof router.query.q === "string" && !searchQuery
          ? router.query.q
          : searchQuery;

      if (qVal.trim()) params.q = qVal.trim();
      if (!opts?.resetFilters && advancedAllowed) {
        if (filters.tag.trim()) params.tag = filters.tag.trim();
        if (filters.status !== "all") params.status = filters.status;
        if (filters.minVotes) params.minVotes = filters.minVotes;
        if (filters.dateRange !== "all") params.dateRange = filters.dateRange;
        if (filters.sort !== "newest") params.sort = filters.sort;
      }

      const res = await axiosInstance.get("/question/getallquestion", {
        params,
      });
      setquestion(res.data.data || []);
      setAdvancedAllowed(Boolean(res.data.advancedAllowed));
    } catch (error: any) {
      toast.error(error.response?.data?.message || t("home.loadFailed"));
    } finally {
      setloading(false);
    }
  };

  useEffect(() => {
    if (typeof router.query.q === "string") {
      setSearchQuery(router.query.q);
    }
    fetchQuestions();
  }, [router.query.q, user?._id]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchQuestions();
  };

  const handleQuickSort = (sortMode: string) => {
    if (!advancedAllowed && sortMode !== "newest") {
      toast.info(t("home.upgradeForFilters"));
      router.push("/pricing");
      return;
    }
    const next = { ...filters, sort: sortMode };
    setFilters(next);
    axiosInstance
      .get("/question/getallquestion", {
        params: {
          ...(searchQuery.trim() ? { q: searchQuery.trim() } : {}),
          ...(next.tag.trim() ? { tag: next.tag.trim() } : {}),
          ...(next.status !== "all" ? { status: next.status } : {}),
          ...(next.minVotes ? { minVotes: next.minVotes } : {}),
          ...(next.dateRange !== "all" ? { dateRange: next.dateRange } : {}),
          ...(next.sort !== "newest" ? { sort: next.sort } : {}),
        },
      })
      .then((res) => setquestion(res.data.data || []))
      .catch((err) =>
        toast.error(err.response?.data?.message || t("home.filterFailed"))
      );
  };

  return (
    <Mainlayout>
      <main className="min-w-0 p-2 lg:p-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-5 gap-4">
          <h1 className="text-xl lg:text-2xl font-semibold">{t("home.title")}</h1>
          <button
            onClick={() => router.push("/ask")}
            className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded text-sm font-medium whitespace-nowrap"
          >
            {t("home.ask")}
          </button>
        </div>

        {/* Search & Advanced Filters */}
        <form onSubmit={handleSearchSubmit} className="mb-4 space-y-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t("home.searchPlaceholder")}
                className="pl-9"
              />
            </div>
            <Button type="submit" variant="outline">
              {t("common.search")}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowFilters((s) => !s)}
              className="flex items-center gap-1.5"
            >
              {!advancedAllowed && <Lock className="w-3.5 h-3.5 text-amber-600" />}
              <Filter className="w-3.5 h-3.5" />
              {t("home.filters")}
            </Button>
          </div>

          {showFilters && (
            <div className="p-4 rounded-lg border bg-gray-50 space-y-3">
              {!advancedAllowed ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
                  <div className="flex items-center gap-2 text-gray-700">
                    <Lock className="w-4 h-4 text-orange-600" />
                    <span>{t("home.filtersLocked")}</span>
                  </div>
                  <Link href="/pricing">
                    <Button
                      size="sm"
                      className="bg-orange-600 hover:bg-orange-700 text-white"
                    >
                      {t("sub.upgrade")}
                    </Button>
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <Input
                    placeholder={t("home.exactTag")}
                    value={filters.tag}
                    onChange={(e) =>
                      setFilters({ ...filters, tag: e.target.value })
                    }
                  />
                  <select
                    className="border rounded px-2 py-1.5 text-sm bg-white"
                    value={filters.status}
                    onChange={(e) =>
                      setFilters({ ...filters, status: e.target.value })
                    }
                  >
                    <option value="all">{t("home.allStatus")}</option>
                    <option value="unanswered">{t("home.unanswered")}</option>
                    <option value="answered">{t("home.answered")}</option>
                  </select>
                  <Input
                    type="number"
                    min={0}
                    placeholder={t("home.minVotes")}
                    value={filters.minVotes}
                    onChange={(e) =>
                      setFilters({ ...filters, minVotes: e.target.value })
                    }
                  />
                  <select
                    className="border rounded px-2 py-1.5 text-sm bg-white"
                    value={filters.dateRange}
                    onChange={(e) =>
                      setFilters({ ...filters, dateRange: e.target.value })
                    }
                  >
                    <option value="all">{t("home.anyTime")}</option>
                    <option value="today">{t("home.today")}</option>
                    <option value="week">{t("home.week")}</option>
                    <option value="month">{t("home.month")}</option>
                  </select>
                  <div className="flex gap-2">
                    <Button type="submit" size="sm" className="bg-blue-600 text-white">
                      {t("home.apply")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setFilters({
                          tag: "",
                          status: "all",
                          minVotes: "",
                          dateRange: "all",
                          sort: "newest",
                        });
                        setSearchQuery("");
                        fetchQuestions({ resetFilters: true });
                      }}
                    >
                      {t("home.reset")}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </form>

        <div className="flex flex-col sm:flex-row items-start sm:items-center mb-4 text-sm gap-2 sm:gap-4">
          <span className="text-gray-600">{t("home.questionCount", { count: question.length })}</span>
          <div className="flex flex-wrap gap-1 sm:gap-2">
            <button
              onClick={() => handleQuickSort("newest")}
              className={`px-2 sm:px-3 py-1 rounded text-xs sm:text-sm ${
                filters.sort === "newest"
                  ? "bg-gray-200 text-gray-800 font-medium"
                  : "text-gray-600 hover:bg-gray-100"
              }`}
            >
              {t("home.newest")}
            </button>
            <button
              onClick={() => handleQuickSort("votes")}
              className={`px-2 sm:px-3 py-1 rounded text-xs sm:text-sm ${
                filters.sort === "votes"
                  ? "bg-gray-200 text-gray-800 font-medium"
                  : "text-gray-600 hover:bg-gray-100"
              }`}
            >
              {t("home.mostVotes")} {!advancedAllowed && "🔒"}
            </button>
            <button
              onClick={() => handleQuickSort("answers")}
              className={`px-2 sm:px-3 py-1 rounded text-xs sm:text-sm ${
                filters.sort === "answers"
                  ? "bg-gray-200 text-gray-800 font-medium"
                  : "text-gray-600 hover:bg-gray-100"
              }`}
            >
              {t("home.mostAnswers")} {!advancedAllowed && "🔒"}
            </button>
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-8">
            <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-blue-500"></div>
          </div>
        ) : question.length === 0 ? (
          <div className="text-center text-gray-500 mt-6">{t("question.notFound")}</div>
        ) : (
          <div className="space-y-4">
            {question.map((q: any) => (
              <div
                key={q._id}
                className={`border-b border-gray-200 pb-4 ${
                  q.isPriorityBoosted ? "bg-yellow-50/40 p-3 rounded-lg border" : ""
                }`}
              >
                <div className="flex flex-col sm:flex-row gap-4">
                  <div className="flex sm:flex-col items-center sm:items-center text-sm text-gray-600 sm:w-16 lg:w-20 gap-4 sm:gap-2">
                    <div className="text-center">
                      <div className="font-medium">
                        {(q.upvote?.length || 0) - (q.downvote?.length || 0)}
                      </div>
                      <div className="text-xs">{t("home.votes")}</div>
                    </div>
                    <div className="text-center">
                      <div
                        className={`font-medium ${
                          q.answer?.length > 0
                            ? "text-green-600 bg-green-100 px-2 py-1 rounded"
                            : ""
                        }`}
                      >
                        {q.noofanswer}
                      </div>
                      <div className="text-xs">
                        {q.noofanswer === 1 ? t("home.answer") : t("home.answers")}
                      </div>
                    </div>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <Link
                        href={`/questions/${q._id}`}
                        className="text-blue-600 hover:text-blue-800 text-base lg:text-lg font-medium"
                      >
                        {q.questiontitle}
                      </Link>
                      {q.isPriorityBoosted && (
                        <Badge className="bg-yellow-100 text-yellow-800 border border-yellow-300 text-[10px]">
                          <Crown className="w-3 h-3 mr-1" /> {t("home.priority")}
                        </Badge>
                      )}
                    </div>
                    <p className="text-gray-700 text-sm mb-3 line-clamp-2">
                      {q.questionbody}
                    </p>

                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-1">
                        {(q.questiontags || []).map((tag: any) => (
                          <Badge
                            key={tag}
                            variant="secondary"
                            className="text-xs bg-blue-100 text-blue-800"
                          >
                            {tag}
                          </Badge>
                        ))}
                      </div>

                      <div className="flex items-center text-xs text-gray-600 flex-shrink-0 gap-1.5">
                        <Link
                          href={`/users/${q.userid}`}
                          className="flex items-center"
                        >
                          <Avatar className="w-4 h-4 mr-1">
                            <AvatarFallback className="text-xs">
                              {q.userposted?.[0] || "U"}
                            </AvatarFallback>
                          </Avatar>
                          <span className="text-blue-600 hover:text-blue-800 mr-1">
                            {q.userposted}
                          </span>
                        </Link>
                        <PlanBadge plan={q.authorPlan} size="sm" />
                        <span>{t("question.asked", { date: formatDate(q.askedon) })}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </Mainlayout>
  );
}
