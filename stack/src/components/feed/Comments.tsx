import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/AuthContext";
import axiosInstance from "@/lib/axiosinstance";
import { useI18n } from "@/lib/i18n";
import Link from "next/link";
import React, { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import MentionTextarea from "./MentionTextarea";
import { RichText } from "./RichText";

interface Props {
  postId: string;
  postAuthorId: string;
  onCountChange: (delta: number) => void;
}

function CommentForm({
  postId,
  parentId,
  initialText = "",
  autoFocus,
  onDone,
  onCancel,
}: {
  postId: string;
  parentId?: string;
  initialText?: string;
  autoFocus?: boolean;
  onDone: (comment: any) => void;
  onCancel?: () => void;
}) {
  const { t } = useI18n();
  const [text, setText] = useState(initialText);
  const [mentions, setMentions] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      const res = await axiosInstance.post(`/feed/${postId}/comments`, {
        body: text,
        parentId,
        mentions,
      });
      onDone(res.data.comment);
      setText("");
      setMentions([]);
    } catch (err: any) {
      toast.error(err.response?.data?.message || t("feed.commentFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex gap-2 items-start">
      <div className="flex-1">
        <MentionTextarea
          value={text}
          onChange={setText}
          mentions={mentions}
          onMentionsChange={setMentions}
          placeholder={parentId ? t("feed.replyPlaceholder") : t("feed.commentPlaceholder")}
          rows={1}
          maxLength={2000}
          autoFocus={autoFocus}
          onSubmitShortcut={submit}
        />
      </div>
      <Button size="sm" onClick={submit} disabled={busy || !text.trim()}>
        {parentId ? t("feed.reply") : t("feed.comment")}
      </Button>
      {onCancel && (
        <Button size="sm" variant="ghost" onClick={onCancel}>
          {t("common.cancel")}
        </Button>
      )}
    </div>
  );
}

function CommentItem({
  comment,
  postId,
  canModerate,
  onRemoved,
  onCount,
  isReply,
}: {
  comment: any;
  postId: string;
  canModerate: boolean;
  /** Remove this comment from its parent list. */
  onRemoved: () => void;
  /** Adjust the post's comment count. */
  onCount: (delta: number) => void;
  isReply?: boolean;
}) {
  const { user } = useAuth();
  const { t, timeAgo } = useI18n();
  const [current, setCurrent] = useState(comment);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(comment.body);
  const [replying, setReplying] = useState(false);
  const [replies, setReplies] = useState<any[]>([]);
  const [repliesCursor, setRepliesCursor] = useState<string | null>(null);
  const [repliesOpen, setRepliesOpen] = useState(false);
  const own = user?._id && String(current.author._id) === String(user._id);

  const loadReplies = async (cursor?: string | null) => {
    const res = await axiosInstance.get(`/feed/${postId}/comments`, {
      params: { parentId: current._id, cursor: cursor || undefined },
    });
    setReplies((prev) => (cursor ? [...prev, ...res.data.comments] : res.data.comments));
    setRepliesCursor(res.data.nextCursor);
    setRepliesOpen(true);
  };

  const saveEdit = async () => {
    try {
      const res = await axiosInstance.patch(`/feed/comments/${current._id}`, { body: editText });
      setCurrent(res.data.comment);
      setEditing(false);
    } catch (err: any) {
      toast.error(err.response?.data?.message || t("feed.commentFailed"));
    }
  };

  const remove = async () => {
    if (!window.confirm(t("feed.confirmDeleteComment"))) return;
    try {
      const res = await axiosInstance.delete(`/feed/comments/${current._id}`);
      onRemoved();
      onCount(-(res.data.removedCount || 1));
    } catch (err: any) {
      toast.error(err.response?.data?.message || t("feed.commentFailed"));
    }
  };

  return (
    <div className={isReply ? "pl-6 border-l-2 border-gray-100" : ""}>
      <div className="bg-gray-50 rounded-md px-3 py-2">
        <div className="flex items-center gap-2 text-xs text-gray-500 mb-0.5">
          <Link href={`/users/${current.author._id}`} className="font-semibold text-gray-800 hover:underline">
            {current.author.name}
          </Link>
          <span>· {current.author.reputation} {t("common.rep")}</span>
          <span>· {timeAgo(current.createdAt)}</span>
          {current.editedAt && <span>· {t("feed.edited")}</span>}
        </div>
        {editing ? (
          <div className="space-y-2">
            <textarea
              value={editText}
              onChange={(e) => setEditText(e.target.value)}
              className="w-full border rounded px-2 py-1 text-sm"
              rows={2}
              maxLength={2000}
            />
            <div className="flex gap-2">
              <Button size="sm" onClick={saveEdit}>{t("common.save")}</Button>
              <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>{t("common.cancel")}</Button>
            </div>
          </div>
        ) : (
          <RichText text={current.body} mentions={current.mentions} />
        )}
      </div>
      <div className="flex gap-3 text-xs text-gray-500 mt-1 ml-1">
        {user && !isReply && (
          <button className="hover:text-blue-600" onClick={() => setReplying((r) => !r)}>
            {t("feed.reply")}
          </button>
        )}
        {own && !editing && (
          <button className="hover:text-blue-600" onClick={() => setEditing(true)}>
            {t("common.edit")}
          </button>
        )}
        {(own || canModerate) && (
          <button className="hover:text-red-600" onClick={remove}>
            {t("common.delete")}
          </button>
        )}
        {!isReply && current.replyCount > 0 && !repliesOpen && (
          <button className="hover:text-blue-600" onClick={() => loadReplies()}>
            {t("feed.viewReplies", { count: current.replyCount })}
          </button>
        )}
      </div>
      {(repliesOpen || replying) && !isReply && (
        <div className="mt-2 space-y-2">
          {replies.map((r) => (
            <CommentItem
              key={r._id}
              comment={r}
              postId={postId}
              canModerate={canModerate}
              isReply
              onCount={onCount}
              onRemoved={() => {
                setReplies((prev) => prev.filter((x) => x._id !== r._id));
                setCurrent((c: any) => ({ ...c, replyCount: Math.max(c.replyCount - 1, 0) }));
              }}
            />
          ))}
          {repliesCursor && (
            <button className="text-xs text-blue-600 pl-6" onClick={() => loadReplies(repliesCursor)}>
              {t("feed.moreReplies")}
            </button>
          )}
          {replying && (
            <div className="pl-6">
              <CommentForm
                postId={postId}
                parentId={current._id}
                initialText={`@${current.author.handle} `}
                autoFocus
                onCancel={() => setReplying(false)}
                onDone={(c) => {
                  setReplies((prev) => [...prev, c]);
                  setRepliesOpen(true);
                  setReplying(false);
                  setCurrent((cur: any) => ({ ...cur, replyCount: cur.replyCount + 1 }));
                  onCount(1);
                }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Paginated comment thread for one post (oldest first, replies one level deep). */
export default function Comments({ postId, postAuthorId, onCountChange }: Props) {
  const { user } = useAuth();
  const { t } = useI18n();
  const [comments, setComments] = useState<any[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(
    async (next?: string | null) => {
      setLoading(true);
      try {
        const res = await axiosInstance.get(`/feed/${postId}/comments`, {
          params: { cursor: next || undefined },
        });
        setComments((prev) => (next ? [...prev, ...res.data.comments] : res.data.comments));
        setCursor(res.data.nextCursor);
      } catch {
        toast.error(t("feed.commentsLoadFailed"));
      } finally {
        setLoading(false);
      }
    },
    [postId, t]
  );

  useEffect(() => {
    load();
  }, [load]);

  const canModerate = Boolean(user?.isAdmin || (user?._id && String(user._id) === String(postAuthorId)));

  return (
    <div className="space-y-3 pt-3 border-t">
      {comments.map((c) => (
        <CommentItem
          key={c._id}
          comment={c}
          postId={postId}
          canModerate={canModerate}
          onCount={onCountChange}
          onRemoved={() => setComments((prev) => prev.filter((x) => x._id !== c._id))}
        />
      ))}
      {loading && <p className="text-xs text-gray-500">{t("common.loading")}</p>}
      {!loading && cursor && (
        <button className="text-xs text-blue-600" onClick={() => load(cursor)}>
          {t("feed.moreComments")}
        </button>
      )}
      {!loading && comments.length === 0 && (
        <p className="text-xs text-gray-500">{t("feed.noComments")}</p>
      )}
      {user ? (
        <CommentForm
          postId={postId}
          onDone={(c) => {
            setComments((prev) => [...prev, c]);
            onCountChange(1);
          }}
        />
      ) : (
        <p className="text-xs text-gray-500">
          <Link href="/auth" className="text-blue-600 hover:underline">{t("nav.login")}</Link>{" "}
          {t("feed.loginToComment")}
        </p>
      )}
    </div>
  );
}
