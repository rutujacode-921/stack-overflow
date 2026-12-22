import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Lock,
  Share,
  ShieldAlert,
  Trash,
  XCircle,
} from "lucide-react";
import React, { useEffect, useState } from "react";
import { Card, CardContent } from "./ui/card";
import { Button } from "./ui/button";
import Link from "next/link";
import { Badge } from "./ui/badge";
import { Avatar, AvatarFallback } from "./ui/avatar";
import { Textarea } from "./ui/textarea";
import { toast } from "react-toastify";
import { useRouter } from "next/router";
import axiosInstance from "@/lib/axiosinstance";
import { useAuth } from "@/lib/AuthContext";
import { useI18n } from "@/lib/i18n";

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Minimal markdown: user text is HTML-escaped first, so only our own tags render. */
function renderMarkdown(src: string) {
  return escapeHtml(src || "")
    .replace(/## (.*)/g, '<h3 class="text-lg font-semibold mt-6 mb-3 text-gray-900">$1</h3>')
    .replace(
      /```(\w+)?\n([\s\S]*?)```/g,
      '<pre class="bg-gray-100 p-4 rounded-lg overflow-x-auto my-4"><code class="text-sm">$2</code></pre>'
    )
    .replace(/`([^`]+)`/g, '<code class="bg-gray-100 px-2 py-1 rounded text-sm">$1</code>')
    .replace(/\n\n/g, '</p><p class="mb-4">')
    .replace(/^/, '<p class="mb-4">')
    .replace(/$/, "</p>");
}

const QuestionDetail = ({ questionId }: any) => {
  const router = useRouter();
  const { user, refreshUser } = useAuth();
  const { t, formatDate, errorText, serverText } = useI18n();
  const [question, setquestion] = useState<any>(null);
  const [newanswer, setnewAnswer] = useState("");
  const [isSubmitting, setisSubmitting] = useState(false);
  const [loading, setloading] = useState(true);

  useEffect(() => {
    const fetchquestion = async () => {
      try {
        const res = await axiosInstance.get("/question/getallquestion");
        const matchedquestion = (res.data.data || []).find((u: any) => u._id === questionId);
        if (matchedquestion) {
          let isBookmarked = false;
          if (user) {
            try {
              const bmRes = await axiosInstance.get("/features/bookmarks");
              isBookmarked = (bmRes.data.bookmarks || []).some(
                (b: any) => String(b._id || b) === String(matchedquestion._id)
              );
            } catch {}
          }
          setquestion({ ...matchedquestion, isBookmarked });
        } else {
          setquestion(null);
        }
      } catch (error) {
        console.log(error);
      } finally {
        setloading(false);
      }
    };
    if (questionId) fetchquestion();
  }, [questionId, user?._id]);

  if (loading) {
    return <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-blue-500"></div>;
  }
  if (!question) {
    return <div className="text-center text-gray-500 mt-4">{t("question.notFound")}</div>;
  }

  const me = user?._id ? String(user._id) : "";
  const isAsker = me && String(question.userid) === me;
  const canClose =
    user?.isAdmin || user?.privileges?.find((p: any) => p.key === "vote_to_close")?.unlocked;

  const requireLogin = () => {
    if (user) return true;
    toast.info(t("question.loginToContinue"));
    router.push("/auth");
    return false;
  };

  const errorToast = (error: any, fallbackKey: string) => toast.error(errorText(error, fallbackKey));

  const keepBookmark = (data: any) => setquestion({ ...data, isBookmarked: question.isBookmarked });

  const handleVote = async (vote: string) => {
    if (!requireLogin()) return;
    try {
      const res = await axiosInstance.patch(`/question/vote/${question._id}`, { value: vote });
      if (res.data.data) {
        keepBookmark(res.data.data);
        toast.success(t("question.voteUpdated"));
      }
    } catch (error) {
      errorToast(error, "question.voteFailed");
    }
  };

  const handleAnswerVote = async (answerId: string, value: string) => {
    if (!requireLogin()) return;
    try {
      const res = await axiosInstance.patch(`/answer/vote/${question._id}/${answerId}`, { value });
      keepBookmark(res.data.data);
    } catch (error) {
      errorToast(error, "question.voteFailed");
    }
  };

  const handleAccept = async (answerId: string) => {
    try {
      const res = await axiosInstance.patch(`/answer/accept/${question._id}/${answerId}`);
      keepBookmark(res.data.data);
    } catch (error) {
      errorToast(error, "common.error");
    }
  };

  const handleCloseVote = async () => {
    if (!requireLogin()) return;
    try {
      const res = await axiosInstance.post(`/question/close/${question._id}`);
      keepBookmark(res.data.data);
      toast.info(serverText(res.data, "common.saved"));
    } catch (error) {
      errorToast(error, "common.error");
    }
  };

  const handleReopen = async () => {
    try {
      const res = await axiosInstance.post(`/question/reopen/${question._id}`);
      keepBookmark(res.data.data);
    } catch (error) {
      errorToast(error, "common.error");
    }
  };

  const handlebookmark = async () => {
    if (!requireLogin()) return;
    try {
      const res = await axiosInstance.post(`/features/bookmarks/${question._id}`);
      setquestion((prev: any) => ({ ...prev, isBookmarked: res.data.bookmarked }));
      toast.success(serverText(res.data, "common.saved"));
    } catch (error: any) {
      errorToast(error, "question.bookmarkFailed");
      if (error.response?.data?.code === "BOOKMARK_LIMIT_REACHED") router.push("/pricing");
    }
  };

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success(t("feed.linkCopied"));
    } catch {}
  };

  const handleSubmitanswer = async () => {
    if (!requireLogin()) return;
    if (!newanswer.trim()) return;
    setisSubmitting(true);
    try {
      const res = await axiosInstance.post(`/answer/postanswer/${question._id}`, { answerbody: newanswer });
      keepBookmark(res.data.data);
      setnewAnswer("");
      toast.success(t("question.answerPosted"));
      refreshUser();
    } catch (error) {
      errorToast(error, "question.answerFailed");
    } finally {
      setisSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!requireLogin()) return;
    if (!window.confirm(t("question.confirmDelete"))) return;
    try {
      const res = await axiosInstance.delete(`/question/delete/${question._id}`);
      if (res.data.message) {
        toast.success(t("question.deleted"));
        router.push("/");
      }
    } catch (error) {
      errorToast(error, "common.error");
    }
  };

  const handleDeleteanswer = async (id: string) => {
    if (!requireLogin()) return;
    if (!window.confirm(t("question.confirmDeleteAnswer"))) return;
    try {
      await axiosInstance.delete(`/answer/delete/${question._id}`, { data: { answerid: id } });
      const remaining = question.answer.filter((ans: any) => ans._id !== id);
      setquestion((prev: any) => ({ ...prev, noofanswer: remaining.length, answer: remaining }));
      toast.success(t("question.answerDeleted"));
      refreshUser();
    } catch (error) {
      errorToast(error, "common.error");
    }
  };

  /** Admin removal for guideline violations (author loses 10 reputation). */
  const adminRemove = async (answerId?: string) => {
    const reason = window.prompt(t("admin.removeReasonPrompt"), "Violates community guidelines");
    if (!reason) return;
    try {
      if (answerId) {
        await axiosInstance.post(`/admin/questions/${question._id}/answers/${answerId}/remove`, { reason });
        const remaining = question.answer.filter((a: any) => a._id !== answerId);
        setquestion((prev: any) => ({ ...prev, noofanswer: remaining.length, answer: remaining }));
      } else {
        await axiosInstance.post(`/admin/questions/${question._id}/remove`, { reason });
        router.push("/");
      }
      toast.success(t("admin.removed"));
    } catch (error) {
      errorToast(error, "common.error");
    }
  };

  const answers = [...(question.answer || [])].sort(
    (a: any, b: any) => Number(Boolean(b.accepted)) - Number(Boolean(a.accepted))
  );

  return (
    <div className="max-w-5xl">
      <div className="mb-6">
        <h1 className="text-xl lg:text-2xl font-semibold mb-4 text-gray-900">
          {question.questiontitle}
          {question.closed && (
            <Badge className="ml-2 align-middle bg-gray-700 text-white">
              <Lock className="w-3 h-3 mr-1" /> {t("question.closed")}
            </Badge>
          )}
        </h1>
        <div className="flex flex-wrap items-center gap-4 text-sm text-gray-600 mb-4">
          <div className="flex items-center gap-1">
            <Clock className="w-4 h-4" />
            <span>{t("question.askedOn", { date: formatDate(question.askedon) })}</span>
          </div>
          {!question.closed && (question.closeVotes?.length || 0) > 0 && (
            <span>{t("question.closeVotes", { count: question.closeVotes.length })}</span>
          )}
        </div>
      </div>

      <Card className="mb-8">
        <CardContent className="p-0">
          <div className="flex flex-col sm:flex-row">
            <div className="flex sm:flex-col items-center p-4 sm:p-6 border-b sm:border-b-0 sm:border-r border-gray-200">
              <Button
                variant="ghost"
                size="sm"
                aria-label={t("question.upvote")}
                className={`p-2 ${question.upvote.includes(me) ? "text-orange-500" : "text-gray-600 hover:text-orange-500"}`}
                onClick={() => handleVote("upvote")}
              >
                <ChevronUp className="w-6 h-6" />
              </Button>
              <span>{question.upvote.length - question.downvote.length}</span>
              <Button
                variant="ghost"
                size="sm"
                aria-label={t("question.downvote")}
                className={`p-2 ${question.downvote.includes(me) ? "text-orange-500" : "text-gray-600 hover:text-orange-500"}`}
                onClick={() => handleVote("downvote")}
              >
                <ChevronDown className="w-6 h-6" />
              </Button>
              <div className="flex sm:flex-col gap-2 sm:gap-4 mt-4 sm:mt-6">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t("question.bookmark")}
                  className={`p-2 ${question?.isBookmarked ? "text-yellow-500" : "text-gray-600 hover:text-yellow-500"}`}
                  onClick={handlebookmark}
                >
                  <Bookmark className="w-5 h-5" fill={question?.isBookmarked ? "currentColor" : "none"} />
                </Button>
              </div>
            </div>
            <div className="flex-1 p-4 sm:p-6">
              <div className="prose max-w-none mb-6">
                <div
                  className="text-gray-800 leading-relaxed"
                  dangerouslySetInnerHTML={{ __html: renderMarkdown(question.questionbody) }}
                />
              </div>
              <div className="flex flex-wrap gap-2 mb-6">
                {question.questiontags.map((tag: any) => (
                  <Badge key={tag} variant="secondary" className="bg-blue-100 text-blue-800">
                    {tag}
                  </Badge>
                ))}
              </div>
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div className="flex flex-wrap gap-2">
                  <Button variant="ghost" size="sm" className="text-gray-600 hover:text-gray-800" onClick={handleShare}>
                    <Share className="w-4 h-4 mr-1" />
                    {t("feed.share")}
                  </Button>
                  {!question.closed && canClose && !isAsker && (
                    <Button variant="ghost" size="sm" className="text-gray-600 hover:text-gray-800" onClick={handleCloseVote}>
                      <XCircle className="w-4 h-4 mr-1" />
                      {question.closeVotes?.includes(me) ? t("question.retractClose") : t("question.voteClose")}
                    </Button>
                  )}
                  {question.closed && user?.isAdmin && (
                    <Button variant="ghost" size="sm" onClick={handleReopen}>
                      {t("question.reopen")}
                    </Button>
                  )}
                  {isAsker && (
                    <Button variant="ghost" size="sm" onClick={handleDelete} className="text-red-600 hover:text-red-800">
                      <Trash className="w-4 h-4 mr-1" />
                      {t("common.delete")}
                    </Button>
                  )}
                  {user?.isAdmin && !isAsker && (
                    <Button variant="ghost" size="sm" onClick={() => adminRemove()} className="text-red-700">
                      <ShieldAlert className="w-4 h-4 mr-1" />
                      {t("admin.removeContent")}
                    </Button>
                  )}
                </div>

                <div className="flex items-center gap-2 text-sm">
                  <span className="text-gray-600">{t("question.asked", { date: formatDate(question.askedon) })}</span>
                  <Link href={`/users/${question.userid}`} className="flex items-center gap-2 hover:bg-blue-50 p-2 rounded">
                    <Avatar className="w-8 h-8">
                      <AvatarFallback className="text-sm">{question.userposted?.[0]}</AvatarFallback>
                    </Avatar>
                    <div className="text-blue-600 hover:text-blue-800 font-medium">{question.userposted}</div>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="mb-8">
        <h2 className="text-xl font-semibold mb-6 text-gray-900">
          {t("question.answerCount", { count: question.answer.length })}
        </h2>
        <div className="space-y-6">
          {answers.map((ans: any) => {
            const upvotes = ans.upvote || [];
            const downvotes = ans.downvote || [];
            const ownAnswer = String(ans.userid) === me;
            return (
              <Card key={ans._id} className={ans.accepted ? "border-2 border-green-400" : ""}>
                <CardContent className="p-0">
                  <div className="flex flex-col sm:flex-row">
                    <div className="flex sm:flex-col items-center p-4 border-b sm:border-b-0 sm:border-r border-gray-200 gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={t("question.upvote")}
                        className={`p-2 ${upvotes.includes(me) ? "text-orange-500" : "text-gray-600 hover:text-orange-500"}`}
                        onClick={() => handleAnswerVote(ans._id, "upvote")}
                        disabled={ownAnswer}
                      >
                        <ChevronUp className="w-5 h-5" />
                      </Button>
                      <span>{upvotes.length - downvotes.length}</span>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={t("question.downvote")}
                        className={`p-2 ${downvotes.includes(me) ? "text-orange-500" : "text-gray-600 hover:text-orange-500"}`}
                        onClick={() => handleAnswerVote(ans._id, "downvote")}
                        disabled={ownAnswer}
                      >
                        <ChevronDown className="w-5 h-5" />
                      </Button>
                      {(isAsker || ans.accepted) && (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={!isAsker}
                          onClick={() => handleAccept(ans._id)}
                          title={ans.accepted ? t("question.accepted") : t("question.accept")}
                          aria-pressed={Boolean(ans.accepted)}
                          className={`p-2 ${ans.accepted ? "text-green-600" : "text-gray-400 hover:text-green-600"}`}
                        >
                          <Check className="w-6 h-6" />
                        </Button>
                      )}
                    </div>
                    <div className="flex-1 p-4 sm:p-6">
                      {ans.accepted && (
                        <Badge className="mb-3 bg-green-100 text-green-800 border border-green-300">
                          <Check className="w-3 h-3 mr-1" /> {t("question.accepted")}
                        </Badge>
                      )}
                      <div className="prose max-w-none mb-6">
                        <div
                          className="text-gray-800 leading-relaxed"
                          dangerouslySetInnerHTML={{ __html: renderMarkdown(ans.answerbody) }}
                        />
                      </div>
                      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                        <div className="flex gap-2">
                          {ownAnswer && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDeleteanswer(ans._id)}
                              className="text-red-600 hover:text-red-800"
                            >
                              <Trash className="w-4 h-4 mr-1" />
                              {t("common.delete")}
                            </Button>
                          )}
                          {user?.isAdmin && !ownAnswer && (
                            <Button variant="ghost" size="sm" onClick={() => adminRemove(ans._id)} className="text-red-700">
                              <ShieldAlert className="w-4 h-4 mr-1" />
                              {t("admin.removeContent")}
                            </Button>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-sm">
                          <span className="text-gray-600">{t("question.answered", { date: formatDate(ans.answeredon) })}</span>
                          <Link href={`/users/${ans.userid}`} className="flex items-center gap-2 hover:bg-blue-50 p-2 rounded">
                            <Avatar className="w-8 h-8">
                              <AvatarFallback className="text-sm">{ans.useranswered?.[0]}</AvatarFallback>
                            </Avatar>
                            <div className="text-blue-600 hover:text-blue-800 font-medium">{ans.useranswered}</div>
                          </Link>
                        </div>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {question.closed ? (
        <Card>
          <CardContent className="p-6 text-sm text-gray-600 flex items-center gap-2">
            <Lock className="w-4 h-4" /> {t("question.closedNoAnswers")}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-6">
            <h3 className="text-lg font-semibold mb-1 text-gray-900">{t("question.yourAnswer")}</h3>
            <p className="text-xs text-gray-500 mb-3">{t("question.answerRepHint")}</p>
            <Textarea
              placeholder={t("question.answerPlaceholder")}
              value={newanswer}
              onChange={(e) => setnewAnswer(e.target.value)}
              className="min-h-32 mb-4 resize-none"
            />
            <Button
              onClick={handleSubmitanswer}
              disabled={!newanswer.trim() || isSubmitting}
              className="bg-blue-600 hover:bg-blue-700 text-white"
            >
              {isSubmitting ? t("question.posting") : t("question.postAnswer")}
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default QuestionDetail;
