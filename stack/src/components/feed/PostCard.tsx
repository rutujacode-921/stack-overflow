import PlanBadge from "@/components/PlanBadge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from "@/lib/AuthContext";
import axiosInstance, { assetUrl } from "@/lib/axiosinstance";
import { useI18n } from "@/lib/i18n";
import {
  Bookmark,
  Flag,
  Heart,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Share2,
  Trash2,
  UserPlus,
  UserCheck,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import React, { useState } from "react";
import { toast } from "react-toastify";
import Comments from "./Comments";
import MentionTextarea from "./MentionTextarea";
import ReportDialog from "./ReportDialog";
import { CodeBlock, RichText } from "./RichText";

const TYPE_STYLES: Record<string, string> = {
  update: "bg-gray-100 text-gray-700",
  snippet: "bg-slate-800 text-white",
  showcase: "bg-purple-100 text-purple-800",
  achievement: "bg-amber-100 text-amber-800",
};

interface Props {
  post: any;
  defaultCommentsOpen?: boolean;
  onChange?: (post: any) => void;
  onRemove?: (id: string) => void;
  /** Update follow state on every card by the same author. */
  onFollowChange?: (authorId: string, following: boolean) => void;
}

export default function PostCard({ post, defaultCommentsOpen, onChange, onRemove, onFollowChange }: Props) {
  const { user } = useAuth();
  const { t, timeAgo, formatDateTime, errorText } = useI18n();
  const router = useRouter();
  const [commentsOpen, setCommentsOpen] = useState(Boolean(defaultCommentsOpen));
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(post.content);
  const [editMentions, setEditMentions] = useState<string[]>([]);
  const [editCode, setEditCode] = useState(post.code?.snippet || "");
  const [removedImages, setRemovedImages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const update = (patch: any) => onChange?.({ ...post, ...patch });

  const requireLogin = () => {
    if (user) return true;
    toast.info(t("feed.loginRequired"));
    router.push("/auth");
    return false;
  };

  const like = async () => {
    if (!requireLogin()) return;
    // Optimistic toggle, reconciled with the server's count.
    update({ likedByMe: !post.likedByMe, likeCount: post.likeCount + (post.likedByMe ? -1 : 1) });
    try {
      const res = await axiosInstance.post(`/feed/${post._id}/like`);
      update({ likedByMe: res.data.liked, likeCount: res.data.likeCount });
    } catch (err: any) {
      update({ likedByMe: post.likedByMe, likeCount: post.likeCount });
      toast.error(errorText(err, "common.error"));
    }
  };

  const bookmark = async () => {
    if (!requireLogin()) return;
    try {
      const res = await axiosInstance.post(`/feed/${post._id}/bookmark`);
      update({ bookmarkedByMe: res.data.bookmarked });
      toast.success(res.data.bookmarked ? t("feed.saved") : t("feed.unsaved"));
    } catch (err: any) {
      toast.error(errorText(err, "common.error"));
    }
  };

  const share = async () => {
    const url = `${window.location.origin}/feed/${post._id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: t("feed.shareTitle", { name: post.author.name }), url });
      } else {
        await navigator.clipboard.writeText(url);
        toast.success(t("feed.linkCopied"));
      }
      const res = await axiosInstance.post(`/feed/${post._id}/share`);
      update({ shareCount: res.data.shareCount });
    } catch {
      // The user dismissed the share sheet.
    }
  };

  const follow = async () => {
    if (!requireLogin()) return;
    try {
      const res = await axiosInstance.post(`/feed/follow/${post.author._id}`);
      onFollowChange?.(post.author._id, res.data.following);
      toast.success(
        res.data.following
          ? t("feed.nowFollowing", { name: post.author.name })
          : t("feed.unfollowed", { name: post.author.name })
      );
    } catch (err: any) {
      toast.error(errorText(err, "common.error"));
    }
  };

  const saveEdit = async () => {
    setBusy(true);
    try {
      const res = await axiosInstance.patch(`/feed/${post._id}`, {
        content: editText,
        mentions: editMentions,
        code: post.code || editCode ? { language: post.code?.language || "", snippet: editCode } : undefined,
        removeImages: removedImages.length ? removedImages : undefined,
      });
      setRemovedImages([]);
      onChange?.(res.data.post);
      setEditing(false);
      toast.success(t("feed.updated"));
    } catch (err: any) {
      toast.error(errorText(err, "common.error"));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setMenuOpen(false);
    // An admin deleting someone else's post removes it for breaking the rules,
    // which penalises the author, so ask for the reason they will be shown.
    const moderating = !post.isOwn;
    let reason: string | null = null;
    if (moderating) {
      reason = window.prompt(t("admin.removeReasonPrompt"), "Violates community guidelines");
      if (!reason) return;
    } else if (!window.confirm(t("feed.confirmDelete"))) return;
    try {
      await axiosInstance.delete(`/feed/${post._id}`, moderating ? { data: { reason } } : undefined);
      onRemove?.(post._id);
      toast.success(moderating ? t("feed.removedByModerator") : t("feed.deleted"));
    } catch (err: any) {
      toast.error(errorText(err, "common.error"));
    }
  };

  const canReport = user && !post.isOwn;
  const hasMenu = post.canEdit || post.canDelete || canReport;

  return (
    <Card className="overflow-visible">
      <CardContent className="p-4 space-y-3">
        <div className="flex items-start gap-3">
          <Link href={`/users/${post.author._id}`}>
            <Avatar className="w-10 h-10">
              <AvatarFallback>{post.author.name?.[0]?.toUpperCase()}</AvatarFallback>
            </Avatar>
          </Link>
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <Link href={`/users/${post.author._id}`} className="font-semibold text-gray-900 hover:underline">
                {post.author.name}
              </Link>
              <PlanBadge plan={post.author.plan} size="sm" />
              <span className="text-xs text-gray-500">
                {post.author.reputation} {t("common.rep")}
              </span>
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${TYPE_STYLES[post.type]}`}>
                {t(`feed.type.${post.type}`)}
              </span>
            </div>
            <div className="text-xs text-gray-500">
              <Link href={`/feed/${post._id}`} className="hover:underline" title={formatDateTime(post.createdAt)}>
                {timeAgo(post.createdAt)}
              </Link>
              {post.editedAt && <span> · {t("feed.edited")}</span>}
            </div>
          </div>
          {user && !post.isOwn && (
            <Button size="sm" variant="ghost" onClick={follow} className="text-blue-600 shrink-0">
              {post.followingAuthor ? (
                <>
                  <UserCheck className="w-4 h-4 mr-1" /> {t("feed.following")}
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4 mr-1" /> {t("feed.follow")}
                </>
              )}
            </Button>
          )}
          {hasMenu && (
            <div className="relative shrink-0">
              <button
                onClick={() => setMenuOpen((o) => !o)}
                onBlur={() => setTimeout(() => setMenuOpen(false), 150)}
                className="p-1 rounded hover:bg-gray-100"
                aria-label={t("feed.postOptions")}
                aria-expanded={menuOpen}
              >
                <MoreHorizontal className="w-5 h-5 text-gray-500" />
              </button>
              {menuOpen && (
                <div className="absolute right-0 mt-1 w-40 bg-white border rounded-md shadow-lg z-10 text-sm py-1">
                  {post.canEdit && (
                    <button
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setEditing(true);
                        setMenuOpen(false);
                      }}
                      className="w-full text-left px-3 py-1.5 hover:bg-gray-50 flex items-center gap-2"
                    >
                      <Pencil className="w-3.5 h-3.5" /> {t("common.edit")}
                    </button>
                  )}
                  {post.canDelete && (
                    <button
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={remove}
                      className="w-full text-left px-3 py-1.5 hover:bg-gray-50 text-red-600 flex items-center gap-2"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> {t("common.delete")}
                    </button>
                  )}
                  {canReport && (
                    <button
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setMenuOpen(false);
                        const allowed =
                          user?.isAdmin ||
                          user?.privileges?.find((p: any) => p.key === "report_content")?.unlocked;
                        if (!allowed) {
                          toast.info(t("feed.reportLocked", { rep: user?.reputation ?? 0 }));
                          return;
                        }
                        setReportOpen(true);
                      }}
                      className="w-full text-left px-3 py-1.5 hover:bg-gray-50 flex items-center gap-2"
                    >
                      <Flag className="w-3.5 h-3.5" /> {t("feed.report")}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {editing ? (
          <div className="space-y-2">
            {!post.isOwn && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                {t("feed.editingOthers")}
              </p>
            )}
            <MentionTextarea
              value={editText}
              onChange={setEditText}
              mentions={editMentions}
              onMentionsChange={setEditMentions}
              rows={4}
              maxLength={5000}
            />
            {(post.code || editCode) && (
              <textarea
                value={editCode}
                onChange={(e) => setEditCode(e.target.value)}
                rows={6}
                spellCheck={false}
                className="w-full border rounded px-2 py-1 font-mono text-xs"
              />
            )}
            <div className="flex gap-2">
              <Button size="sm" onClick={saveEdit} disabled={busy}>
                {t("common.save")}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => { setEditing(false); setRemovedImages([]); }}>
                {t("common.cancel")}
              </Button>
            </div>
          </div>
        ) : (
          <>
            {post.content && <RichText text={post.content} mentions={post.mentions} />}
            {post.code?.snippet && <CodeBlock language={post.code.language} snippet={post.code.snippet} />}
          </>
        )}

        {editing && post.images?.length > 0 && (
          <div className="grid grid-cols-4 gap-2">
            {post.images.map((src: string) => {
              const gone = removedImages.includes(src);
              return (
                <div key={src} className="relative">
                  <img src={assetUrl(src)} alt="" className={`w-full aspect-square object-cover rounded border ${gone ? "opacity-30" : ""}`} />
                  <button
                    type="button"
                    onClick={() =>
                      setRemovedImages((prev) => (gone ? prev.filter((x) => x !== src) : [...prev, src]))
                    }
                    className="absolute top-1 right-1 bg-white/90 border rounded px-1.5 text-xs text-gray-800"
                  >
                    {gone ? t("feed.keepImage") : t("feed.removeImage")}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {!editing && post.images?.length > 0 && (
          <div className={`grid gap-2 ${post.images.length === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
            {post.images.map((src: string) => (
              <a key={src} href={assetUrl(src)} target="_blank" rel="noreferrer">
                <img
                  src={assetUrl(src)}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className={`w-full rounded-md border object-cover bg-gray-100 ${
                    post.images.length === 1 ? "max-h-[28rem]" : "aspect-square"
                  }`}
                />
              </a>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between border-t pt-2 text-sm text-gray-600">
          <button
            onClick={like}
            aria-pressed={post.likedByMe}
            className={`flex items-center gap-1.5 px-2 py-1 rounded hover:bg-gray-50 ${
              post.likedByMe ? "text-red-600" : ""
            }`}
          >
            <Heart className="w-4 h-4" fill={post.likedByMe ? "currentColor" : "none"} />
            {post.likeCount}
            <span className="sr-only">{t("feed.likes")}</span>
          </button>
          <button
            onClick={() => setCommentsOpen((o) => !o)}
            aria-expanded={commentsOpen}
            className="flex items-center gap-1.5 px-2 py-1 rounded hover:bg-gray-50"
          >
            <MessageCircle className="w-4 h-4" />
            {post.commentCount}
            <span className="sr-only">{t("feed.comments")}</span>
          </button>
          <button onClick={share} className="flex items-center gap-1.5 px-2 py-1 rounded hover:bg-gray-50">
            <Share2 className="w-4 h-4" />
            {post.shareCount}
            <span className="sr-only">{t("feed.share")}</span>
          </button>
          <button
            onClick={bookmark}
            aria-pressed={post.bookmarkedByMe}
            className={`flex items-center gap-1.5 px-2 py-1 rounded hover:bg-gray-50 ${
              post.bookmarkedByMe ? "text-yellow-600" : ""
            }`}
          >
            <Bookmark className="w-4 h-4" fill={post.bookmarkedByMe ? "currentColor" : "none"} />
            <span className="hidden sm:inline">{post.bookmarkedByMe ? t("feed.savedLabel") : t("feed.save")}</span>
          </button>
        </div>

        {commentsOpen && (
          <Comments
            postId={post._id}
            postAuthorId={post.author._id}
            onCountChange={(d) => update({ commentCount: Math.max(post.commentCount + d, 0) })}
          />
        )}
      </CardContent>
      {reportOpen && <ReportDialog postId={post._id} open={reportOpen} onClose={() => setReportOpen(false)} />}
    </Card>
  );
}
